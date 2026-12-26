import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import type { GeminiEditPlan, ReelSegment } from "@/lib/reelTypes";

const execFileAsync = promisify(execFile);

const OUTPUT_WIDTH = 720;
const OUTPUT_HEIGHT = 1280;
const OUTPUT_FPS = 30;
const MAX_RENDER_DURATION_SEC = 180;

export interface MediaProbeInfo {
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export interface RenderReelParams {
  workDir: string;
  mainVideoPath: string;
  photoPaths: string[];
  extraClipPaths: string[];
  musicPath?: string | null;
  segments?: ReelSegment[];
  editPlan: GeminiEditPlan;
  businessName?: string;
  whatsappNumber?: string;
  musicOn?: boolean;
  captionsOn?: boolean;
}

export interface RenderReelResult {
  outputPath: string;
  durationSec: number;
  originalDurationSec: number;
  segmentsKept: number;
  width: number;
  height: number;
  fileSizeBytes: number;
  brollCount: number;
  usedMusicTrack: boolean;
  ffmpegBinary: string;
}

let cachedFfmpegPath: string | null = null;
let cachedFfprobePath: string | null = null;

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function canRun(bin: string, args: string[]): Promise<boolean> {
  try {
    await execFileAsync(bin, args, { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

async function findWindowsFfmpegCandidate(binaryName: "ffmpeg.exe" | "ffprobe.exe"): Promise<string | null> {
  if (process.platform !== "win32") return null;

  const fixedCandidates = [
    `C:\\ffmpeg\\bin\\${binaryName}`,
    `C:\\ffmpeg-8.0-essentials_build\\ffmpeg-8.0-essentials_build\\bin\\${binaryName}`,
    `C:\\Program Files\\ffmpeg\\bin\\${binaryName}`,
  ];
  for (const candidate of fixedCandidates) {
    if (await fileExists(candidate)) return candidate;
  }

  try {
    const entries = await fs.readdir("C:\\", { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.toLowerCase().startsWith("ffmpeg")) continue;
      const direct = path.join("C:\\", entry.name, "bin", binaryName);
      if (await fileExists(direct)) return direct;
      const nested = path.join("C:\\", entry.name, entry.name, "bin", binaryName);
      if (await fileExists(nested)) return nested;
    }
  } catch {
    // ignore scan errors
  }

  return null;
}

export async function resolveFfmpegPath(): Promise<string | null> {
  if (cachedFfmpegPath && (await canRun(cachedFfmpegPath, ["-version"]))) {
    return cachedFfmpegPath;
  }

  const fromEnv = process.env.FFMPEG_PATH?.trim();
  if (fromEnv && (await canRun(fromEnv, ["-version"]))) {
    cachedFfmpegPath = fromEnv;
    return fromEnv;
  }

  if (await canRun("ffmpeg", ["-version"])) {
    cachedFfmpegPath = "ffmpeg";
    return "ffmpeg";
  }

  const winCandidate = await findWindowsFfmpegCandidate("ffmpeg.exe");
  if (winCandidate && (await canRun(winCandidate, ["-version"]))) {
    cachedFfmpegPath = winCandidate;
    return winCandidate;
  }

  return null;
}

export async function resolveFfprobePath(): Promise<string | null> {
  if (cachedFfprobePath && (await canRun(cachedFfprobePath, ["-version"]))) {
    return cachedFfprobePath;
  }

  const fromEnv = process.env.FFPROBE_PATH?.trim();
  if (fromEnv && (await canRun(fromEnv, ["-version"]))) {
    cachedFfprobePath = fromEnv;
    return fromEnv;
  }

  if (await canRun("ffprobe", ["-version"])) {
    cachedFfprobePath = "ffprobe";
    return "ffprobe";
  }

  const ffmpegPath = await resolveFfmpegPath();
  if (ffmpegPath && ffmpegPath !== "ffmpeg") {
    const sibling = path.join(
      path.dirname(ffmpegPath),
      process.platform === "win32" ? "ffprobe.exe" : "ffprobe"
    );
    if (await canRun(sibling, ["-version"])) {
      cachedFfprobePath = sibling;
      return sibling;
    }
  }

  const winCandidate = await findWindowsFfmpegCandidate("ffprobe.exe");
  if (winCandidate && (await canRun(winCandidate, ["-version"]))) {
    cachedFfprobePath = winCandidate;
    return winCandidate;
  }

  return null;
}

export async function getFfmpegVersion(): Promise<string | null> {
  const bin = await resolveFfmpegPath();
  if (!bin) return null;
  try {
    const { stdout } = await execFileAsync(bin, ["-version"], { timeout: 5000 });
    return stdout.split(/\r?\n/)[0]?.trim() || "available";
  } catch {
    return null;
  }
}

export async function probeMedia(filePath: string): Promise<MediaProbeInfo> {
  const ffprobe = await resolveFfprobePath();
  if (!ffprobe) {
    return { durationSec: 15, width: OUTPUT_WIDTH, height: OUTPUT_HEIGHT, hasAudio: true };
  }

  try {
    const { stdout } = await execFileAsync(
      ffprobe,
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration:stream=codec_type,width,height",
        "-of",
        "json",
        filePath,
      ],
      { timeout: 15000 }
    );
    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
    };
    const streams = parsed.streams || [];
    const videoStream = streams.find((s) => s.codec_type === "video");
    const hasAudio = streams.some((s) => s.codec_type === "audio");
    const rawDuration = Number(parsed.format?.duration);
    const durationSec =
      Number.isFinite(rawDuration) && rawDuration > 0
        ? Math.min(rawDuration, MAX_RENDER_DURATION_SEC)
        : 15;

    return {
      durationSec,
      width: videoStream?.width || OUTPUT_WIDTH,
      height: videoStream?.height || OUTPUT_HEIGHT,
      hasAudio,
    };
  } catch {
    return { durationSec: 15, width: OUTPUT_WIDTH, height: OUTPUT_HEIGHT, hasAudio: true };
  }
}

export async function findAvailableMusicTrack(musicDir: string): Promise<string | null> {
  try {
    const entries = await fs.readdir(musicDir, { withFileTypes: true });
    const supported = entries
      .filter((e) => e.isFile() && /\.(mp3|m4a|wav|aac|ogg)$/i.test(e.name))
      .map((e) => e.name)
      .sort();
    if (supported.length === 0) return null;
    return path.join(musicDir, supported[0]);
  } catch {
    return null;
  }
}

export async function countMusicTracks(musicDir: string): Promise<number> {
  try {
    const entries = await fs.readdir(musicDir, { withFileTypes: true });
    return entries.filter((e) => e.isFile() && /\.(mp3|m4a|wav|aac|ogg)$/i.test(e.name)).length;
  } catch {
    return 0;
  }
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function hexToAssColor(hex: string | undefined, alphaHex = "00"): string {
  const clean = (hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `&H${alphaHex}FFFFFF`;
  }
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  // ASS uses &HAABBGGRR&
  return `&H${alphaHex}${b}${g}${r}`.toUpperCase();
}

function formatAssTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.min(99, Math.round((safe - Math.floor(safe)) * 100));
  return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(
    cs
  ).padStart(2, "0")}`;
}

function escapeAssText(raw: string): string {
  return (raw || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\\/g, " ")
    .replace(/[{}]/g, "")
    .trim();
}

function highlightCaptionForAss(text: string, highlightWord: string, accentAssColor: string): string {
  const safeText = escapeAssText(text);
  const safeWord = escapeAssText(highlightWord);
  if (!safeWord || safeWord.length < 2) return safeText;

  const idx = safeText.toLowerCase().indexOf(safeWord.toLowerCase());
  if (idx === -1) return safeText;

  const before = safeText.slice(0, idx);
  const match = safeText.slice(idx, idx + safeWord.length);
  const after = safeText.slice(idx + safeWord.length);
  return `${before}{\\c${accentAssColor}&}${match}{\\c&H00FFFFFF&}${after}`;
}

export async function extractAudioForTranscription(
  videoPath: string,
  outAudioPath: string,
  durationSec: number
): Promise<boolean> {
  const ffmpegBin = await resolveFfmpegPath();
  if (!ffmpegBin) return false;

  const safeDur = clamp(durationSec, 1, MAX_RENDER_DURATION_SEC);
  try {
    await execFileAsync(
      ffmpegBin,
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        videoPath,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-b:a",
        "32k",
        "-t",
        safeDur.toFixed(2),
        outAudioPath,
      ],
      { timeout: 30000 }
    );
    const stat = await fs.stat(outAudioPath);
    return stat.size > 512;
  } catch {
    return false;
  }
}

export function buildReelAssSubtitles(params: {
  durationSec: number;
  editPlan: GeminiEditPlan;
  businessName?: string;
  whatsappNumber?: string;
  captionsOn?: boolean;
}): string {
  const { durationSec, editPlan, businessName, whatsappNumber, captionsOn = true } = params;
  const accentAss = hexToAssColor(editPlan.accentColor || "#F2CF66", "00");
  const backdropAss = hexToAssColor(editPlan.backdropColor || "#140D0B", "40");
  const fontName = process.platform === "win32" ? "Arial" : "DejaVu Sans";
  const captionStyle = editPlan.captionStyle || "bold-outline";
  const captionAlignment = editPlan.captionPosition === "center" ? 5 : 2;
  const captionMarginV = editPlan.captionPosition === "center" ? 0 : 240;

  // BorderStyle 3 = solid/translucent box behind caption text (CapCut-style)
  // BorderStyle 1 = crisp outline + shadow
  const captionStyleLine =
    captionStyle === "boxed"
      ? `Style: Caption,${fontName},44,&H00FFFFFF&,&H00FFFFFF&,&H55000000&,&H55000000&,-1,0,0,0,100,100,0,0,3,14,0,${captionAlignment},52,52,${captionMarginV},1`
      : captionStyle === "minimal"
        ? `Style: Caption,${fontName},42,&H00FFFFFF&,&H00FFFFFF&,&H90000000&,&H80000000&,-1,0,0,0,100,100,0.5,0,1,2.5,1.5,${captionAlignment},52,52,${captionMarginV},1`
        : `Style: Caption,${fontName},46,&H00FFFFFF&,&H00FFFFFF&,&H00000000&,&H90000000&,-1,0,0,0,100,100,0,0,1,5,2,${captionAlignment},52,52,${captionMarginV},1`;

  const lines: string[] = [
    "[Script Info]",
    "Title: JustDrop Reel",
    "ScriptType: v4.00+",
    `PlayResX: ${OUTPUT_WIDTH}`,
    `PlayResY: ${OUTPUT_HEIGHT}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Brand,${fontName},28,&H00FFFFFF&,&H00FFFFFF&,&H00111111&,${backdropAss}&,-1,0,0,0,100,100,1,0,3,10,0,7,36,36,56,1`,
    `Style: Headline,${fontName},58,${accentAss}&,&H00FFFFFF&,&H00111111&,&H80000000&,-1,0,0,0,100,100,2,0,1,5,2,8,44,44,142,1`,
    captionStyleLine,
    `Style: Cta,${fontName},26,&H00111111&,&H00111111&,${accentAss}&,${accentAss}&,-1,0,0,0,100,100,1,0,3,10,0,2,40,40,115,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const fullEnd = formatAssTime(durationSec);

  const safeBrand = escapeAssText(businessName || "");
  if (safeBrand) {
    lines.push(`Dialogue: 2,0:00:00.00,${fullEnd},Brand,,0,0,0,, ${safeBrand} `);
  }

  const safeHeadline = escapeAssText(editPlan.headline || "").toUpperCase();
  if (safeHeadline) {
    const headlineEnd = Math.min(durationSec, Math.max(3.5, durationSec * 0.45));
    lines.push(
      `Dialogue: 2,0:00:00.00,${formatAssTime(headlineEnd)},Headline,,0,0,0,,{\\fad(180,350)}${safeHeadline}`
    );
  }

  if (captionsOn) {
    const caps =
      Array.isArray(editPlan.captions) && editPlan.captions.length > 0
        ? editPlan.captions
        : editPlan.hookCaption
          ? [
              {
                startPct: 0,
                endPct: 100,
                text: editPlan.hookCaption,
                highlightWord: "",
              },
            ]
          : [];

    for (const cap of caps) {
      const text = escapeAssText(cap.text || "");
      if (!text) continue;
      const hasSec =
        typeof cap.startSec === "number" &&
        typeof cap.endSec === "number" &&
        Number.isFinite(cap.startSec) &&
        Number.isFinite(cap.endSec) &&
        cap.endSec > cap.startSec;
      const startSec = hasSec
        ? clamp(cap.startSec!, 0, durationSec)
        : clamp((Number(cap.startPct) / 100) * durationSec, 0, durationSec);
      const endSec = hasSec
        ? clamp(cap.endSec!, startSec + 0.35, durationSec)
        : clamp((Number(cap.endPct) / 100) * durationSec, startSec + 0.5, durationSec);
      if (endSec <= startSec) continue;
      const styled = highlightCaptionForAss(text, cap.highlightWord, accentAss);
      lines.push(
        `Dialogue: 3,${formatAssTime(startSec)},${formatAssTime(endSec)},Caption,,0,0,0,,{\\fad(90,90)}${styled}`
      );
    }
  }

  const safeWa = escapeAssText(whatsappNumber || "");
  if (safeWa) {
    const waLabel = safeWa.startsWith("+91") && safeWa.length === 13
      ? `+91 ${safeWa.slice(3, 8)} ${safeWa.slice(8)}`
      : safeWa;
    lines.push(`Dialogue: 2,0:00:00.00,${fullEnd},Cta,,0,0,0,, WHATSAPP ${waLabel} `);
  }

  return `${lines.join("\n")}\n`;
}

function buildBrollSchedule(
  totalDuration: number,
  count: number,
  reelStyle: "shop" | "founder" = "shop"
): Array<{ start: number; end: number }> {
  if (count <= 0 || totalDuration < 4) return [];

  // Keep the first ~1.5s and last ~1.5s on the speaker/main video
  const windowStart = Math.min(1.6, totalDuration * 0.14);
  const windowEnd = Math.max(windowStart + 1.5, totalDuration - Math.min(1.6, totalDuration * 0.14));
  const usable = Math.max(0.8, windowEnd - windowStart);

  // Founder mode keeps more focus on the speaker talking (shorter B-roll peeks)
  const maxClip = reelStyle === "founder" ? 1.3 : 2.6;
  const usableRatio = reelStyle === "founder" ? 0.35 : 0.55;
  const desiredClipLen = Math.min(maxClip, Math.max(0.9, (usable * usableRatio) / count));
  const step = usable / count;

  const schedule: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < count; i++) {
    const slotCenter = windowStart + step * (i + 0.5);
    const clipLen = Math.min(desiredClipLen, step * 0.85);
    const start = clamp(slotCenter - clipLen / 2, windowStart, windowEnd - 0.6);
    const end = clamp(start + clipLen, start + 0.6, windowEnd);
    schedule.push({
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
    });
  }
  return schedule;
}

export async function renderReelWithFfmpeg(params: RenderReelParams): Promise<RenderReelResult> {
  const ffmpegBin = await resolveFfmpegPath();
  if (!ffmpegBin) {
    throw new Error(
      "FFmpeg is not installed on this server. Install FFmpeg or set FFMPEG_PATH in .env.local."
    );
  }

  const mainProbe = await probeMedia(params.mainVideoPath);
  const originalDurationSec = clamp(mainProbe.durationSec, 1, MAX_RENDER_DURATION_SEC);

  // Sanitize AI-selected cut segments against the actual source duration
  const validSegments: ReelSegment[] = (params.segments || [])
    .slice(0, 6)
    .map((s) => {
      const start = clamp(s.startSec, 0, Math.max(0, originalDurationSec - 0.5));
      const end = clamp(s.endSec, start + 0.5, originalDurationSec);
      return { startSec: Number(start.toFixed(2)), endSec: Number(end.toFixed(2)), reason: s.reason };
    })
    .filter((s) => s.endSec - s.startSec >= 0.5);

  const effectiveSegments: ReelSegment[] =
    validSegments.length > 0
      ? validSegments
      : [{ startSec: 0, endSec: Number(originalDurationSec.toFixed(2)) }];

  const durationSec = clamp(
    effectiveSegments.reduce((sum, s) => sum + (s.endSec - s.startSec), 0),
    0.5,
    MAX_RENDER_DURATION_SEC
  );
  const needsSegmentConcat =
    effectiveSegments.length > 1 ||
    effectiveSegments[0].startSec > 0.05 ||
    effectiveSegments[0].endSec < originalDurationSec - 0.05;

  const subsFileName = "reel-subs.ass";
  const outputFileName = "rendered-reel.mp4";
  const subsPath = path.join(params.workDir, subsFileName);
  const outputPath = path.join(params.workDir, outputFileName);

  const assContent = buildReelAssSubtitles({
    durationSec,
    editPlan: params.editPlan,
    businessName: params.businessName,
    whatsappNumber: params.whatsappNumber,
    captionsOn: params.captionsOn,
  });
  await fs.writeFile(subsPath, assContent, "utf8");

  // Map Gemini colorGrade into FFmpeg `eq` filter (note: FFmpeg brightness is -1..1 offset around 0)
  const grade = params.editPlan.colorGrade;
  const sat = clamp(grade?.saturate ?? 1.12, 0.7, 1.6).toFixed(2);
  const con = clamp(grade?.contrast ?? 1.06, 0.7, 1.5).toFixed(2);
  const bri = clamp((grade?.brightness ?? 1.02) - 1, -0.3, 0.3).toFixed(3);

  const brollItems: Array<{ kind: "photo" | "clip"; path: string }> = [
    ...params.photoPaths.map((p) => ({ kind: "photo" as const, path: p })),
    ...params.extraClipPaths.map((p) => ({ kind: "clip" as const, path: p })),
  ];
  const schedule = buildBrollSchedule(
    durationSec,
    brollItems.length,
    params.editPlan.reelStyle || "shop"
  );
  const activeBroll = brollItems.slice(0, schedule.length);

  const inputs: string[] = ["-i", path.basename(params.mainVideoPath)];
  for (let i = 0; i < activeBroll.length; i++) {
    const item = activeBroll[i];
    const slot = schedule[i];
    if (item.kind === "photo") {
      // Bound image loop to slot end + buffer so FFmpeg stops cleanly
      inputs.push("-loop", "1", "-t", String(Math.max(0.5, slot.end - slot.start + 0.2)), "-i", path.basename(item.path));
    } else {
      inputs.push("-stream_loop", "-1", "-t", String(Math.max(0.5, slot.end - slot.start + 0.2)), "-i", path.basename(item.path));
    }
  }

  let musicInputIndex: number | null = null;
  if (params.musicOn !== false && params.musicPath) {
    musicInputIndex = 1 + activeBroll.length;
    inputs.push("-stream_loop", "-1", "-i", params.musicPath);
  }

  const filterParts: string[] = [];

  // Cut & concatenate AI-selected segments cleanly (or pass through single full segment)
  let baseAudioLabel = "";
  if (needsSegmentConcat) {
    const concatInputs: string[] = [];
    for (let i = 0; i < effectiveSegments.length; i++) {
      const seg = effectiveSegments[i];
      filterParts.push(
        `[0:v]trim=start=${seg.startSec.toFixed(2)}:end=${seg.endSec.toFixed(
          2
        )},setpts=PTS-STARTPTS,scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=increase,crop=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT},setsar=1,fps=${OUTPUT_FPS}[sv${i}]`
      );
      if (mainProbe.hasAudio) {
        filterParts.push(
          `[0:a]atrim=start=${seg.startSec.toFixed(2)}:end=${seg.endSec.toFixed(
            2
          )},asetpts=PTS-STARTPTS,aresample=44100[sa${i}]`
        );
        concatInputs.push(`[sv${i}][sa${i}]`);
      } else {
        concatInputs.push(`[sv${i}]`);
      }
    }

    if (mainProbe.hasAudio) {
      filterParts.push(
        `${concatInputs.join("")}concat=n=${effectiveSegments.length}:v=1:a=1[cv][ca]`
      );
      baseAudioLabel = "[ca]";
    } else {
      filterParts.push(
        `${concatInputs.join("")}concat=n=${effectiveSegments.length}:v=1:a=0[cv]`
      );
    }

    filterParts.push(
      `[cv]eq=saturation=${sat}:contrast=${con}:brightness=${bri},format=yuv420p[base0]`
    );
  } else {
    filterParts.push(
      `[0:v]trim=0:${durationSec.toFixed(2)},setpts=PTS-STARTPTS,scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=increase,crop=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT},setsar=1,fps=${OUTPUT_FPS},eq=saturation=${sat}:contrast=${con}:brightness=${bri},format=yuv420p[base0]`
    );
    if (mainProbe.hasAudio) {
      baseAudioLabel = "[0:a]";
    }
  }

  let currentVideoLabel = "base0";

  // Overlay photos & extra video clips smoothly on top while keeping voice audio intact
  for (let i = 0; i < activeBroll.length; i++) {
    const inputIdx = i + 1;
    const slot = schedule[i];
    const slotDur = Math.max(0.5, slot.end - slot.start);
    const fadeDur = Math.min(0.25, slotDur * 0.2);
    const outFadeStart = Math.max(0, slotDur - fadeDur);
    const brollLabel = `broll${i}`;
    const nextVideoLabel = `base${i + 1}`;

    if (activeBroll[i].kind === "photo") {
      // Slight subtle zoom-in look via scale + animated crop center, then fade alpha cleanly
      filterParts.push(
        `[${inputIdx}:v]scale=${OUTPUT_WIDTH + 60}:${OUTPUT_HEIGHT + 106}:force_original_aspect_ratio=increase,crop=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:'(iw-${OUTPUT_WIDTH})/2':'(ih-${OUTPUT_HEIGHT})/2',fps=${OUTPUT_FPS},eq=saturation=${sat}:contrast=${con}:brightness=${bri},format=yuva420p,fade=t=in:st=0:d=${fadeDur.toFixed(
          2
        )}:alpha=1,fade=t=out:st=${outFadeStart.toFixed(2)}:d=${fadeDur.toFixed(
          2
        )}:alpha=1,setpts=PTS+${slot.start.toFixed(2)}/TB[${brollLabel}]`
      );
    } else {
      filterParts.push(
        `[${inputIdx}:v]trim=0:${slotDur.toFixed(
          2
        )},scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=increase,crop=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT},fps=${OUTPUT_FPS},eq=saturation=${sat}:contrast=${con}:brightness=${bri},format=yuva420p,fade=t=in:st=0:d=${fadeDur.toFixed(
          2
        )}:alpha=1,fade=t=out:st=${outFadeStart.toFixed(2)}:d=${fadeDur.toFixed(
          2
        )}:alpha=1,setpts=PTS-STARTPTS+${slot.start.toFixed(2)}/TB[${brollLabel}]`
      );
    }

    filterParts.push(
      `[${currentVideoLabel}][${brollLabel}]overlay=0:0:enable='between(t,${slot.start.toFixed(
        2
      )},${slot.end.toFixed(2)})':eof_action=pass[${nextVideoLabel}]`
    );
    currentVideoLabel = nextVideoLabel;
  }

  // Burn in Gemini ASS subtitles / brand badge / headline / WhatsApp CTA and normalize to limited-range yuv420p for social platform compatibility
  filterParts.push(`[${currentVideoLabel}]ass=${subsFileName},scale=out_range=tv,format=yuv420p[vout]`);

  // Audio processing: clean voice polish + optional background music bed if track exists
  let audioMapLabel: string | null = null;
  if (mainProbe.hasAudio && baseAudioLabel) {
    filterParts.push(
      `${baseAudioLabel}atrim=0:${durationSec.toFixed(
        2
      )},asetpts=PTS-STARTPTS,highpass=f=80,acompressor=threshold=-18dB:ratio=2.5:attack=10:release=120,aresample=44100[voice]`
    );

    if (musicInputIndex !== null) {
      filterParts.push(
        `[${musicInputIndex}:a]atrim=0:${durationSec.toFixed(
          2
        )},asetpts=PTS-STARTPTS,volume=0.10,aresample=44100[bgm]`
      );
      filterParts.push(
        `[voice][bgm]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[aout]`
      );
    } else {
      filterParts.push(`[voice]anull[aout]`);
    }
    audioMapLabel = "[aout]";
  } else if (musicInputIndex !== null) {
    filterParts.push(
      `[${musicInputIndex}:a]atrim=0:${durationSec.toFixed(
        2
      )},asetpts=PTS-STARTPTS,volume=0.25,aresample=44100[aout]`
    );
    audioMapLabel = "[aout]";
  }

  const args: string[] = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    ...inputs,
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[vout]",
  ];

  if (audioMapLabel) {
    args.push("-map", audioMapLabel, "-c:a", "aac", "-b:a", "128k");
  }

  args.push(
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "24",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-t",
    durationSec.toFixed(2),
    outputFileName
  );

  try {
    await execFileAsync(ffmpegBin, args, {
      cwd: params.workDir,
      timeout: 180000,
      maxBuffer: 10 * 1024 * 1024,
    });
  } catch (err: unknown) {
    const stderr =
      err && typeof err === "object" && "stderr" in err ? String((err as { stderr?: unknown }).stderr || "") : "";
    const msg = err instanceof Error ? err.message : "FFmpeg failed";
    throw new Error(`FFmpeg render failed: ${stderr.trim() || msg}`);
  }

  const stat = await fs.stat(outputPath);

  return {
    outputPath,
    durationSec,
    originalDurationSec,
    segmentsKept: effectiveSegments.length,
    width: OUTPUT_WIDTH,
    height: OUTPUT_HEIGHT,
    fileSizeBytes: stat.size,
    brollCount: activeBroll.length,
    usedMusicTrack: musicInputIndex !== null,
    ffmpegBinary: ffmpegBin,
  };
}
