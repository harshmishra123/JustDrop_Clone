"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Coins,
  Clock,
  Trash2,
  Upload,
  CheckCircle2,
  Play,
  Sparkles,
  LifeBuoy,
  ChevronRight,
} from "lucide-react";
import ReelPlayerModal from "@/components/ReelPlayerModal";
import ReelPublishModal from "@/components/ReelPublishModal";
import { deleteVideoFile, getVideoBlob } from "@/lib/videoStore";
import { DEFAULT_PROFILE, getNextResetLabel, loadProfile } from "@/lib/profile";
import type { DemoReel } from "@/lib/reelTypes";
import { getPlatformName, type SocialPlatformId } from "@/lib/socials";
import type { PublishJobDTO } from "@/lib/socialApi";

export default function DashboardPage() {
  const router = useRouter();
  const [businessName, setBusinessName] = useState(DEFAULT_PROFILE.businessName);
  const [logoPreview, setLogoPreview] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState(DEFAULT_PROFILE.whatsappNumber);
  const [credits, setCredits] = useState(DEFAULT_PROFILE.credits);
  const [paidCredits, setPaidCredits] = useState(DEFAULT_PROFILE.paidCredits);
  const [resetIn, setResetIn] = useState("");
  const [reels, setReels] = useState<DemoReel[]>([]);
  const [todayLabel, setTodayLabel] = useState("WED 23 DEC");

  // Video / Reel viewer modal
  const [reelToView, setReelToView] = useState<DemoReel | null>(null);
  const [viewedVideoUrl, setViewedVideoUrl] = useState<string | null>(null);
  const [viewedOriginalUrl, setViewedOriginalUrl] = useState<string | null>(null);

  // Delete confirmation modal
  const [reelToDelete, setReelToDelete] = useState<DemoReel | null>(null);

  // Real OAuth-backed Publish Checklist modal
  const [reelToUpload, setReelToUpload] = useState<DemoReel | null>(null);

  const [toast, setToast] = useState("");

  useEffect(() => {
    const profile = loadProfile();
    setBusinessName(profile.businessName);
    setLogoPreview(profile.logoPreview);
    setWhatsappNumber(profile.whatsappNumber);
    setCredits(profile.credits);
    setPaidCredits(profile.paidCredits);
    setResetIn(getNextResetLabel());
    try {
      const savedReels = JSON.parse(localStorage.getItem("justdrop_reels") || "[]");
      if (Array.isArray(savedReels)) setReels(savedReels);
    } catch {}
    const now = new Date();
    setTodayLabel(
      now
        .toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
        .toUpperCase()
    );
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2400);
  };

  const updateReels = (updater: (prev: DemoReel[]) => DemoReel[]) => {
    setReels((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem("justdrop_reels", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const openReelViewer = async (reel: DemoReel) => {
    if (viewedVideoUrl) {
      URL.revokeObjectURL(viewedVideoUrl);
      setViewedVideoUrl(null);
    }
    if (viewedOriginalUrl) {
      URL.revokeObjectURL(viewedOriginalUrl);
      setViewedOriginalUrl(null);
    }
    setReelToView(reel);
    const [blob, origBlob] = await Promise.all([
      getVideoBlob(reel.id),
      getVideoBlob(`${reel.id}:original`),
    ]);
    if (blob) {
      setViewedVideoUrl(URL.createObjectURL(blob));
    }
    if (origBlob) {
      setViewedOriginalUrl(URL.createObjectURL(origBlob));
    }
  };

  const closeReelViewer = () => {
    setReelToView(null);
    if (viewedVideoUrl) {
      URL.revokeObjectURL(viewedVideoUrl);
      setViewedVideoUrl(null);
    }
    if (viewedOriginalUrl) {
      URL.revokeObjectURL(viewedOriginalUrl);
      setViewedOriginalUrl(null);
    }
  };

  const handleConfirmDelete = () => {
    if (!reelToDelete) return;
    const targetId = reelToDelete.id;
    updateReels((prev) => prev.filter((r) => r.id !== targetId));
    deleteVideoFile(targetId);
    deleteVideoFile(`${targetId}:original`);
    if (reelToView?.id === targetId) {
      closeReelViewer();
    }
    setReelToDelete(null);
    showToast("Reel deleted");
  };

  const handlePublished = (reelId: string, jobs: PublishJobDTO[]) => {
    const publishedPlatforms = jobs
      .filter((j) => j.status === "published")
      .map((j) => j.platform as SocialPlatformId);
    if (publishedPlatforms.length === 0) return;

    updateReels((prev) =>
      prev.map((r) => {
        if (r.id !== reelId) return r;
        const merged = Array.from(new Set([...(r.publishedTo || []), ...publishedPlatforms]));
        return { ...r, status: "PUBLISHED", publishedTo: merged };
      })
    );
  };

  return (
    <div className="min-h-screen px-5 pt-6 pb-10 relative">
      {/* Header */}
      <header className="flex items-start justify-between gap-3 mb-7">
        <div className="min-w-0">
          <h1 className="font-serif-display text-[26px] font-bold leading-tight truncate">
            {businessName}
          </h1>
          <p className="font-mono-label text-[11px] text-[#5C5852] mt-1.5 uppercase">
            {todayLabel} ·{" "}
            {credits + paidCredits > 0
              ? `${credits} FREE ${credits === 1 ? "CREDIT" : "CREDITS"} TODAY${
                  paidCredits > 0 ? ` + ${paidCredits}` : ""
                }`
              : `0 LEFT · RESETS IN ${resetIn || "TOMORROW"}`}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/profile"
            className="flex items-center gap-1.5 bg-[#FAF8F5] border border-[#DDD6CC] px-3.5 py-2 rounded-full text-[13px] font-semibold hover:bg-black/5 transition"
          >
            <Coins className="w-4 h-4" />
            Add credits
          </Link>
          <Link
            href="/profile"
            aria-label="Open profile"
            className="w-10 h-10 rounded-xl bg-[#111111] text-white font-serif-display font-bold text-lg flex items-center justify-center overflow-hidden hover:opacity-90 active:scale-95 transition"
          >
            {logoPreview ? (
              <img
                src={logoPreview}
                alt={businessName}
                className="w-full h-full object-cover"
              />
            ) : (
              businessName[0]?.toUpperCase() || "Z"
            )}
          </Link>
        </div>
      </header>

      {/* Hero Card with Warm Orange-Black Radial Glow */}
      <Link href="/new-video" className="block">
        <div
          className="rounded-[28px] p-6 min-h-[250px] flex flex-col justify-between text-white relative overflow-hidden transition-transform active:scale-[0.99]"
          style={{
            background:
              "radial-gradient(circle at 72% 95%, #F26B3A 0%, #7C2312 36%, #140D0B 72%)",
          }}
        >
          <div className="w-11 h-11 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 flex items-center justify-center">
            <Plus className="w-5 h-5 text-white" />
          </div>

          <div className="mt-10">
            <h2 className="font-serif-display text-[32px] font-bold leading-tight">
              Create your first reel
            </h2>
            <p className="text-white/80 text-[15px] mt-2">
              Talk about one product. We do the rest.
            </p>
            <span className="inline-block underline font-semibold text-[15px] mt-5">
              Make my reel
            </span>
          </div>
        </div>
      </Link>

      {/* My Reels Section */}
      <section className="mt-9">
        <div className="flex items-center justify-between">
          <h3 className="font-serif-display text-[22px] font-bold">My reels</h3>
          <Link
            href="/settings/connections"
            className="text-[12px] font-semibold text-[#B33A2B] hover:underline"
          >
            Connected accounts
          </Link>
        </div>

        {reels.length === 0 ? (
          <p className="text-[#5C5852] text-[14px] mt-1.5">Your reels will appear here.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {reels.map((reel) => {
              const publishedNames = (reel.publishedTo || []).map(getPlatformName);
              return (
                <div
                  key={reel.id}
                  className="relative flex items-start gap-3.5 bg-[#FAF8F5] border border-[#DDD6CC] rounded-2xl p-3"
                >
                  <button
                    type="button"
                    onClick={() => openReelViewer(reel)}
                    aria-label={`Play ${reel.title}`}
                    className="group relative w-14 h-20 rounded-xl overflow-hidden bg-black shrink-0"
                  >
                    {reel.thumb ? (
                      <img
                        src={reel.thumb}
                        alt={reel.title}
                        className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#1C1917]" />
                    )}
                    <div className="absolute inset-0 bg-black/25 group-hover:bg-black/35 flex items-center justify-center transition">
                      <div className="w-7 h-7 rounded-full bg-black/60 flex items-center justify-center">
                        <Play className="w-3.5 h-3.5 text-white fill-white ml-0.5" />
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openReelViewer(reel)}
                    className="flex-1 min-w-0 pr-16 text-left"
                  >
                    <p className="font-semibold text-[15px] leading-snug truncate hover:underline">
                      {reel.title}
                    </p>
                    <p className="text-[#5C5852] text-[13px] mt-0.5">
                      {reel.duration} · {reel.createdAt}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {publishedNames.length > 0 ? (
                        <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase bg-[#DCFCE7] text-[#166534] px-2 py-0.5 rounded-full">
                          <CheckCircle2 className="w-3 h-3" />
                          POSTED · {publishedNames.join(", ")}
                        </span>
                      ) : reel.hasRenderedVideo ? (
                        <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase bg-[#ECFDF5] text-[#065F46] px-2 py-0.5 rounded-full">
                          <Sparkles className="w-3 h-3 text-[#059669]" />
                          {reel.editPlan?.editMode === "gemini" ? "GEMINI + FFMPEG" : "FFMPEG MP4"}
                        </span>
                      ) : reel.editPlan ? (
                        <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase bg-[#FEF3C7] text-[#92400E] px-2 py-0.5 rounded-full">
                          <Sparkles className="w-3 h-3 text-[#D97706]" />
                          {reel.editPlan.editMode === "gemini" ? "GEMINI READY" : "AI READY"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase bg-[#F9EBC4] text-[#6B4A00] px-2 py-0.5 rounded-full">
                          <Clock className="w-3 h-3" />
                          {reel.status}
                        </span>
                      )}
                      <span className="font-mono-label text-[10px] uppercase text-[#6F6A63]">
                        · Tap to watch
                      </span>
                    </div>
                  </button>

                  {/* Top-right Upload & Delete Icons */}
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                    <button
                      onClick={() => setReelToUpload(reel)}
                      aria-label={`Upload ${reel.title}`}
                      title="Publish to verified social accounts"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#111111] hover:bg-black/5 active:scale-95 transition"
                    >
                      <Upload className="w-[17px] h-[17px]" />
                    </button>
                    <button
                      onClick={() => setReelToDelete(reel)}
                      aria-label={`Delete ${reel.title}`}
                      title="Delete reel"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#B33A2B] hover:bg-[#F8DFDF] active:scale-95 transition"
                    >
                      <Trash2 className="w-[17px] h-[17px]" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Support Link */}
      <section className="mt-9">
        <Link
          href="/support"
          className="flex items-center justify-between gap-3 bg-[#FAF8F5] border border-[#DDD6CC] rounded-2xl px-4 py-3.5 hover:bg-black/[0.02] active:scale-[0.99] transition"
        >
          <span className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-full bg-[#F4EFEA] border border-[#DFD8CE] flex items-center justify-center shrink-0">
              <LifeBuoy className="w-[18px] h-[18px] text-[#111111]" />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold text-[15px] text-[#111111] leading-snug">
                Support
              </span>
              <span className="block text-[12.5px] text-[#5C5852] truncate">
                Common questions &amp; report a problem
              </span>
            </span>
          </span>
          <ChevronRight className="w-5 h-5 text-[#6F6A63] shrink-0" />
        </Link>
      </section>

      {/* Delete Confirmation Pop-up */}
      {reelToDelete && (
        <div className="fixed inset-0 bg-black/45 flex items-end sm:items-center justify-center z-50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-reel-title"
            className="w-full max-w-[390px] bg-[#FAF8F5] rounded-3xl p-6 shadow-2xl"
          >
            <h2
              id="delete-reel-title"
              className="font-serif-display text-[24px] font-bold text-[#111111]"
            >
              Delete this reel?
            </h2>
            <p className="text-[#5C5852] text-[14px] mt-2 leading-relaxed">
              Do you really want to delete{" "}
              <span className="font-semibold text-[#111111]">“{reelToDelete.title}”</span>? This
              action cannot be undone.
            </p>
            <div className="flex flex-col gap-2.5 mt-6">
              <button
                onClick={handleConfirmDelete}
                className="w-full py-3.5 rounded-full font-semibold text-white bg-[#B33A2B] hover:bg-[#993022] transition"
              >
                Delete reel
              </button>
              <button
                onClick={() => setReelToDelete(null)}
                className="w-full py-2.5 text-[#111111] font-medium text-[15px]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real OAuth-Verified Publishing Checklist Modal */}
      {reelToUpload && (
        <ReelPublishModal
          reel={reelToUpload}
          onClose={() => setReelToUpload(null)}
          onPublished={handlePublished}
        />
      )}

      {/* In-app Video & Created Reel Viewer */}
      {reelToView && (
        <ReelPlayerModal
          title={reelToView.title}
          duration={reelToView.duration}
          videoUrl={viewedVideoUrl}
          originalVideoUrl={viewedOriginalUrl}
          isRenderedVideo={reelToView.hasRenderedVideo}
          renderMeta={reelToView.renderMeta}
          rawFallbackImg="/demo-video-raw.jpg"
          reelFallbackImg="/demo-reel-edited.jpg"
          initialTab="reel"
          showTabs
          businessName={businessName}
          logoPreview={logoPreview}
          whatsappNumber={whatsappNumber}
          editPlan={reelToView.editPlan}
          onClose={closeReelViewer}
          onReedit={
            reelToView.hasRenderedVideo
              ? () => {
                  const targetId = reelToView.id;
                  closeReelViewer();
                  router.push(`/new-video?reedit=${encodeURIComponent(targetId)}`);
                }
              : undefined
          }
          onUpload={() => {
            const target = reelToView;
            closeReelViewer();
            setReelToUpload(target);
          }}
          onDelete={() => {
            const target = reelToView;
            closeReelViewer();
            setReelToDelete(target);
          }}
        />
      )}

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-[#111111] text-white text-[13px] font-medium px-4 py-2.5 rounded-full shadow-lg z-50 whitespace-nowrap">
          {toast}
        </div>
      )}
    </div>
  );
}
