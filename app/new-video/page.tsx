"use client";
import React, { Suspense, useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  X,
  Play,
  Plus,
  ChevronDown,
  Volume2,
  VolumeX,
  Loader2,
  Sparkles,
  Upload,
  Film,
  CheckCircle2,
  AlertTriangle,
  Scissors,
  Wand2,
  Check,
} from "lucide-react";
import ReelPlayerModal from "@/components/ReelPlayerModal";
import { formatDuration, getVideoBlob, saveVideoFile } from "@/lib/videoStore";
import { checkVideoHasAudio } from "@/lib/audioCheck";
import { consumeOneCredit, getNextResetLabel, loadProfile } from "@/lib/profile";
import {
  buildFallbackEditPlan,
  parsePromptStyleHints,
  type DemoReel,
  type GeminiEditPlan,
  type ReelLanguage,
  type ReelStyle,
  type RenderMeta,
  type TargetLengthOption,
} from "@/lib/reelTypes";

const LANGUAGE_OPTIONS: Array<{ value: ReelLanguage; label: string }> = [
  { value: "auto", label: "Found by itself" },
  { value: "hindi", label: "Hindi" },
  { value: "marathi", label: "Marathi" },
  { value: "english", label: "English" },
];

const STYLE_OPTIONS: Array<{ value: ReelStyle; label: string }> = [
  { value: "shop", label: "Shop" },
  { value: "founder", label: "Founder" },
];

const MAX_PHOTOS = 6;
const MAX_CLIPS = 3;

const PROMPT_PRESETS = [
  "Cut out pauses and start with the strongest hook",
  "Best 15s highlight reel with bold yellow captions",
  "CapCut-style boxed captions, vibrant colors",
  "Warm luxury vibe with clean center captions",
  "Fast punchy product promo under 10 seconds",
  "Keep the product details and WhatsApp CTA",
];

const TARGET_LENGTH_OPTIONS: Array<{ value: TargetLengthOption; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "10", label: "10s" },
  { value: "15", label: "15s" },
  { value: "30", label: "30s" },
  { value: "full", label: "Full" },
];

interface PhotoItem {
  id: string;
  file: File;
  previewUrl: string;
}

interface ClipItem {
  id: string;
  file: File;
  previewUrl: string;
  name: string;
}

interface EngineStatus {
  ffmpegAvailable: boolean;
  geminiConfigured: boolean;
  musicTracksAvailable: number;
}

function NewVideoContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const reeditId = searchParams.get("reedit");

  const [showOptions, setShowOptions] = useState(false);
  const [musicOn, setMusicOn] = useState(true);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [language, setLanguage] = useState<ReelLanguage>("auto");
  const [reelStyle, setReelStyle] = useState<ReelStyle>("shop");
  const [userPrompt, setUserPrompt] = useState("");
  const [targetLength, setTargetLength] = useState<TargetLengthOption>("auto");
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [clips, setClips] = useState<ClipItem[]>([]);
  const [videoName, setVideoName] = useState("");
  const [durationLabel, setDurationLabel] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [thumbDataUrl, setThumbDataUrl] = useState<string>("");
  const [isPlayerOpen, setIsPlayerOpen] = useState(false);
  const [isCheckingAudio, setIsCheckingAudio] = useState(false);
  const [audioVerified, setAudioVerified] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [rejectedFileName, setRejectedFileName] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [renderStage, setRenderStage] = useState<string>("");
  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [freeCredits, setFreeCredits] = useState(1);
  const [paidCredits, setPaidCredits] = useState(0);
  const [resetIn, setResetIn] = useState("");
  const [loadedReedit, setLoadedReedit] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<PhotoItem[]>([]);
  const clipsRef = useRef<ClipItem[]>([]);

  photosRef.current = photos;
  clipsRef.current = clips;

  useEffect(() => {
    const profile = loadProfile();
    setFreeCredits(profile.credits);
    setPaidCredits(profile.paidCredits);
    setResetIn(getNextResetLabel());

    fetch("/api/render-reel")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.ffmpegAvailable === "boolean") {
          setEngineStatus({
            ffmpegAvailable: data.ffmpegAvailable,
            geminiConfigured: Boolean(data.geminiConfigured),
            musicTracksAvailable: Number(data.musicTracksAvailable) || 0,
          });
        }
      })
      .catch(() => {});
  }, []);

  // Pre-load original video & prompt when user clicks "Re-edit" from a rendered reel
  useEffect(() => {
    if (!reeditId || loadedReedit) return;
    setLoadedReedit(true);

    (async () => {
      try {
        const raw = localStorage.getItem("justdrop_reels");
        const list = raw ? (JSON.parse(raw) as DemoReel[]) : [];
        const target = list.find((r) => r.id === reeditId);
        const origBlob =
          (await getVideoBlob(`${reeditId}:original`)) || (await getVideoBlob(reeditId));
        if (!origBlob) return;

        const fileType = origBlob.type && origBlob.type.startsWith("video/") ? origBlob.type : "video/mp4";
        const fileName = `${(target?.title || "reel").replace(/[^a-z0-9-_]+/gi, "-")}.mp4`;
        const file = new File([origBlob], fileName, { type: fileType });
        const previewUrl = URL.createObjectURL(origBlob);

        setSelectedFile(file);
        setVideoPreviewUrl(previewUrl);
        setVideoName(target?.title || "My reel");
        setDurationLabel(
          target?.renderMeta?.originalDurationSec
            ? formatDuration(target.renderMeta.originalDurationSec)
            : target?.duration || "0:15"
        );
        setThumbDataUrl(target?.thumb || "");
        setAudioVerified(true);
        if (target?.renderMeta?.userPrompt || target?.editPlan?.userPrompt) {
          setUserPrompt(target.renderMeta?.userPrompt || target.editPlan?.userPrompt || "");
        }
      } catch {}
    })();
  }, [reeditId, loadedReedit]);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [videoPreviewUrl]);

  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      clipsRef.current.forEach((c) => URL.revokeObjectURL(c.previewUrl));
    };
  }, []);

  const totalCredits = freeCredits + paidCredits;

  const clearSelectedVideo = () => {
    if (videoPreviewUrl) {
      URL.revokeObjectURL(videoPreviewUrl);
      setVideoPreviewUrl(null);
    }
    setSelectedFile(null);
    setVideoName("");
    setDurationLabel("");
    setThumbDataUrl("");
    setAudioVerified(false);
    setIsPlayerOpen(false);
  };

  const handleVideoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setIsCheckingAudio(true);
    setAudioError(null);
    setRejectedFileName(null);

    const check = await checkVideoHasAudio(file);
    setIsCheckingAudio(false);

    if (!check.hasAudio) {
      clearSelectedVideo();
      setRejectedFileName(file.name);
      setAudioError(
        check.message ||
          "This video has no sound. Please upload a video with your voice so we can edit your reel."
      );
      return;
    }

    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    const nextUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setVideoPreviewUrl(nextUrl);
    setAudioVerified(true);
    setAudioError(null);
    setRejectedFileName(null);
    setVideoName(file.name.replace(/\.[^.]+$/, "") || "Uploaded video");
    setDurationLabel("--:--");
    setThumbDataUrl("");

    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.muted = true;
    probe.playsInline = true;
    probe.src = nextUrl;

    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        setDurationLabel(formatDuration(probe.duration));
        probe.currentTime = Math.min(0.5, probe.duration / 4);
      }
    };

    probe.onseeked = () => {
      try {
        const canvas = document.createElement("canvas");
        const targetW = 320;
        const ratio = probe.videoWidth > 0 ? probe.videoHeight / probe.videoWidth : 16 / 9;
        canvas.width = targetW;
        canvas.height = Math.round(targetW * ratio);
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(probe, 0, 0, canvas.width, canvas.height);
          setThumbDataUrl(canvas.toDataURL("image/jpeg", 0.78));
        }
      } catch {}
    };
  };

  const handleExtraMedia = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    const newPhotos: PhotoItem[] = [];
    const newClips: ClipItem[] = [];
    let photoSlots = Math.max(0, MAX_PHOTOS - photos.length);
    let clipSlots = Math.max(0, MAX_CLIPS - clips.length);

    for (const file of files) {
      if (file.type.startsWith("image/") && photoSlots > 0) {
        photoSlots--;
        newPhotos.push({
          id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl: URL.createObjectURL(file),
        });
      } else if (file.type.startsWith("video/") && clipSlots > 0) {
        clipSlots--;
        newClips.push({
          id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          name: file.name.replace(/\.[^.]+$/, "") || "Clip",
        });
      }
    }

    if (newPhotos.length > 0) setPhotos((prev) => [...prev, ...newPhotos].slice(0, MAX_PHOTOS));
    if (newClips.length > 0) setClips((prev) => [...prev, ...newClips].slice(0, MAX_CLIPS));
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const removeClip = (id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((c) => c.id !== id);
    });
  };

  const applyPreset = (preset: string) => {
    setUserPrompt((prev) => {
      const clean = prev.trim();
      if (!clean) return preset;
      if (clean.toLowerCase().includes(preset.toLowerCase())) return clean;
      return `${clean}. ${preset}`;
    });
  };

  const handleMakeReel = async () => {
    if (!selectedFile || isCheckingAudio || audioError || totalCredits <= 0) return;
    setIsSaving(true);
    setRenderStage("Step 1/2: Gemini is planning your reel...");

    const profile = loadProfile();
    const reelId = `reel-${Date.now()}`;
    const safeTitle = videoName || "My reel";
    const safeDuration = durationLabel && durationLabel !== "--:--" ? durationLabel : "0:15";
    const cleanPrompt = userPrompt.trim();

    let editPlan: GeminiEditPlan;
    try {
      const res = await fetch("/api/enhance-reel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: safeTitle,
          duration: safeDuration,
          businessName: profile.businessName,
          category: profile.category,
          whatsappNumber: profile.whatsappNumber,
          musicOn,
          captionsOn,
          photoCount: photos.length,
          clipCount: clips.length,
          userPrompt: cleanPrompt || undefined,
          targetLength,
          language,
          reelStyle,
          frameDataUrl: thumbDataUrl.startsWith("data:image/") ? thumbDataUrl : undefined,
        }),
      });
      const data = await res.json();
      editPlan = data?.editPlan
        ? data.editPlan
        : buildFallbackEditPlan({
            title: safeTitle,
            businessName: profile.businessName,
            category: profile.category,
            whatsappNumber: profile.whatsappNumber,
            musicOn,
            captionsOn,
            userPrompt: cleanPrompt,
            targetLength,
          });
    } catch {
      editPlan = buildFallbackEditPlan({
        title: safeTitle,
        businessName: profile.businessName,
        category: profile.category,
        whatsappNumber: profile.whatsappNumber,
        musicOn,
        captionsOn,
        userPrompt: cleanPrompt,
        targetLength,
      });
    }

    // Apply prompt style hints onto the fallback/initial plan too
    const hints = parsePromptStyleHints(cleanPrompt);
    editPlan = {
      ...editPlan,
      userPrompt: cleanPrompt || editPlan.userPrompt,
      captionStyle: hints.captionStyle || editPlan.captionStyle || "bold-outline",
      captionPosition: hints.captionPosition || editPlan.captionPosition || "bottom",
    };

    // Step 2: Gemini AI Cut Director + FFmpeg real MP4 render
    setRenderStage(
      cleanPrompt
        ? "Step 2/2: Cutting reel to your prompt & adding captions..."
        : "Step 2/2: AI cutting highlights & rendering 9:16 MP4..."
    );
    let hasRenderedVideo = false;
    let renderMeta: RenderMeta | undefined;
    let finalDurationLabel = safeDuration;

    try {
      const formData = new FormData();
      formData.append("video", selectedFile);
      formData.append("title", safeTitle);
      formData.append("businessName", profile.businessName || "");
      formData.append("category", profile.category || "other");
      formData.append("whatsappNumber", profile.whatsappNumber || "");
      formData.append("userPrompt", cleanPrompt);
      formData.append("targetLength", targetLength);
      formData.append("language", language);
      formData.append("reelStyle", reelStyle);
      formData.append("musicOn", String(musicOn));
      formData.append("captionsOn", String(captionsOn));
      formData.append("editPlan", JSON.stringify(editPlan));
      photos.forEach((p) => formData.append("photos", p.file));
      clips.forEach((c) => formData.append("clips", c.file));

      const renderRes = await fetch("/api/render-reel", {
        method: "POST",
        body: formData,
      });

      const contentType = renderRes.headers.get("content-type") || "";
      if (renderRes.ok && contentType.includes("video/mp4")) {
        const renderedBlob = await renderRes.blob();
        const durationSec = Number(renderRes.headers.get("x-render-duration")) || 0;
        const originalDurationSec =
          Number(renderRes.headers.get("x-render-original-duration")) || durationSec;
        const segmentsKept = Number(renderRes.headers.get("x-render-segments-kept")) || 1;
        const cutSummaryRaw = renderRes.headers.get("x-render-cut-summary") || "";
        const cutSummary = cutSummaryRaw ? decodeURIComponent(cutSummaryRaw) : "";
        const headlineRaw = renderRes.headers.get("x-render-headline") || "";
        const returnedHeadline = headlineRaw ? decodeURIComponent(headlineRaw) : "";
        const editModeHeader = renderRes.headers.get("x-render-edit-mode");
        const brollCount = Number(renderRes.headers.get("x-render-broll-count")) || 0;
        const usedMusicTrack = renderRes.headers.get("x-render-music-used") === "1";
        const resolution = renderRes.headers.get("x-render-resolution") || "720x1280";
        const captionSourceRaw = renderRes.headers.get("x-caption-source") || "demo-plan";
        const captionSource =
          captionSourceRaw === "gemini-audio" ||
          captionSourceRaw === "gemini-plan" ||
          captionSourceRaw === "demo-plan" ||
          captionSourceRaw === "off"
            ? captionSourceRaw
            : "demo-plan";
        const captionCount = Number(renderRes.headers.get("x-caption-count")) || 0;
        const captionStyleHeader = renderRes.headers.get("x-caption-style");
        const captionStyle =
          captionStyleHeader === "boxed" ||
          captionStyleHeader === "minimal" ||
          captionStyleHeader === "bold-outline"
            ? captionStyleHeader
            : editPlan.captionStyle || "bold-outline";

        // Store the rendered MP4 as primary reel so playback & publishing use it
        await saveVideoFile(reelId, renderedBlob);
        // Store the unedited original separately for before/after comparison & re-editing
        await saveVideoFile(`${reelId}:original`, selectedFile);

        hasRenderedVideo = true;
        if (durationSec > 0) {
          finalDurationLabel = formatDuration(durationSec);
        }
        renderMeta = {
          engine: "ffmpeg",
          resolution,
          durationSec,
          originalDurationSec,
          segmentsKept,
          cutSummary: cutSummary || undefined,
          userPrompt: cleanPrompt || undefined,
          language,
          reelStyle,
          captionStyle,
          brollCount,
          usedMusicTrack,
          captionSource,
          captionCount,
          renderedAt: new Date().toISOString(),
        };

        const captionLabel =
          captionSource === "gemini-audio"
            ? `${captionCount} voice-synced captions (${captionStyle})`
            : captionSource === "off"
              ? "captions off"
              : `${captionCount} AI captions (${captionStyle})`;

        const cutLabel =
          segmentsKept > 1 || originalDurationSec - durationSec > 0.6
            ? `Cut ${originalDurationSec.toFixed(1)}s → ${durationSec.toFixed(1)}s (${segmentsKept} clip${
                segmentsKept === 1 ? "" : "s"
              })`
            : `Rendered ${durationSec.toFixed(1)}s`;

        editPlan = {
          ...editPlan,
          editMode: editModeHeader === "gemini" ? "gemini" : editPlan.editMode,
          headline: returnedHeadline || editPlan.headline,
          cutSummary: cutSummary || editPlan.cutSummary,
          userPrompt: cleanPrompt || editPlan.userPrompt,
          captionStyle,
          statusNote: `${cutLabel} · ${resolution} MP4 · ${captionLabel}${
            brollCount > 0 ? ` · ${brollCount} B-roll insert${brollCount === 1 ? "" : "s"}` : ""
          }.`,
        };
      } else {
        const errPayload = await renderRes.json().catch(() => ({}));
        const reason =
          typeof errPayload?.error === "string"
            ? errPayload.error
            : `FFmpeg returned HTTP ${renderRes.status}`;
        await saveVideoFile(reelId, selectedFile);
        editPlan = {
          ...editPlan,
          statusNote: `${editPlan.statusNote ? `${editPlan.statusNote} · ` : ""}FFmpeg render skipped: ${reason}`,
        };
      }
    } catch (err: unknown) {
      try {
        await saveVideoFile(reelId, selectedFile);
      } catch {}
      const reason = err instanceof Error ? err.message : "Unable to reach render endpoint";
      editPlan = {
        ...editPlan,
        statusNote: `${editPlan.statusNote ? `${editPlan.statusNote} · ` : ""}FFmpeg render skipped: ${reason}`,
      };
    }

    consumeOneCredit();

    try {
      const reels = JSON.parse(localStorage.getItem("justdrop_reels") || "[]");
      const newReel = {
        id: reelId,
        title: safeTitle,
        duration: finalDurationLabel,
        status: hasRenderedVideo ? "RENDERED MP4" : "AI READY",
        thumb: thumbDataUrl || "",
        createdAt: "Just now",
        hasUploadedVideo: true,
        hasRenderedVideo,
        renderMeta,
        editPlan,
      };
      localStorage.setItem("justdrop_reels", JSON.stringify([newReel, ...reels]));
    } catch {}

    setRenderStage("");
    router.push("/dashboard");
  };

  return (
    <div className="min-h-screen flex flex-col justify-between px-5 pt-5 pb-8">
      <div>
        {/* Top Bar */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <button onClick={() => router.back()} aria-label="Close">
              <X className="w-6 h-6 text-[#111111]" />
            </button>
            <span className="font-semibold text-[17px]">
              {reeditId ? "Re-edit reel" : "New video"}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase bg-[#FAF8F5] border border-[#DDD6CC] px-2.5 py-1 rounded-full text-[#5C5852]">
            <Sparkles className="w-3 h-3 text-[#F26B3A]" />
            Gemini + FFmpeg
          </span>
        </div>

        {/* Engine Readiness Bar */}
        {engineStatus && (
          <div className="mb-5 flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-mono-label uppercase border ${
                engineStatus.ffmpegAvailable
                  ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
                  : "bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]"
              }`}
            >
              {engineStatus.ffmpegAvailable ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <AlertTriangle className="w-3 h-3" />
              )}
              {engineStatus.ffmpegAvailable ? "FFmpeg ready" : "FFmpeg missing"}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-mono-label uppercase border ${
                engineStatus.geminiConfigured
                  ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
                  : "bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]"
              }`}
            >
              <Sparkles className="w-3 h-3" />
              {engineStatus.geminiConfigured ? "Gemini live" : "Gemini demo fallback"}
            </span>
          </div>
        )}

        {/* Hidden Video File Input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={handleVideoSelected}
        />

        {/* Empty Upload State OR Selected Video Card */}
        {!selectedFile ? (
          <button
            type="button"
            disabled={isCheckingAudio}
            onClick={() => fileInputRef.current?.click()}
            className="w-full rounded-3xl border-2 border-dashed border-[#B5AEA4] bg-[#FAF8F5] hover:bg-[#F5F1EB] transition px-6 py-12 flex flex-col items-center justify-center text-center disabled:opacity-60"
          >
            <div className="w-14 h-14 rounded-2xl bg-[#111111] text-white flex items-center justify-center mb-4">
              {isCheckingAudio ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <Upload className="w-6 h-6" />
              )}
            </div>
            <p className="font-serif-display text-[22px] font-bold text-[#111111]">
              {isCheckingAudio ? "Checking voice/sound..." : "Upload your video"}
            </p>
            <p className="text-[14px] text-[#5C5852] mt-1.5 max-w-[270px]">
              Upload any talking video (up to 3 min). AI will cut out the best reel and add synced captions.
            </p>
            {!isCheckingAudio && (
              <span className="mt-5 px-5 py-2.5 bg-[#111111] text-white rounded-full text-[13px] font-semibold">
                Select video
              </span>
            )}
            <span className="font-mono-label text-[10px] uppercase text-[#6F6A63] mt-4">
              Uses 1 credit ({totalCredits} left today)
            </span>
          </button>
        ) : (
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setIsPlayerOpen(true)}
              aria-label="Preview video"
              className="group relative w-32 h-52 rounded-2xl overflow-hidden bg-black shrink-0 shadow-md text-left"
            >
              {videoPreviewUrl && (
                <video
                  src={videoPreviewUrl}
                  muted
                  playsInline
                  className="w-full h-full object-cover opacity-95 group-hover:scale-[1.03] transition-transform"
                />
              )}
              <div className="absolute inset-0 flex items-center justify-center bg-black/15 group-hover:bg-black/25 transition">
                <div className="w-11 h-11 rounded-full bg-black/60 backdrop-blur-[2px] flex items-center justify-center text-white group-hover:scale-105 transition">
                  <Play className="w-5 h-5 fill-white ml-0.5" />
                </div>
              </div>
              <span className="absolute bottom-2 right-2 bg-black/75 text-white text-[11px] font-mono px-2 py-0.5 rounded">
                {durationLabel}
              </span>
            </button>

            <div className="flex flex-col items-start min-w-0">
              <span className="font-mono-label text-[11px] text-[#5C5852]">SOURCE VIDEO</span>
              <span className="font-bold text-[22px] mt-1">{durationLabel} long</span>
              <span className="text-[13px] text-[#5C5852] mt-0.5 truncate max-w-[180px]">
                {videoName}
              </span>
              <span className="text-[14px] text-[#111111] mt-1.5">
                Uses 1 credit ({totalCredits} left today)
              </span>

              {isCheckingAudio ? (
                <span className="inline-flex items-center gap-1.5 text-[13px] text-[#5C5852] font-medium mt-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Checking voice/sound...
                </span>
              ) : audioVerified ? (
                <span className="inline-flex items-center gap-1 text-[12px] text-[#166534] font-semibold mt-1.5 bg-[#DCFCE7] px-2.5 py-0.5 rounded-full">
                  <Volume2 className="w-3.5 h-3.5" />
                  Voice detected
                </span>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 mt-4">
                <button
                  disabled={isCheckingAudio || isSaving}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 border border-[#111111] rounded-full text-[13px] font-semibold hover:bg-black/5 transition disabled:opacity-50"
                >
                  Change video
                </button>
                <button
                  onClick={() => setIsPlayerOpen(true)}
                  className="px-3.5 py-2 bg-[#FAF8F5] border border-[#DDD6CC] rounded-full text-[13px] font-semibold hover:bg-black/5 transition"
                >
                  Watch
                </button>
                <button
                  onClick={clearSelectedVideo}
                  aria-label="Remove video"
                  className="p-2 text-[#B33A2B] hover:bg-[#F8DFDF] rounded-full transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Rejected Silent Video Alert */}
        {audioError && (
          <div
            role="alert"
            className="mt-5 rounded-2xl bg-[#FEF2F2] border border-[#FCA5A5] p-4 flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-full bg-[#FEE2E2] text-[#B33A2B] flex items-center justify-center shrink-0 mt-0.5">
              <VolumeX className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[14px] text-[#991B1B]">
                No sound detected — upload blocked
              </p>
              {rejectedFileName && (
                <p className="text-[12px] text-[#7F1D1D]/80 truncate mt-0.5">
                  Rejected file: {rejectedFileName}
                </p>
              )}
              <p className="text-[13px] text-[#7F1D1D] mt-1 leading-snug">{audioError}</p>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="mt-2.5 text-[13px] font-semibold text-[#B33A2B] underline"
              >
                Choose a video with voice
              </button>
            </div>
          </div>
        )}

        {/* Daily Credit Exhausted Notice */}
        {totalCredits <= 0 && !audioError && (
          <div className="mt-5 rounded-2xl bg-[#FFFBEB] border border-[#FCD34D] p-4">
            <p className="font-semibold text-[14px] text-[#92400E]">
              Today&apos;s free credit has been used
            </p>
            <p className="text-[13px] text-[#92400E]/90 mt-1">
              You get 1 fresh free credit every day. Your next free credit unlocks in{" "}
              <span className="font-semibold">{resetIn || "a few hours"}</span>.
            </p>
            <Link
              href="/profile"
              className="inline-block mt-2 text-[13px] font-semibold text-[#92400E] underline"
            >
              Manage credits in Profile
            </Link>
          </div>
        )}

        {/* AI Reel Prompt Director Studio */}
        <section className="mt-7 rounded-3xl bg-[#FAF8F5] border border-[#DDD6CC] p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-serif-display text-[20px] font-bold flex items-center gap-1.5 text-[#111111]">
                <Wand2 className="w-4 h-4 text-[#F26B3A]" />
                Direct your AI reel
              </h2>
              <p className="text-[12px] text-[#5C5852] mt-0.5 leading-snug">
                Tell AI which parts to cut out, what style you want, and how captions should look.
              </p>
            </div>
            {userPrompt.trim() && (
              <button
                type="button"
                onClick={() => setUserPrompt("")}
                className="text-[11px] font-semibold text-[#6F6A63] hover:text-[#111111] shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          <textarea
            rows={3}
            maxLength={600}
            value={userPrompt}
            onChange={(e) => setUserPrompt(e.target.value)}
            placeholder="e.g. Cut out the best 15 seconds talking about the Banarasi silk and WhatsApp order. Use bold yellow boxed captions and a warm luxury vibe."
            className="w-full bg-white border border-[#DDD6CC] focus:border-[#111111] rounded-2xl px-3.5 py-2.5 text-[14px] leading-snug outline-none resize-none placeholder:text-[#9A938A]"
          />

          {/* Quick One-Tap Prompt Chips */}
          <div className="flex flex-wrap gap-1.5">
            {PROMPT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-[#EFEAE2] hover:bg-[#E5DDD1] text-[#3B3630] border border-[#DDD6CC] transition"
              >
                + {preset}
              </button>
            ))}
          </div>

          {/* Target Reel Length Selector */}
          <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase text-[#5C5852]">
              <Scissors className="w-3 h-3" />
              Cut length
            </span>
            <div className="flex items-center bg-[#EFEAE2] p-0.5 rounded-full gap-0.5">
              {TARGET_LENGTH_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTargetLength(opt.value)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
                    targetLength === opt.value
                      ? "bg-[#111111] text-white shadow-sm"
                      : "text-[#5C5852] hover:text-[#111111]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Photos & Clips Section */}
        <div className="mt-7">
          <div className="flex items-center justify-between">
            <h2 className="font-serif-display text-[22px] font-bold">Photos and clips</h2>
            <span className="font-mono-label text-[11px] text-[#5C5852]">OPTIONAL</span>
          </div>
          <p className="text-[#5C5852] text-[14px] mt-1">
            Add product photos or extra clips. FFmpeg cuts them smoothly into your reel while your voice plays.
          </p>

          <div className="mt-3.5 flex items-center gap-2.5 overflow-x-auto pb-1">
            {photos.map((item, idx) => (
              <div
                key={item.id}
                className="relative w-20 h-24 rounded-2xl overflow-hidden shrink-0 border border-[#DDD6CC] bg-black"
              >
                <img
                  src={item.previewUrl}
                  alt={`Extra photo ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => removePhoto(item.id)}
                  aria-label={`Remove photo ${idx + 1}`}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
            {clips.map((item, idx) => (
              <div
                key={item.id}
                className="relative w-20 h-24 rounded-2xl overflow-hidden shrink-0 border border-[#DDD6CC] bg-black"
              >
                <video
                  src={item.previewUrl}
                  muted
                  playsInline
                  className="w-full h-full object-cover opacity-90"
                />
                <span className="absolute bottom-1 left-1 inline-flex items-center gap-0.5 bg-black/75 text-white font-mono-label text-[8px] px-1.5 py-0.5 rounded">
                  <Film className="w-2.5 h-2.5" />
                  CLIP
                </span>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => removeClip(item.id)}
                  aria-label={`Remove clip ${idx + 1}`}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
            {(photos.length < MAX_PHOTOS || clips.length < MAX_CLIPS) && (
              <label className="w-24 h-28 border-2 border-dashed border-[#A8A29A] rounded-2xl flex items-center justify-center shrink-0 cursor-pointer hover:bg-black/5 transition">
                <Plus className="w-6 h-6 text-[#111111]" />
                <input
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={handleExtraMedia}
                />
              </label>
            )}
          </div>

          <p className="font-mono-label text-[11px] text-[#5C5852] mt-3">
            {photos.length} OF {MAX_PHOTOS} PHOTOS · {clips.length} OF {MAX_CLIPS} CLIPS
          </p>
        </div>

        {/* Always-visible Captions Toggle */}
        <label className="mt-6 flex items-center justify-between gap-3 rounded-2xl bg-[#FAF8F5] border border-[#DDD6CC] px-4 py-3 cursor-pointer">
          <div className="min-w-0">
            <span className="font-semibold text-[14px] text-[#111111] block">
              Burned-in captions
            </span>
            <span className="text-[12px] text-[#5C5852] block leading-snug">
              Transcribes your voice into synced subtitles aligned to every cut
            </span>
          </div>
          <input
            type="checkbox"
            checked={captionsOn}
            onChange={(e) => setCaptionsOn(e.target.checked)}
            className="accent-[#111111] w-5 h-5 shrink-0"
          />
        </label>

        {/* More Options Accordion */}
        <div className="border-t border-[#DDD6CC] mt-5 pt-5">
          <button
            type="button"
            onClick={() => setShowOptions((o) => !o)}
            className="w-full flex items-center justify-between text-left"
          >
            <div>
              <span className="font-semibold text-[16px] text-[#111111] block">More options</span>
              {!showOptions && (
                <span className="text-[#5C5852] text-[13px]">
                  {LANGUAGE_OPTIONS.find((l) => l.value === language)?.label} ·{" "}
                  {STYLE_OPTIONS.find((s) => s.value === reelStyle)?.label} ·{" "}
                  {musicOn ? "Music on" : "Music off"}
                </span>
              )}
            </div>
            <ChevronDown
              className={`w-5 h-5 text-[#111111] transition-transform ${
                showOptions ? "rotate-180" : ""
              }`}
            />
          </button>

          {showOptions && (
            <div className="mt-5 space-y-6">
              {/* Language Selector */}
              <div>
                <p className="text-[14px] font-medium text-[#5C5852] mb-2.5">Language</p>
                <div className="flex flex-wrap gap-2.5">
                  {LANGUAGE_OPTIONS.map((opt) => {
                    const active = language === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setLanguage(opt.value)}
                        aria-pressed={active}
                        className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-[15px] font-semibold transition border ${
                          active
                            ? "bg-[#111111] border-[#111111] text-white"
                            : "bg-[#FAF8F5] border-[#D8D1C7] text-[#111111] hover:border-[#111111]/40"
                        }`}
                      >
                        {active && <Check className="w-4 h-4 stroke-[2.5]" />}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Style Selector */}
              <div>
                <p className="text-[14px] font-medium text-[#5C5852] mb-2.5">Style</p>
                <div className="flex flex-wrap gap-2.5">
                  {STYLE_OPTIONS.map((opt) => {
                    const active = reelStyle === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setReelStyle(opt.value)}
                        aria-pressed={active}
                        className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-[15px] font-semibold transition border ${
                          active
                            ? "bg-[#111111] border-[#111111] text-white"
                            : "bg-[#FAF8F5] border-[#D8D1C7] text-[#111111] hover:border-[#111111]/40"
                        }`}
                      >
                        {active && <Check className="w-4 h-4 stroke-[2.5]" />}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[13px] text-[#5C5852] mt-2.5 leading-snug">
                  Shop shows products and prices. Founder keeps the focus on you talking.
                </p>
              </div>

              {/* In the reel */}
              <div>
                <p className="text-[14px] font-medium text-[#5C5852] pb-2 border-b border-[#DDD6CC]">
                  In the reel
                </p>
                <div className="flex items-center justify-between gap-4 py-4 border-b border-[#DDD6CC]">
                  <div className="min-w-0">
                    <p className="text-[16px] font-semibold text-[#111111]">Background music</p>
                    <p className="text-[13px] text-[#5C5852] mt-0.5 leading-snug">
                      Turn off if you will add a song on Instagram.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={musicOn}
                    aria-label="Background music"
                    onClick={() => setMusicOn((prev) => !prev)}
                    className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors ${
                      musicOn ? "bg-[#111111]" : "bg-[#D5CEC3]"
                    }`}
                  >
                    <span
                      className={`inline-flex h-6 w-6 transform items-center justify-center rounded-full bg-white shadow-sm transition-transform ${
                        musicOn ? "translate-x-7" : "translate-x-1"
                      }`}
                    >
                      {musicOn && <Check className="w-3.5 h-3.5 text-[#111111] stroke-[2.75]" />}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Submit Button */}
      <button
        disabled={!selectedFile || isSaving || isCheckingAudio || Boolean(audioError) || totalCredits <= 0}
        onClick={handleMakeReel}
        className="w-full py-4 mt-6 rounded-full font-semibold text-[16px] flex items-center justify-center gap-2 transition disabled:bg-[#DBD6CC] disabled:text-[#6B665F] bg-[#111111] text-white"
      >
        {isCheckingAudio ? (
          "Checking audio..."
        ) : audioError ? (
          "Upload a video with voice to continue"
        ) : !selectedFile ? (
          "Upload a video to continue"
        ) : totalCredits <= 0 ? (
          "No credits left today"
        ) : isSaving ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            {renderStage || "Cutting & rendering reel..."}
          </>
        ) : (
          <>
            <Scissors className="w-4 h-4 text-[#F2CF66]" />
            {userPrompt.trim() ? "Cut & generate reel from prompt" : "Make my reel with Gemini + FFmpeg"}
          </>
        )}
      </button>

      {/* In-app Video Preview Modal */}
      {isPlayerOpen && videoPreviewUrl && (
        <ReelPlayerModal
          title={videoName}
          duration={durationLabel}
          videoUrl={videoPreviewUrl}
          initialTab="original"
          showTabs={false}
          onClose={() => setIsPlayerOpen(false)}
        />
      )}
    </div>
  );
}

export default function NewVideoPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#f3eee4]">
          <Loader2 className="w-6 h-6 animate-spin text-[#5C5852]" />
        </div>
      }
    >
      <NewVideoContent />
    </Suspense>
  );
}
