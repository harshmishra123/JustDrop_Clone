export interface AudioCheckResult {
  hasAudio: boolean;
  reason?: "no-audio-track" | "silent" | "unknown";
  message?: string;
  peak?: number;
  rms?: number;
}

const MAX_DECODE_BYTES = 80 * 1024 * 1024; // 80 MB
const PEAK_SILENCE_THRESHOLD = 0.008;
const RMS_SILENCE_THRESHOLD = 0.0015;

interface ExtendedHTMLVideoElement extends HTMLVideoElement {
  mozHasAudio?: boolean;
  webkitAudioDecodedByteCount?: number;
  audioTracks?: { length: number };
}

function measureAudioBuffer(buffer: AudioBuffer): { peak: number; rms: number } {
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  if (channels === 0 || length === 0) return { peak: 0, rms: 0 };

  const targetSamples = 120_000;
  const step = Math.max(1, Math.floor(length / targetSamples));

  let peak = 0;
  let sumSquares = 0;
  let count = 0;

  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i += step) {
      const val = Math.abs(data[i]);
      if (val > peak) peak = val;
      sumSquares += val * val;
      count++;
    }
  }

  const rms = count > 0 ? Math.sqrt(sumSquares / count) : 0;
  return { peak, rms };
}

async function probeVideoElementAudio(file: File): Promise<boolean | null> {
  if (typeof document === "undefined") return null;

  const url = URL.createObjectURL(file);
  const video = document.createElement("video") as ExtendedHTMLVideoElement;
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 4500);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("load-error"));
      };
    });

    if (video.audioTracks && typeof video.audioTracks.length === "number") {
      if (video.audioTracks.length === 0) return false;
      return true;
    }

    if (typeof video.mozHasAudio === "boolean") {
      return video.mozHasAudio;
    }

    // Attempt brief muted playback so Chromium populates webkitAudioDecodedByteCount
    try {
      await video.play();
      await new Promise((r) => setTimeout(r, 350));
      video.pause();
    } catch {}

    if (typeof video.webkitAudioDecodedByteCount === "number") {
      return video.webkitAudioDecodedByteCount > 0;
    }

    return null;
  } catch {
    return null;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function checkVideoHasAudio(file: File): Promise<AudioCheckResult> {
  // 1. Decode full audio waveform when file size is reasonable (catches silent tracks!)
  const AudioCtx =
    typeof window !== "undefined"
      ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;

  if (AudioCtx && file.size <= MAX_DECODE_BYTES) {
    let ctx: AudioContext | null = null;
    try {
      const buffer = await file.arrayBuffer();
      ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(buffer.slice(0));
      const { peak, rms } = measureAudioBuffer(decoded);

      if (decoded.numberOfChannels === 0 || peak < PEAK_SILENCE_THRESHOLD || rms < RMS_SILENCE_THRESHOLD) {
        return {
          hasAudio: false,
          reason: "silent",
          peak,
          rms,
          message:
            "This video has no audible voice or sound. Please upload a video with your voice so we can edit your reel.",
        };
      }

      return { hasAudio: true, peak, rms };
    } catch {
      // Fall through to HTMLVideoElement probe (e.g. no audio track or unsupported codec in decodeAudioData)
    } finally {
      if (ctx) {
        ctx.close().catch(() => {});
      }
    }
  }

  // 2. Fallback HTMLVideoElement audio track check
  const probed = await probeVideoElementAudio(file);
  if (probed === true) {
    return { hasAudio: true };
  }

  return {
    hasAudio: false,
    reason: probed === false ? "no-audio-track" : "unknown",
    message:
      probed === false
        ? "This video has no sound track. Please upload a video with your voice so we can edit your reel."
        : "We could not detect any sound in this video. Please upload an MP4 or MOV video with clear voice audio.",
  };
}
