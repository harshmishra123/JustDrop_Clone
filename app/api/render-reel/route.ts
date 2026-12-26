import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {
  countMusicTracks,
  extractAudioForTranscription,
  findAvailableMusicTrack,
  getFfmpegVersion,
  probeMedia,
  renderReelWithFfmpeg,
  resolveFfprobePath,
} from "@/lib/ffmpeg";
import {
  directReelWithGemini,
  isGeminiConfigured,
  normalizeSegments,
  remapCaptionsToCutTimeline,
} from "@/lib/geminiTranscribe";
import {
  buildFallbackEditPlan,
  type GeminiEditPlan,
  type ReelLanguage,
  type ReelSegment,
  type ReelStyle,
  type TargetLengthOption,
} from "@/lib/reelTypes";

function parseLanguage(raw: string): ReelLanguage {
  if (raw === "hindi" || raw === "marathi" || raw === "english" || raw === "auto") return raw;
  return "auto";
}

function parseStyle(raw: string): ReelStyle {
  if (raw === "founder" || raw === "shop") return raw;
  return "shop";
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const MAX_PHOTOS = 6;
const MAX_CLIPS = 3;
const MAX_FILE_BYTES = 150 * 1024 * 1024; // 150 MB per video safety cap
const MUSIC_DIR = path.join(process.cwd(), "public", "music");

function parseTargetLength(raw: string): TargetLengthOption {
  if (raw === "10" || raw === "15" || raw === "30" || raw === "full" || raw === "auto") {
    return raw;
  }
  return "auto";
}

function safeExtension(filename: string, mimeType: string, fallback: string): string {
  const extFromName = path.extname(filename || "").toLowerCase().replace(/[^.a-z0-9]/g, "");
  if (extFromName && extFromName.length <= 6) return extFromName;
  if (mimeType.includes("webm")) return ".webm";
  if (mimeType.includes("quicktime") || mimeType.includes("mov")) return ".mov";
  if (mimeType.includes("png")) return ".png";
  if (mimeType.includes("webp")) return ".webp";
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return ".jpg";
  if (mimeType.includes("mp4")) return ".mp4";
  return fallback;
}

export async function GET() {
  const [ffmpegVersion, ffprobePath, musicTracksAvailable] = await Promise.all([
    getFfmpegVersion(),
    resolveFfprobePath(),
    countMusicTracks(MUSIC_DIR),
  ]);

  return NextResponse.json({
    ok: true,
    ffmpegAvailable: Boolean(ffmpegVersion),
    ffmpegVersion,
    ffprobeAvailable: Boolean(ffprobePath),
    geminiConfigured: isGeminiConfigured(),
    geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    musicTracksAvailable,
    musicDirectory: "public/music",
  });
}

export async function POST(req: Request) {
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form-data request." }, { status: 400 });
  }

  const mainVideo = formData.get("video");
  if (!(mainVideo instanceof File) || mainVideo.size === 0) {
    return NextResponse.json({ error: "Main video file is required." }, { status: 400 });
  }
  if (mainVideo.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: "Main video is too large (max 150 MB for local FFmpeg rendering)." },
      { status: 413 }
    );
  }

  const title = String(formData.get("title") || "My reel").trim();
  const businessName = String(formData.get("businessName") || "").trim();
  const category = String(formData.get("category") || "other").trim();
  const whatsappNumber = String(formData.get("whatsappNumber") || "").trim();
  const userPrompt = String(formData.get("userPrompt") || "").trim().slice(0, 600);
  const targetLength = parseTargetLength(String(formData.get("targetLength") || "auto"));
  const language = parseLanguage(String(formData.get("language") || "auto"));
  const reelStyle = parseStyle(String(formData.get("reelStyle") || "shop"));
  const musicOn = String(formData.get("musicOn") ?? "true") !== "false";
  const captionsOn = String(formData.get("captionsOn") ?? "true") !== "false";

  let editPlan: GeminiEditPlan | null = null;
  const rawPlan = formData.get("editPlan");
  if (typeof rawPlan === "string" && rawPlan.trim()) {
    try {
      editPlan = JSON.parse(rawPlan) as GeminiEditPlan;
    } catch {
      editPlan = null;
    }
  }
  if (!editPlan) {
    editPlan = buildFallbackEditPlan({
      title,
      businessName,
      category,
      whatsappNumber,
      musicOn,
      captionsOn,
      userPrompt,
      targetLength,
    });
  }

  const workDir = path.join(os.tmpdir(), `justdrop-render-${crypto.randomUUID()}`);
  await fs.mkdir(workDir, { recursive: true });

  try {
    // Save main video
    const mainExt = safeExtension(mainVideo.name, mainVideo.type, ".mp4");
    const mainVideoPath = path.join(workDir, `main${mainExt}`);
    await fs.writeFile(mainVideoPath, Buffer.from(await mainVideo.arrayBuffer()));

    // Save optional photos (up to 6)
    const photoEntries = formData
      .getAll("photos")
      .filter((f): f is File => f instanceof File && f.size > 0);
    const photoPaths: string[] = [];
    for (let i = 0; i < Math.min(photoEntries.length, MAX_PHOTOS); i++) {
      const file = photoEntries[i];
      const ext = safeExtension(file.name, file.type, ".jpg");
      const out = path.join(workDir, `photo-${i}${ext}`);
      await fs.writeFile(out, Buffer.from(await file.arrayBuffer()));
      photoPaths.push(out);
    }

    // Save optional extra video clips (up to 3)
    const clipEntries = formData
      .getAll("clips")
      .filter((f): f is File => f instanceof File && f.size > 0 && f.size <= MAX_FILE_BYTES);
    const extraClipPaths: string[] = [];
    for (let i = 0; i < Math.min(clipEntries.length, MAX_CLIPS); i++) {
      const file = clipEntries[i];
      const ext = safeExtension(file.name, file.type, ".mp4");
      const out = path.join(workDir, `clip-${i}${ext}`);
      await fs.writeFile(out, Buffer.from(await file.arrayBuffer()));
      extraClipPaths.push(out);
    }

    const mainProbe = await probeMedia(mainVideoPath);

    // Default segments respect explicit target length even in fallback mode
    let segments: ReelSegment[] = normalizeSegments(editPlan.segments, mainProbe.durationSec, targetLength);
    let cutSummary =
      editPlan.cutSummary ||
      (segments.length === 1 && segments[0].endSec < mainProbe.durationSec - 0.5
        ? `Trimmed to first ${segments[0].endSec.toFixed(1)}s`
        : `Kept full ${mainProbe.durationSec.toFixed(1)}s clip`);
    let captionSource: "gemini-audio" | "gemini-plan" | "demo-plan" | "off" = captionsOn
      ? editPlan.editMode === "gemini"
        ? "gemini-plan"
        : "demo-plan"
      : "off";
    let captionCount = captionsOn ? editPlan.captions.length : 0;

    // Run full Gemini AI Reel Director on the actual voice track + user prompt!
    if (isGeminiConfigured() && mainProbe.hasAudio) {
      const audioPath = path.join(workDir, "voice.mp3");
      const extracted = await extractAudioForTranscription(
        mainVideoPath,
        audioPath,
        mainProbe.durationSec
      );
      if (extracted) {
        const { result: directed, reason: directorReason } = await directReelWithGemini({
          audioPath,
          durationSec: mainProbe.durationSec,
          title,
          businessName,
          category,
          whatsappNumber,
          userPrompt,
          targetLength,
          language,
          reelStyle,
          captionsOn,
          musicOn,
          photoCount: photoPaths.length,
          clipCount: extraClipPaths.length,
        });

        if (!directed && directorReason) {
          console.warn("[/api/render-reel] Gemini director fallback:", directorReason);
        }

        if (directed) {
          segments = directed.segments;
          cutSummary = directed.cutSummary;

          // Deterministically remap spoken captions onto the new cut timeline!
          const remapped = captionsOn
            ? remapCaptionsToCutTimeline(segments, directed.captions)
            : { captions: [], totalDurationSec: 0 };

          editPlan = {
            ...editPlan,
            editMode: "gemini",
            model: directed.model,
            segments,
            cutSummary,
            transcript: directed.transcript || editPlan.transcript,
            userPrompt: userPrompt || editPlan.userPrompt,
            language,
            reelStyle,
            headline: directed.headline || editPlan.headline,
            accentColor: directed.accentColor || editPlan.accentColor,
            backdropColor: directed.backdropColor || editPlan.backdropColor,
            captionStyle: directed.captionStyle || editPlan.captionStyle || "bold-outline",
            captionPosition: directed.captionPosition || editPlan.captionPosition || "bottom",
            colorGrade: directed.colorGrade || editPlan.colorGrade,
            musicMood: directed.musicMood || editPlan.musicMood,
            suggestedCaption: directed.suggestedCaption || editPlan.suggestedCaption,
            enhancementNotes: directed.enhancementNotes?.length
              ? directed.enhancementNotes
              : editPlan.enhancementNotes,
            captions: captionsOn
              ? remapped.captions.length > 0
                ? remapped.captions
                : editPlan.captions
              : [],
          };

          if (captionsOn && remapped.captions.length > 0) {
            captionSource = "gemini-audio";
            captionCount = remapped.captions.length;
          }
        }
      }
    }

    const musicPath = musicOn ? await findAvailableMusicTrack(MUSIC_DIR) : null;

    const result = await renderReelWithFfmpeg({
      workDir,
      mainVideoPath,
      photoPaths,
      extraClipPaths,
      musicPath,
      segments,
      editPlan,
      businessName,
      whatsappNumber,
      musicOn,
      captionsOn,
    });

    const mp4Buffer = await fs.readFile(result.outputPath);

    // Keep URI-safe header strings clean
    const safeSummaryHeader = encodeURIComponent(cutSummary.slice(0, 220));
    const safeHeadlineHeader = encodeURIComponent((editPlan.headline || "").slice(0, 60));

    return new NextResponse(new Uint8Array(mp4Buffer), {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": String(mp4Buffer.byteLength),
        "Cache-Control": "no-store",
        "X-Render-Engine": "ffmpeg",
        "X-Render-Edit-Mode": editPlan.editMode,
        "X-Render-Duration": result.durationSec.toFixed(2),
        "X-Render-Original-Duration": result.originalDurationSec.toFixed(2),
        "X-Render-Segments-Kept": String(result.segmentsKept),
        "X-Render-Cut-Summary": safeSummaryHeader,
        "X-Render-Headline": safeHeadlineHeader,
        "X-Render-Broll-Count": String(result.brollCount),
        "X-Render-Music-Used": result.usedMusicTrack ? "1" : "0",
        "X-Render-Resolution": `${result.width}x${result.height}`,
        "X-Caption-Source": captionSource,
        "X-Caption-Count": String(captionCount),
        "X-Caption-Style": editPlan.captionStyle || "bold-outline",
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to render reel with FFmpeg.";
    console.error("[/api/render-reel]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
