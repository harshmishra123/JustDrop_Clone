import fs from "node:fs/promises";
import type {
  CaptionPosition,
  CaptionStyle,
  ReelLanguage,
  ReelSegment,
  ReelStyle,
  TargetLengthOption,
  TimedCaption,
} from "@/lib/reelTypes";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_MODELS = ["gemini-3.5-flash", "gemini-3.1-flash-lite"];

export interface TranscriptionResult {
  captions: TimedCaption[];
  transcript: string;
  model: string;
}

export interface DirectedReelResult {
  segments: ReelSegment[];
  captions: TimedCaption[];
  transcript: string;
  cutSummary: string;
  headline?: string;
  accentColor?: string;
  backdropColor?: string;
  captionStyle?: CaptionStyle;
  captionPosition?: CaptionPosition;
  colorGrade?: {
    saturate: number;
    contrast: number;
    brightness: number;
    sepia: number;
  };
  musicMood?: string;
  suggestedCaption?: string;
  enhancementNotes?: string[];
  model: string;
}

function getCleanApiKey(): string {
  const raw = process.env.GEMINI_API_KEY || "";
  return raw.trim().replace(/^["']|["']$/g, "");
}

function clamp(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function isValidHex(val: unknown): val is string {
  return typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

export function isGeminiConfigured(): boolean {
  const key = getCleanApiKey();
  return Boolean(key && key !== "your_gemini_api_key");
}

/**
 * Normalizes AI-selected segments so FFmpeg can cut and stitch them safely.
 */
export function normalizeSegments(
  rawSegments: ReelSegment[] | undefined,
  durationSec: number,
  targetLength: TargetLengthOption = "auto"
): ReelSegment[] {
  const safeDur = Math.max(1, durationSec);

  if (targetLength === "full") {
    return [{ startSec: 0, endSec: Number(safeDur.toFixed(2)), reason: "Full video kept as requested" }];
  }

  const cleaned: ReelSegment[] = [];
  if (Array.isArray(rawSegments)) {
    for (const seg of rawSegments.slice(0, 6)) {
      const start = clamp(seg?.startSec, 0, Math.max(0, safeDur - 0.5), 0);
      const end = clamp(seg?.endSec, start + 0.5, safeDur, safeDur);
      if (end - start >= 0.5) {
        cleaned.push({
          startSec: Number(start.toFixed(2)),
          endSec: Number(end.toFixed(2)),
          reason: typeof seg?.reason === "string" ? seg.reason.trim().slice(0, 120) : undefined,
        });
      }
    }
  }

  if (cleaned.length > 0) {
    // Check total length doesn't exceed a sane cap when target length is explicit
    return cleaned;
  }

  // Fallback when no segments returned: honor explicit numeric target length if shorter than source
  const targetNum = Number(targetLength);
  if (Number.isFinite(targetNum) && targetNum > 0 && safeDur > targetNum + 0.5) {
    return [
      {
        startSec: 0,
        endSec: Number(targetNum.toFixed(2)),
        reason: `Trimmed to first ${targetNum}s`,
      },
    ];
  }

  return [{ startSec: 0, endSec: Number(safeDur.toFixed(2)), reason: "Full video kept" }];
}

/**
 * Deterministically maps original-video timestamps of spoken captions
 * onto the new stitched cut timeline (0..totalKeptDuration).
 * Keeps captions 100% synced even when segments are cut out or reordered!
 */
export function remapCaptionsToCutTimeline(
  segments: ReelSegment[],
  originalCaptions: TimedCaption[]
): { captions: TimedCaption[]; totalDurationSec: number } {
  const totalDurationSec = Math.max(
    0.5,
    segments.reduce((sum, s) => sum + Math.max(0, s.endSec - s.startSec), 0)
  );

  const remapped: TimedCaption[] = [];
  let cursor = 0;

  for (const seg of segments) {
    const segLen = Math.max(0, seg.endSec - seg.startSec);
    if (segLen <= 0.1) continue;

    for (const cap of originalCaptions) {
      const capStart =
        typeof cap.startSec === "number" && Number.isFinite(cap.startSec)
          ? cap.startSec
          : 0;
      const capEnd =
        typeof cap.endSec === "number" && Number.isFinite(cap.endSec)
          ? cap.endSec
          : capStart + 2;

      const overlapStart = Math.max(seg.startSec, capStart);
      const overlapEnd = Math.min(seg.endSec, capEnd);
      if (overlapEnd - overlapStart < 0.25) continue;

      const mappedStart = cursor + (overlapStart - seg.startSec);
      const mappedEnd = cursor + (overlapEnd - seg.startSec);
      remapped.push({
        startSec: Number(mappedStart.toFixed(2)),
        endSec: Number(mappedEnd.toFixed(2)),
        startPct: Math.round((mappedStart / totalDurationSec) * 100),
        endPct: Math.round((mappedEnd / totalDurationSec) * 100),
        text: cap.text,
        highlightWord: cap.highlightWord,
      });
    }

    cursor += segLen;
  }

  remapped.sort((a, b) => (a.startSec ?? 0) - (b.startSec ?? 0));
  for (let i = 0; i < remapped.length - 1; i++) {
    const currEnd = remapped[i].endSec ?? 0;
    const nextStart = remapped[i + 1].startSec ?? 0;
    if (currEnd > nextStart) {
      remapped[i].endSec = Number(Math.max((remapped[i].startSec ?? 0) + 0.25, nextStart).toFixed(2));
      remapped[i].endPct = Math.round(((remapped[i].endSec ?? 0) / totalDurationSec) * 100);
    }
  }

  return { captions: remapped, totalDurationSec };
}

/**
 * Full AI Reel Director: listens to the uploaded video's audio + reads the user's prompt
 * and target duration, then chooses the exact cut segments AND synced spoken captions
 * AND visual style (headline, colors, caption style/position, color grading).
 */
export async function directReelWithGemini(params: {
  audioPath: string;
  durationSec: number;
  title?: string;
  businessName?: string;
  category?: string;
  whatsappNumber?: string;
  userPrompt?: string;
  targetLength?: TargetLengthOption;
  language?: ReelLanguage;
  reelStyle?: ReelStyle;
  captionsOn?: boolean;
  musicOn?: boolean;
  photoCount?: number;
  clipCount?: number;
}): Promise<{ result: DirectedReelResult | null; reason?: string }> {
  const apiKey = getCleanApiKey();
  if (!apiKey || apiKey === "your_gemini_api_key") {
    return { result: null, reason: "GEMINI_API_KEY is not configured" };
  }

  const configuredModel = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const candidateModels = Array.from(new Set([configuredModel, DEFAULT_MODEL, ...FALLBACK_MODELS]));
  const audioBuffer = await fs.readFile(params.audioPath);
  if (audioBuffer.byteLength === 0) {
    return { result: null, reason: "Extracted audio track is empty" };
  }
  if (audioBuffer.byteLength > 12 * 1024 * 1024) {
    return { result: null, reason: "Audio track too large for inline Gemini analysis" };
  }

  const duration = Math.max(1, params.durationSec);
  const target = params.targetLength || "auto";
  const targetInstruction =
    target === "full"
      ? `Keep the FULL video (1 segment: 0.0 to ${duration.toFixed(2)}). Do NOT cut it shorter.`
      : target === "auto"
        ? `Cut out any boring silence, long pauses, filler, or weak intro/outro so the reel feels tight and scroll-stopping (for short videos under 12s, keep all useful speech).`
        : `Select the strongest highlights totaling roughly ${target} seconds (if the source video is shorter than ${target}s, keep the best full speech).`;

  const userPromptBlock = params.userPrompt?.trim()
    ? `USER'S EDITING PROMPT (follow carefully!):\n"${params.userPrompt.trim()}"`
    : `USER'S EDITING PROMPT: None provided — automatically cut a punchy, high-retention product reel with synced captions.`;

  const lang = params.language || "auto";
  const languageInstruction =
    lang === "hindi"
      ? `Spoken/caption language: Hindi (write captions in clear Romanized Hinglish so standard subtitle fonts render cleanly).`
      : lang === "marathi"
        ? `Spoken/caption language: Marathi (write captions in clear Romanized Marathi so standard subtitle fonts render cleanly).`
        : lang === "english"
          ? `Spoken/caption language: English.`
          : `Detect the spoken language automatically. If Hindi/Marathi or another Indian language is spoken, write captions in clear Roman script (Hinglish/Marathi-Roman) so standard subtitle fonts render cleanly.`;

  const style = params.reelStyle || "shop";
  const styleInstruction =
    style === "founder"
      ? `Reel style: FOUNDER (personal brand — keep the focus on the founder speaking, warm authentic tone, clean minimal overlays, highlight story/trust moments).`
      : `Reel style: SHOP (sales & product showcase — spotlight products, features, prices, offers, and strong WhatsApp CTA).`;

  const prompt = `You are an expert short-form vertical reel editor (Instagram Reels / YouTube Shorts / TikTok).
Listen carefully to the attached audio track from a ${duration.toFixed(1)}-second video.

Context:
- Video title: "${params.title || "Product reel"}"
- Business name: "${params.businessName || "Brand"}"
- Category: "${params.category || "other"}"
- WhatsApp CTA available: ${params.whatsappNumber ? "yes" : "no"}
- Extra product photos to weave in as B-roll: ${params.photoCount || 0}
- Extra video clips to weave in as B-roll: ${params.clipCount || 0}
- Background music toggled on: ${params.musicOn !== false ? "yes" : "no"}
- Auto-captions toggled on: ${params.captionsOn !== false ? "yes" : "no"}
- ${languageInstruction}
- ${styleInstruction}

${userPromptBlock}

Target length instruction:
${targetInstruction}

Tasks:
1. "segments": Choose 1 to 5 segments from the ORIGINAL video timeline (0.0 to ${duration.toFixed(
    2
  )} seconds) to KEEP and stitch into the final reel! Respect the user's prompt (e.g., if they ask for specific moments, hook first, removing intro/pauses, or a specific duration). Never invent timestamps beyond ${duration.toFixed(
    2
  )}. You may reorder segments (e.g. strongest hook first) if it matches the prompt.
2. "cutSummary": 1 short sentence explaining what you kept/cut (e.g., "Cut dead air and opening pause; kept the fabric showcase and WhatsApp CTA.").
3. "transcript": Full verbatim spoken transcript of the audio.
4. "captions": Transcribe ALL spoken speech across the ORIGINAL timeline (0.0 to ${duration.toFixed(
    2
  )}) into SHORT, punchy 3–6 word subtitle chunks with accurate "startSec" and "endSec" matching the audio (split long sentences into multiple quick subtitles!). Pick ONE impactful "highlightWord" verbatim from each caption text. If the speaker speaks Hindi or another Indian language, write it in clear Roman script (Hinglish) so subtitle fonts render cleanly. (We will automatically remap these captions to the cut segments!)
5. Style the reel to match the user's prompt:
   - "headline": punchy 2-3 word uppercase cover headline
   - "accentColor": 6-digit hex color matching the prompt/mood (e.g. "#FACC15" yellow, "#F26B3A" orange)
   - "backdropColor": dark rich 6-digit hex color
   - "captionStyle": one of "bold-outline" | "boxed" | "minimal" (use "boxed" for pill/CapCut box look)
   - "captionPosition": one of "bottom" | "center"
   - "colorGrade": { "saturate": 0.85..1.4, "contrast": 0.9..1.25, "brightness": 0.9..1.15, "sepia": 0..0.18 }
   - "musicMood": short music recommendation
   - "suggestedCaption": ready-to-post social caption with 4–5 hashtags
   - "enhancementNotes": array of 3–4 short bullet strings describing the cuts & style changes made

Return strictly valid JSON with those exact keys.`;

  try {
    let data: {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      }>;
    } | null = null;
    let model = configuredModel;
    let lastError = "";

    for (const tryModel of candidateModels) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        tryModel
      )}:generateContent`;

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: "audio/mp3",
                    data: audioBuffer.toString("base64"),
                  },
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.25,
          },
        }),
      });

      if (response.ok) {
        data = await response.json();
        model = tryModel;
        break;
      }

      lastError = `Gemini (${tryModel}) returned HTTP ${response.status}`;
      if (response.status !== 404 && response.status !== 429 && response.status !== 503) {
        return { result: null, reason: lastError };
      }
    }

    if (!data) {
      return { result: null, reason: lastError || "No available Gemini model responded" };
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const rawText =
      parts.find((p) => !p.thought && typeof p.text === "string")?.text ||
      parts.find((p) => typeof p.text === "string")?.text ||
      "";

    const parsed = JSON.parse(rawText) as {
      segments?: ReelSegment[];
      cutSummary?: unknown;
      transcript?: unknown;
      captions?: Array<Record<string, unknown>>;
      headline?: unknown;
      accentColor?: unknown;
      backdropColor?: unknown;
      captionStyle?: unknown;
      captionPosition?: unknown;
      colorGrade?: Record<string, unknown>;
      musicMood?: unknown;
      suggestedCaption?: unknown;
      enhancementNotes?: unknown;
    };

    const segments = normalizeSegments(parsed.segments, duration, target);

    const rawCaps = Array.isArray(parsed.captions) ? parsed.captions : [];
    const captions: TimedCaption[] = [];
    for (const item of rawCaps) {
      const text = typeof item?.text === "string" ? item.text.trim() : "";
      if (!text) continue;
      const startSec = clamp(item.startSec, 0, Math.max(0, duration - 0.2), 0);
      const endSec = clamp(item.endSec, startSec + 0.35, duration, Math.min(duration, startSec + 2.5));
      const highlightWord = typeof item.highlightWord === "string" ? item.highlightWord.trim() : "";
      captions.push({
        startSec: Number(startSec.toFixed(2)),
        endSec: Number(endSec.toFixed(2)),
        startPct: Math.round((startSec / duration) * 100),
        endPct: Math.round((endSec / duration) * 100),
        text,
        highlightWord,
      });
    }

    const captionStyle: CaptionStyle | undefined =
      parsed.captionStyle === "boxed" ||
      parsed.captionStyle === "minimal" ||
      parsed.captionStyle === "bold-outline"
        ? parsed.captionStyle
        : undefined;

    const captionPosition: CaptionPosition | undefined =
      parsed.captionPosition === "center" || parsed.captionPosition === "bottom"
        ? parsed.captionPosition
        : undefined;

    return {
      result: {
        segments,
        captions,
        transcript: typeof parsed.transcript === "string" ? parsed.transcript.trim() : "",
        cutSummary:
          typeof parsed.cutSummary === "string" && parsed.cutSummary.trim()
            ? parsed.cutSummary.trim()
            : `Kept ${segments.length} segment${segments.length === 1 ? "" : "s"} from ${duration.toFixed(
                1
              )}s video`,
        headline:
          typeof parsed.headline === "string" && parsed.headline.trim()
            ? parsed.headline.trim().toUpperCase().slice(0, 28)
            : undefined,
        accentColor: isValidHex(parsed.accentColor) ? parsed.accentColor : undefined,
        backdropColor: isValidHex(parsed.backdropColor) ? parsed.backdropColor : undefined,
        captionStyle,
        captionPosition,
        colorGrade: parsed.colorGrade
          ? {
              saturate: clamp(parsed.colorGrade.saturate, 0.85, 1.4, 1.12),
              contrast: clamp(parsed.colorGrade.contrast, 0.9, 1.25, 1.08),
              brightness: clamp(parsed.colorGrade.brightness, 0.9, 1.15, 1.03),
              sepia: clamp(parsed.colorGrade.sepia, 0, 0.2, 0.02),
            }
          : undefined,
        musicMood: typeof parsed.musicMood === "string" ? parsed.musicMood.trim() : undefined,
        suggestedCaption:
          typeof parsed.suggestedCaption === "string" ? parsed.suggestedCaption.trim() : undefined,
        enhancementNotes: Array.isArray(parsed.enhancementNotes)
          ? parsed.enhancementNotes
              .filter((n): n is string => typeof n === "string" && n.trim().length > 0)
              .slice(0, 5)
          : undefined,
        model,
      },
    };
  } catch {
    return { result: null, reason: "Gemini director request failed" };
  }
}

export async function transcribeAudioWithGemini(params: {
  audioPath: string;
  durationSec: number;
  title?: string;
  businessName?: string;
}): Promise<{ result: TranscriptionResult | null; reason?: string }> {
  const directed = await directReelWithGemini({
    audioPath: params.audioPath,
    durationSec: params.durationSec,
    title: params.title,
    businessName: params.businessName,
    targetLength: "full",
    captionsOn: true,
  });

  if (!directed.result || directed.result.captions.length === 0) {
    return { result: null, reason: directed.reason || "No spoken words detected in audio" };
  }

  return {
    result: {
      captions: directed.result.captions,
      transcript: directed.result.transcript,
      model: directed.result.model,
    },
  };
}
