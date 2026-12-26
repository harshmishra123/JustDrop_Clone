"use client";
import React, { useEffect, useRef, useState } from "react";
import {
  X,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Upload,
  Trash2,
  Sparkles,
  Copy,
  Check,
  Music,
  Download,
  Wand2,
} from "lucide-react";
import { formatDuration, parseDurationToSeconds } from "@/lib/videoStore";
import { formatIndianPhone } from "@/lib/profile";
import type { GeminiEditPlan, RenderMeta } from "@/lib/reelTypes";

export type ViewerTab = "reel" | "original";

interface ReelPlayerModalProps {
  title: string;
  duration: string;
  videoUrl?: string | null;
  originalVideoUrl?: string | null;
  isRenderedVideo?: boolean;
  renderMeta?: RenderMeta;
  rawFallbackImg?: string;
  reelFallbackImg?: string;
  initialTab?: ViewerTab;
  showTabs?: boolean;
  businessName?: string;
  logoPreview?: string;
  whatsappNumber?: string;
  editPlan?: GeminiEditPlan;
  onClose: () => void;
  onReedit?: () => void;
  onUpload?: () => void;
  onDelete?: () => void;
}

function renderHighlightedCaption(text: string, highlightWord: string, accentColor: string) {
  if (!highlightWord || !text.toLowerCase().includes(highlightWord.toLowerCase())) {
    return <span>{text}</span>;
  }
  const idx = text.toLowerCase().indexOf(highlightWord.toLowerCase());
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + highlightWord.length);
  const after = text.slice(idx + highlightWord.length);
  return (
    <>
      {before}
      <span style={{ color: accentColor }}>{match}</span>
      {after}
    </>
  );
}

export default function ReelPlayerModal({
  title,
  duration,
  videoUrl,
  originalVideoUrl,
  isRenderedVideo = false,
  renderMeta,
  rawFallbackImg = "/demo-video-raw.jpg",
  reelFallbackImg = "/demo-reel-edited.jpg",
  initialTab = "reel",
  showTabs = true,
  businessName = "",
  logoPreview = "",
  whatsappNumber = "",
  editPlan,
  onClose,
  onReedit,
  onUpload,
  onDelete,
}: ReelPlayerModalProps) {
  const [activeTab, setActiveTab] = useState<ViewerTab>(initialTab);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalTime, setTotalTime] = useState(() => parseDurationToSeconds(duration));
  const [showNotes, setShowNotes] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const isEditedView = activeTab === "reel";
  const activeVideoUrl =
    !isEditedView && originalVideoUrl ? originalVideoUrl : videoUrl;
  const hasRealVideo = Boolean(activeVideoUrl);
  const isBakedFfmpegView = Boolean(isEditedView && isRenderedVideo && videoUrl);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !hasRealVideo) return;
    vid.muted = isMuted;
    if (isPlaying) {
      vid.play().catch(() => {
        vid.muted = true;
        setIsMuted(true);
        vid.play().catch(() => setIsPlaying(false));
      });
    } else {
      vid.pause();
    }
  }, [isPlaying, isMuted, activeTab, hasRealVideo]);

  useEffect(() => {
    setCurrentTime(0);
    setIsPlaying(true);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
    }
  }, [activeTab]);

  useEffect(() => {
    if (hasRealVideo || !isPlaying) return;
    const id = setInterval(() => {
      setCurrentTime((prev) => (prev + 0.1 >= totalTime ? 0 : prev + 0.1));
    }, 100);
    return () => clearInterval(id);
  }, [hasRealVideo, isPlaying, totalTime]);

  const togglePlay = () => setIsPlaying((p) => !p);

  const handleSeek = (nextTime: number) => {
    setCurrentTime(nextTime);
    if (videoRef.current && hasRealVideo) {
      videoRef.current.currentTime = nextTime;
    }
  };

  const handleCopyCaption = async () => {
    if (!editPlan?.suggestedCaption) return;
    try {
      await navigator.clipboard.writeText(editPlan.suggestedCaption);
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 1800);
    } catch {}
  };

  const handleDownload = () => {
    if (!videoUrl) return;
    const safeName =
      (title || "reel").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "reel";
    const a = document.createElement("a");
    a.href = videoUrl;
    a.download = `${safeName}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const progressPct = totalTime > 0 ? Math.min(100, (currentTime / totalTime) * 100) : 0;
  const formattedWa = whatsappNumber ? formatIndianPhone(whatsappNumber) : "";

  // Active timed caption from Gemini's edit plan (for live preview when not baked by FFmpeg)
  const activeCaption =
    isEditedView && !isBakedFfmpegView && editPlan?.captions?.length
      ? editPlan.captions.find((c) => progressPct >= c.startPct && progressPct <= c.endPct) ||
        editPlan.captions[0]
      : null;

  const gradeFilter =
    isEditedView && !isBakedFfmpegView && editPlan?.colorGrade
      ? `saturate(${editPlan.colorGrade.saturate}) contrast(${editPlan.colorGrade.contrast}) brightness(${editPlan.colorGrade.brightness}) sepia(${editPlan.colorGrade.sepia})`
      : isEditedView && !isBakedFfmpegView
        ? "saturate(1.12) contrast(1.06)"
        : "none";

  const accentColor = editPlan?.accentColor || "#F2CF66";

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Viewing ${title}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[390px] bg-[#141210] text-white rounded-[28px] overflow-hidden shadow-2xl border border-white/10 flex flex-col max-h-[92vh]"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5">
          <div className="min-w-0 pr-3">
            <p className="font-semibold text-[15px] leading-tight truncate">{title}</p>
            <p className="font-mono-label text-[10px] uppercase text-white/60 mt-0.5">
              {isEditedView ? "CREATED REEL" : "ORIGINAL VIDEO"} · {duration}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close video player"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        {/* Original / Created Reel Switcher */}
        {showTabs && (
          <div className="px-4 pb-3">
            <div className="grid grid-cols-2 bg-white/10 rounded-full p-1 gap-1">
              <button
                onClick={() => setActiveTab("reel")}
                className={`py-1.5 rounded-full text-[13px] font-semibold transition ${
                  isEditedView ? "bg-white text-[#111111]" : "text-white/75 hover:text-white"
                }`}
              >
                Created reel
              </button>
              <button
                onClick={() => setActiveTab("original")}
                className={`py-1.5 rounded-full text-[13px] font-semibold transition ${
                  !isEditedView ? "bg-white text-[#111111]" : "text-white/75 hover:text-white"
                }`}
              >
                Original video
              </button>
            </div>
          </div>
        )}

        {/* Scrollable inner body when AI notes are expanded */}
        <div className="overflow-y-auto flex-1">
          {/* 9:16 Stage */}
          <div
            onClick={togglePlay}
            className={`relative w-full ${
              isBakedFfmpegView ? "aspect-[9/16] max-h-[62vh]" : "aspect-[9/14] max-h-[56vh]"
            } bg-black overflow-hidden cursor-pointer select-none flex items-center justify-center`}
          >
            {hasRealVideo ? (
              <video
                ref={videoRef}
                key={activeVideoUrl}
                src={activeVideoUrl!}
                playsInline
                loop
                muted={isMuted}
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration;
                  if (Number.isFinite(dur) && dur > 0) setTotalTime(dur);
                }}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                className={`w-full h-full ${
                  isBakedFfmpegView ? "object-contain bg-black" : "object-cover"
                } transition-all duration-300`}
                style={{
                  filter: gradeFilter,
                  transform:
                    isEditedView && !isBakedFfmpegView && isPlaying
                      ? `scale(${1 + progressPct * 0.0005})`
                      : "scale(1)",
                }}
              />
            ) : (
              <img
                src={isEditedView ? reelFallbackImg : rawFallbackImg}
                alt={isEditedView ? "Created reel preview" : "Original video preview"}
                draggable={false}
                className="w-full h-full object-cover object-[50%_20%] transition-transform ease-linear"
                style={{
                  filter: gradeFilter,
                  transform: isPlaying ? `scale(${1 + progressPct * 0.0007})` : "scale(1)",
                  transitionDuration: "300ms",
                }}
              />
            )}

            {/* Studio Reel Overlays when viewing unrendered preview only */}
            {isEditedView && !isBakedFfmpegView && (
              <>
                {/* Subtle studio color tint rim */}
                {editPlan && hasRealVideo && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `linear-gradient(180deg, ${editPlan.backdropColor}55 0%, transparent 28%, transparent 62%, ${editPlan.backdropColor}DD 100%)`,
                    }}
                  />
                )}

                {/* Brand watermark top-left */}
                {businessName && (
                  <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2 bg-black/55 backdrop-blur-sm rounded-full pl-1 pr-2.5 py-1 border border-white/15">
                    {logoPreview ? (
                      <img
                        src={logoPreview}
                        alt={businessName}
                        className="w-5 h-5 rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-5 h-5 rounded-full bg-white text-[#111111] font-serif-display font-bold text-[11px] flex items-center justify-center">
                        {businessName[0]?.toUpperCase() || "J"}
                      </div>
                    )}
                    <span className="text-[11px] font-semibold text-white truncate max-w-[130px]">
                      {businessName}
                    </span>
                  </div>
                )}

                {/* Gemini Headline Banner on real uploaded video */}
                {hasRealVideo && editPlan?.headline && (
                  <div className="pointer-events-none absolute top-14 inset-x-4 text-center">
                    <span
                      className="font-black text-[26px] leading-none tracking-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)] uppercase"
                      style={{ color: accentColor }}
                    >
                      {editPlan.headline}
                    </span>
                  </div>
                )}

                {/* Live Synced Caption + WhatsApp CTA for real uploaded video */}
                {hasRealVideo && (activeCaption || formattedWa) && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent pt-14 pb-5 px-4 text-center">
                    {activeCaption && (
                      <p className="text-white font-bold text-[16px] leading-snug drop-shadow">
                        {renderHighlightedCaption(
                          activeCaption.text,
                          activeCaption.highlightWord,
                          accentColor
                        )}
                      </p>
                    )}
                    {formattedWa && (
                      <span
                        className="inline-block mt-2 text-[#111111] font-mono-label text-[10px] font-bold px-2.5 py-1 rounded-full"
                        style={{ backgroundColor: accentColor }}
                      >
                        WHATSAPP {formattedWa}
                      </span>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Gemini AI / FFmpeg / Demo Badge */}
            <span className="pointer-events-none absolute top-3 right-3 inline-flex items-center gap-1 bg-black/60 backdrop-blur-sm text-white/95 font-mono-label text-[9px] uppercase px-2 py-0.5 rounded-full border border-white/15">
              {isBakedFfmpegView ? (
                <>
                  <Sparkles className="w-2.5 h-2.5" style={{ color: accentColor }} />
                  {editPlan?.editMode === "gemini" ? "GEMINI + FFMPEG" : "FFMPEG MP4"}
                </>
              ) : isEditedView && editPlan ? (
                <>
                  <Sparkles className="w-2.5 h-2.5" style={{ color: accentColor }} />
                  {editPlan.editMode === "gemini" ? "GEMINI AI" : "AI PREVIEW"}
                </>
              ) : (
                "ORIGINAL"
              )}
            </span>

            {/* Center Play Indicator when paused */}
            {!isPlaying && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
                <div className="w-14 h-14 rounded-full bg-black/65 backdrop-blur-sm border border-white/25 flex items-center justify-center">
                  <Play className="w-6 h-6 text-white fill-white ml-0.5" />
                </div>
              </div>
            )}
          </div>

          {/* Expandable Gemini AI Edit Notes */}
          {showNotes && editPlan && (
            <div className="px-4 py-3.5 bg-[#1D1917] border-t border-white/10 space-y-3 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <Sparkles className="w-3.5 h-3.5" style={{ color: accentColor }} />
                  {editPlan.editMode === "gemini"
                    ? `Gemini enhancements (${editPlan.model})`
                    : "Gemini edit plan (demo mode)"}
                </span>
              </div>

              {editPlan.statusNote && (
                <p className="text-[11px] text-white/65 leading-snug bg-white/5 rounded-xl px-3 py-2">
                  {editPlan.statusNote}
                </p>
              )}

              {renderMeta && (
                <div className="flex flex-wrap gap-1.5 font-mono-label text-[9px] uppercase">
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/85">
                    {renderMeta.resolution} MP4
                  </span>
                  {renderMeta.originalDurationSec &&
                    renderMeta.originalDurationSec - renderMeta.durationSec > 0.6 && (
                      <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/85">
                        Cut {renderMeta.originalDurationSec.toFixed(1)}s →{" "}
                        {renderMeta.durationSec.toFixed(1)}s
                      </span>
                    )}
                  {renderMeta.segmentsKept && renderMeta.segmentsKept > 1 && (
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/85">
                      {renderMeta.segmentsKept} segments
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/85">
                    {renderMeta.brollCount} B-roll insert{renderMeta.brollCount === 1 ? "" : "s"}
                  </span>
                  {renderMeta.captionSource && renderMeta.captionSource !== "off" && (
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/85">
                      {renderMeta.captionCount || 0} caption{renderMeta.captionCount === 1 ? "" : "s"} ·{" "}
                      {renderMeta.captionSource === "gemini-audio" ? "voice-synced" : "AI"}
                    </span>
                  )}
                  {renderMeta.usedMusicTrack && (
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/85">
                      Music mixed
                    </span>
                  )}
                </div>
              )}

              {(renderMeta?.userPrompt || editPlan.userPrompt) && (
                <div className="bg-black/30 rounded-xl px-3 py-2 border border-white/10">
                  <span className="font-mono-label text-[9px] uppercase text-white/50 block mb-0.5">
                    Prompt used
                  </span>
                  <p className="text-[11px] text-white/90 leading-snug">
                    &ldquo;{renderMeta?.userPrompt || editPlan.userPrompt}&rdquo;
                  </p>
                </div>
              )}

              {(renderMeta?.cutSummary || editPlan.cutSummary) && (
                <p className="text-[11px] text-white/80 leading-snug">
                  <span className="font-semibold text-white">Cuts:</span>{" "}
                  {renderMeta?.cutSummary || editPlan.cutSummary}
                </p>
              )}

              <div className="flex items-center gap-2 text-white/85">
                <Music className="w-3.5 h-3.5 shrink-0 text-[#F26B3A]" />
                <span>{editPlan.musicMood}</span>
              </div>

              <ul className="space-y-1 text-white/75 list-disc pl-4">
                {editPlan.enhancementNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>

              <div className="bg-black/35 rounded-xl p-2.5 border border-white/10">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-mono-label text-[9px] uppercase text-white/55">
                    Suggested caption
                  </span>
                  <button
                    onClick={handleCopyCaption}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-white/85 hover:text-white"
                  >
                    {copiedCaption ? (
                      <>
                        <Check className="w-3 h-3 text-green-400" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Copy
                      </>
                    )}
                  </button>
                </div>
                <p className="text-white/85 leading-snug">{editPlan.suggestedCaption}</p>
              </div>
            </div>
          )}
        </div>

        {/* Playback Controls */}
        <div className="px-4 pt-3 pb-4 bg-[#141210] space-y-3 border-t border-white/5">
          {/* Scrubber */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={togglePlay}
              aria-label={isPlaying ? "Pause video" : "Play video"}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 text-white fill-white" />
              ) : (
                <Play className="w-4 h-4 text-white fill-white ml-0.5" />
              )}
            </button>

            <input
              type="range"
              aria-label="Seek video"
              min={0}
              max={totalTime}
              step={0.1}
              value={Math.min(currentTime, totalTime)}
              onChange={(e) => handleSeek(parseFloat(e.target.value))}
              className="flex-1 accent-[#F26B3A] h-1.5 cursor-pointer"
            />

            <span className="font-mono text-[11px] text-white/75 tabular-nums shrink-0">
              {formatDuration(currentTime)} / {formatDuration(totalTime)}
            </span>

            {hasRealVideo && (
              <button
                onClick={() => setIsMuted((m) => !m)}
                aria-label={isMuted ? "Unmute video" : "Mute video"}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition"
              >
                {isMuted ? (
                  <VolumeX className="w-4 h-4 text-white" />
                ) : (
                  <Volume2 className="w-4 h-4 text-white" />
                )}
              </button>
            )}
          </div>

          {/* Optional Quick Actions (Dashboard mode) */}
          {(onUpload || onDelete || editPlan) && (
            <div className="flex items-center gap-2 pt-1">
              {editPlan && (
                <button
                  onClick={() => setShowNotes((s) => !s)}
                  className={`px-3.5 py-2.5 rounded-full font-semibold text-[12px] flex items-center justify-center gap-1.5 transition shrink-0 ${
                    showNotes
                      ? "bg-[#F26B3A] text-white"
                      : "bg-white/10 text-white hover:bg-white/20"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  AI notes
                </button>
              )}
              {isBakedFfmpegView && onReedit && (
                <button
                  onClick={onReedit}
                  aria-label="Re-edit reel with prompt"
                  title="Re-edit with a new prompt"
                  className="px-3 py-2.5 rounded-full bg-white/10 text-white font-semibold text-[12px] flex items-center justify-center gap-1.5 hover:bg-white/20 transition shrink-0"
                >
                  <Wand2 className="w-3.5 h-3.5 text-[#F2CF66]" />
                  Edit
                </button>
              )}
              {isBakedFfmpegView && (
                <button
                  onClick={handleDownload}
                  aria-label="Download rendered MP4"
                  title="Download rendered MP4"
                  className="px-3.5 py-2.5 rounded-full bg-white/10 text-white font-semibold text-[12px] flex items-center justify-center gap-1.5 hover:bg-white/20 transition shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  MP4
                </button>
              )}
              {onUpload && (
                <button
                  onClick={onUpload}
                  className="flex-1 py-2.5 rounded-full bg-white text-[#111111] font-semibold text-[13px] flex items-center justify-center gap-1.5 hover:bg-white/90 transition"
                >
                  <Upload className="w-4 h-4" />
                  Upload
                </button>
              )}
              {onDelete && (
                <button
                  onClick={onDelete}
                  aria-label="Delete reel"
                  className="px-3.5 py-2.5 rounded-full bg-[#B33A2B]/20 text-[#FCA5A5] font-semibold text-[13px] flex items-center justify-center gap-1 hover:bg-[#B33A2B]/30 transition shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
