"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  X,
  Check,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
} from "lucide-react";
import {
  SocialApiError,
  type PlatformPublishOptions,
  type PlatformTargetOption,
  type PublishJobDTO,
  type SocialConnectionDTO,
  fetchConnectionTargets,
  fetchPublishStatus,
  fetchSocialConnections,
  getPlatformMeta,
  presignReelMedia,
  publishReelToAccounts,
  uploadBlobToPresignedUrl,
} from "@/lib/socialApi";
import { getVideoBlob } from "@/lib/videoStore";
import type { DemoReel } from "@/lib/reelTypes";

interface ReelPublishModalProps {
  reel: DemoReel;
  onClose: () => void;
  onPublished?: (reelId: string, jobs: PublishJobDTO[]) => void;
}

const TERMINAL_STATUSES = new Set(["published", "failed", "needs_reconnect"]);

function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function StatusBadge({ status }: { status: PublishJobDTO["status"] }) {
  if (status === "published") {
    return (
      <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase bg-[#DCFCE7] text-[#166534] px-2 py-0.5 rounded-full">
        <CheckCircle2 className="w-3 h-3" />
        Published
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase bg-[#FEE2E2] text-[#991B1B] px-2 py-0.5 rounded-full">
        <XCircle className="w-3 h-3" />
        Failed
      </span>
    );
  }
  if (status === "needs_reconnect") {
    return (
      <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase bg-[#FEF3C7] text-[#92400E] px-2 py-0.5 rounded-full">
        <AlertTriangle className="w-3 h-3" />
        Reconnect
      </span>
    );
  }
  if (status === "uploading" || status === "processing") {
    return (
      <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase bg-[#DBEAFE] text-[#1E40AF] px-2 py-0.5 rounded-full">
        <Loader2 className="w-3 h-3 animate-spin" />
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase bg-[#EFEAE2] text-[#5C5852] px-2 py-0.5 rounded-full">
      <Clock className="w-3 h-3" />
      Queued
    </span>
  );
}

export default function ReelPublishModal({
  reel,
  onClose,
  onPublished,
}: ReelPublishModalProps) {
  const [connections, setConnections] = useState<SocialConnectionDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadErrorCode, setLoadErrorCode] = useState<string | null>(null);

  // Starts empty so user must EXPLICITLY confirm every target handle before uploading
  const [confirmedIds, setConfirmedIds] = useState<string[]>([]);
  const [caption, setCaption] = useState(
    reel.editPlan?.suggestedCaption || `${reel.title} — made with JustDrop.`
  );
  const [title, setTitle] = useState(reel.title || "Untitled reel");

  // Selectable sub-targets (Pinterest boards, Discord channels) keyed by connectionId
  const [targetOptions, setTargetOptions] = useState<Record<string, PlatformTargetOption[]>>({});
  const [targetLoading, setTargetLoading] = useState<Record<string, boolean>>({});
  const [selectedTargets, setSelectedTargets] = useState<Record<string, string>>({});

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStage, setSubmitStage] = useState<"idle" | "uploading" | "publishing">("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<PublishJobDTO[]>([]);
  const idempotencyKeyRef = useRef<string>(createIdempotencyKey());
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const loadConnections = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setLoadErrorCode(null);
    try {
      const rows = await fetchSocialConnections();
      setConnections(rows.filter((c) => c.status !== "revoked"));
    } catch (err: unknown) {
      if (err instanceof SocialApiError) {
        setLoadError(err.message);
        setLoadErrorCode(err.code || null);
      } else {
        setLoadError(err instanceof Error ? err.message : "Failed to load connected accounts.");
      }
      setConnections([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConnections();
    return () => stopPolling();
  }, [loadConnections, stopPolling]);

  const startPolling = useCallback(
    (reelId: string) => {
      stopPolling();
      pollTimerRef.current = setInterval(async () => {
        try {
          const latestJobs = await fetchPublishStatus(reelId);
          setJobs(latestJobs);
          const hasPublished = latestJobs.some((j) => j.status === "published");
          if (hasPublished) {
            onPublished?.(reelId, latestJobs);
          }
          if (
            latestJobs.length > 0 &&
            latestJobs.every((j) => TERMINAL_STATUSES.has(j.status))
          ) {
            stopPolling();
          }
        } catch {}
      }, 2000);
    },
    [stopPolling, onPublished]
  );

  const loadTargetsForConnection = useCallback(
    async (conn: SocialConnectionDTO) => {
      const meta = getPlatformMeta(conn.platform);
      if (!meta.targetKind || targetOptions[conn.id] || targetLoading[conn.id]) return;

      setTargetLoading((prev) => ({ ...prev, [conn.id]: true }));
      try {
        const res = await fetchConnectionTargets(conn.id);
        setTargetOptions((prev) => ({ ...prev, [conn.id]: res.targets }));
        if (res.targets.length > 0) {
          setSelectedTargets((prev) =>
            prev[conn.id] ? prev : { ...prev, [conn.id]: res.targets[0].id }
          );
        }
      } catch {
        setTargetOptions((prev) => ({ ...prev, [conn.id]: [] }));
      } finally {
        setTargetLoading((prev) => ({ ...prev, [conn.id]: false }));
      }
    },
    [targetOptions, targetLoading]
  );

  const toggleConfirmed = (conn: SocialConnectionDTO) => {
    setConfirmedIds((prev) => {
      const exists = prev.includes(conn.id);
      if (!exists) {
        loadTargetsForConnection(conn);
        return [...prev, conn.id];
      }
      return prev.filter((item) => item !== conn.id);
    });
  };

  const handlePublish = async () => {
    if (confirmedIds.length === 0 || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      let videoUrl =
        reel.videoUrl && /^https?:\/\//i.test(reel.videoUrl) ? reel.videoUrl : undefined;

      // Upload local IndexedDB reel directly to Zernio's free media storage if needed
      if (!videoUrl) {
        setSubmitStage("uploading");
        const blob = await getVideoBlob(reel.id);
        if (!blob) {
          throw new Error(
            "Video file not found on this device. Re-upload this reel before publishing."
          );
        }
        const contentType = blob.type && blob.type.startsWith("video/") ? blob.type : "video/mp4";
        const ext = contentType.includes("webm")
          ? "webm"
          : contentType.includes("quicktime") || contentType.includes("mov")
            ? "mov"
            : "mp4";
        const safeName =
          (reel.title || "reel").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
          "reel";
        const presigned = await presignReelMedia({
          filename: `${safeName}.${ext}`,
          contentType,
          size: blob.size,
        });
        await uploadBlobToPresignedUrl(presigned.uploadUrl, blob, contentType);
        videoUrl = presigned.publicUrl;
      }

      setSubmitStage("publishing");
      const platformOptions: Record<string, PlatformPublishOptions> = {};
      for (const connId of confirmedIds) {
        const conn = connections.find((c) => c.id === connId);
        if (!conn) continue;
        const selectedTarget = selectedTargets[connId];
        if (conn.platform === "pinterest" && selectedTarget) {
          platformOptions[connId] = { boardId: selectedTarget, title: title.trim() };
        } else if (conn.platform === "discord" && selectedTarget) {
          platformOptions[connId] = { channelId: selectedTarget };
        } else if (conn.platform === "youtube" && title.trim()) {
          platformOptions[connId] = { title: title.trim() };
        }
      }

      const res = await publishReelToAccounts({
        reelId: reel.id,
        connectionIds: confirmedIds,
        caption: caption.trim(),
        idempotencyKey: idempotencyKeyRef.current,
        videoUrl,
        title: title.trim() || reel.title,
        duration: reel.duration,
        platformOptions,
      });
      setJobs(res.jobs);
      const stillPending = res.jobs.some((j) => !TERMINAL_STATUSES.has(j.status));
      if (stillPending) {
        startPolling(reel.id);
      } else if (res.jobs.some((j) => j.status === "published")) {
        onPublished?.(reel.id, res.jobs);
      }
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Failed to start publishing jobs.");
    } finally {
      setIsSubmitting(false);
      setSubmitStage("idle");
    }
  };

  const selectedNeedsTitle = confirmedIds.some((id) => {
    const conn = connections.find((c) => c.id === id);
    return conn?.platform === "youtube" || conn?.platform === "pinterest";
  });

  const activeVerified = connections.filter((c) => c.status === "connected");
  const expiredAccounts = connections.filter((c) => c.status === "expired");
  const isShowingProgress = jobs.length > 0;

  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-reel-heading"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] max-h-[90vh] overflow-y-auto bg-[#f3eee4] rounded-[28px] p-5 shadow-2xl border border-[#DDD6CC]"
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2
              id="publish-reel-heading"
              className="font-serif-display text-[26px] leading-tight font-bold text-[#111111]"
            >
              {isShowingProgress ? "Publishing status" : "Publish reel"}
            </h2>
            <p className="text-[12px] text-[#6F6A63] mt-0.5">
              {isShowingProgress
                ? "Live updates from connected provider APIs"
                : "Confirm each verified handle that should receive this reel"}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close publish dialog"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5 shrink-0"
          >
            <X className="w-5 h-5 text-[#111111]" />
          </button>
        </div>

        {/* Mini Reel Summary */}
        <div className="flex items-center gap-3 bg-[#FAF8F5] border border-[#E2DBD1] rounded-2xl p-2.5 mb-4">
          {reel.thumb ? (
            <img
              src={reel.thumb}
              alt={reel.title}
              className="w-11 h-14 rounded-lg object-cover object-top shrink-0"
            />
          ) : (
            <div className="w-11 h-14 rounded-lg bg-[#1C1917] shrink-0" />
          )}
          <div className="min-w-0">
            <p className="font-semibold text-[14px] text-[#111111] truncate">{reel.title}</p>
            <p className="text-[12px] text-[#5C5852]">{reel.duration} · Verified publishing</p>
          </div>
        </div>

        {/* Live Job Progress View */}
        {isShowingProgress ? (
          <div className="space-y-3">
            {jobs.map((job) => {
              const meta = getPlatformMeta(job.platform);
              const matchedConn = connections.find((c) => c.id === job.connectionId);
              const handleLabel = job.handle || matchedConn?.handle || meta.name;

              return (
                <div
                  key={job.id}
                  className="rounded-2xl bg-[#FAF8F5] border border-[#DDD6CC] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl font-bold text-[11px] flex items-center justify-center shrink-0 ${meta.badgeBg} ${meta.badgeText}`}
                      >
                        {meta.shortCode}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-[14px] text-[#111111] truncate">
                          {handleLabel}
                        </p>
                        <p className="text-[11px] text-[#6F6A63]">
                          {meta.name} · {meta.formatLabel}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={job.status} />
                  </div>

                  {job.errorMessage && (
                    <p className="text-[12px] text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2 leading-snug">
                      {job.errorMessage}
                    </p>
                  )}

                  {job.status === "published" && job.externalUrl && (
                    <a
                      href={job.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#166534] hover:underline"
                    >
                      View published reel
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}

                  {job.status === "needs_reconnect" && (
                    <Link
                      href="/settings/connections"
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#92400E] underline"
                    >
                      Reconnect account
                    </Link>
                  )}
                </div>
              );
            })}

            <button
              onClick={onClose}
              className="w-full py-3.5 mt-2 rounded-full bg-[#111111] text-white font-semibold text-[15px] hover:bg-black/90 transition"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {/* Title (shown when YouTube or Pinterest is selected) */}
            {selectedNeedsTitle && (
              <label className="block mb-3">
                <span className="font-mono-label text-[10px] text-[#5C5852] uppercase">
                  Title (YouTube / Pinterest)
                </span>
                <input
                  type="text"
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1.5 w-full bg-[#FAF8F5] border border-[#DDD6CC] focus:border-[#111111] rounded-2xl px-3.5 py-2.5 text-[14px] outline-none"
                />
              </label>
            )}

            {/* Caption */}
            <label className="block mb-4">
              <span className="font-mono-label text-[10px] text-[#5C5852] uppercase">
                Caption
              </span>
              <textarea
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="mt-1.5 w-full bg-[#FAF8F5] border border-[#DDD6CC] focus:border-[#111111] rounded-2xl px-3.5 py-2.5 text-[14px] outline-none resize-none"
              />
            </label>

            {/* Connections Header */}
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono-label text-[10px] text-[#5C5852] uppercase">
                Verified accounts ({activeVerified.length})
              </span>
              <Link
                href="/settings/connections"
                className="text-[12px] font-semibold text-[#B33A2B] hover:underline"
              >
                Manage connections
              </Link>
            </div>

            {loading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-[13px] text-[#5C5852]">
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking verified accounts...
              </div>
            ) : loadError ? (
              <div className="rounded-2xl bg-[#FAF8F5] border border-[#DDD6CC] p-4 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-[#B33A2B] shrink-0 mt-0.5" />
                  <p className="text-[13px] text-[#5C5852] leading-snug">{loadError}</p>
                </div>
                <div className="flex items-center gap-2">
                  {loadErrorCode === "AUTH_REQUIRED" ? (
                    <Link
                      href="/auth"
                      className="px-3.5 py-1.5 rounded-full bg-[#111111] text-white text-[12px] font-semibold"
                    >
                      Sign in
                    </Link>
                  ) : (
                    <button
                      onClick={loadConnections}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full border border-[#111111] text-[#111111] text-[12px] font-semibold"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Retry
                    </button>
                  )}
                  <Link
                    href="/settings/connections"
                    className="text-[12px] font-semibold text-[#B33A2B] underline"
                  >
                    Verify &amp; Connect
                  </Link>
                </div>
              </div>
            ) : activeVerified.length === 0 && expiredAccounts.length === 0 ? (
              <div className="rounded-2xl bg-[#FAF8F5] border border-dashed border-[#B5AEA4] p-5 text-center">
                <ShieldCheck className="w-6 h-6 text-[#5C5852] mx-auto mb-2" />
                <p className="font-semibold text-[14px] text-[#111111]">
                  No verified accounts connected
                </p>
                <p className="text-[12px] text-[#5C5852] mt-1">
                  Connect Instagram, YouTube, TikTok, Facebook, LinkedIn, Threads, Pinterest,
                  Bluesky, Telegram, or Discord for free via Zernio.
                </p>
                <Link
                  href="/settings/connections"
                  className="inline-flex items-center gap-1.5 mt-3.5 px-4 py-2 rounded-full bg-[#111111] text-white text-[13px] font-semibold"
                >
                  Verify &amp; Connect
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                {activeVerified.map((conn) => {
                  const meta = getPlatformMeta(conn.platform);
                  const checked = confirmedIds.includes(conn.id);
                  const targets = targetOptions[conn.id] || [];
                  const isLoadingTargets = Boolean(targetLoading[conn.id]);
                  return (
                    <div
                      key={conn.id}
                      className={`w-full rounded-2xl border transition ${
                        checked
                          ? "bg-white border-[#111111]"
                          : "bg-[#FAF8F5] border-[#DDD6CC] hover:border-[#B5AEA4]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleConfirmed(conn)}
                        className="w-full text-left p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl font-bold text-[11px] flex items-center justify-center shrink-0 ${meta.badgeBg} ${meta.badgeText}`}
                          >
                            {meta.shortCode}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-[14px] text-[#111111] truncate">
                                {conn.handle}
                              </span>
                              <ShieldCheck className="w-3.5 h-3.5 text-[#166534] shrink-0" />
                            </div>
                            <p className="text-[11px] text-[#6F6A63]">
                              {meta.name} · {meta.formatLabel}
                            </p>
                          </div>
                        </div>

                        <div
                          className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                            checked
                              ? "bg-[#111111] border-[#111111] text-white"
                              : "border-[#C8C0B4] bg-transparent"
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </div>
                      </button>

                      {/* Target Selector for Pinterest boards / Discord channels */}
                      {checked && meta.targetKind && (
                        <div className="px-3 pb-3 pt-0.5">
                          <label className="block">
                            <span className="font-mono-label text-[9px] uppercase text-[#6F6A63]">
                              {meta.targetKind === "board" ? "Pinterest board" : "Discord channel"}
                            </span>
                            {isLoadingTargets ? (
                              <div className="mt-1 flex items-center gap-1.5 text-[12px] text-[#5C5852]">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                Loading {meta.targetKind}s...
                              </div>
                            ) : targets.length > 0 ? (
                              <select
                                value={selectedTargets[conn.id] || targets[0].id}
                                onChange={(e) =>
                                  setSelectedTargets((prev) => ({
                                    ...prev,
                                    [conn.id]: e.target.value,
                                  }))
                                }
                                className="mt-1 w-full bg-[#FAF8F5] border border-[#DDD6CC] rounded-xl px-2.5 py-1.5 text-[12px] text-[#111111] outline-none focus:border-[#111111]"
                              >
                                {targets.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <p className="mt-1 text-[11px] text-[#92400E]">
                                No {meta.targetKind}s found yet. Create one in {meta.name} or Zernio
                                will use your default {meta.targetKind} if available.
                              </p>
                            )}
                          </label>
                        </div>
                      )}
                    </div>
                  );
                })}

                {expiredAccounts.map((conn) => {
                  const meta = getPlatformMeta(conn.platform);
                  return (
                    <div
                      key={conn.id}
                      className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[13px] text-[#92400E] truncate">
                          {conn.handle} ({meta.name})
                        </p>
                        <p className="text-[11px] text-[#92400E]/85">
                          Authorization expired — reconnect to publish.
                        </p>
                      </div>
                      <Link
                        href="/settings/connections"
                        className="px-3 py-1.5 rounded-full bg-[#111111] text-white text-[12px] font-semibold shrink-0"
                      >
                        Reconnect
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}

            {submitError && (
              <div className="mt-3 rounded-xl bg-[#FEF2F2] border border-[#FCA5A5] px-3 py-2 text-[12px] text-[#991B1B]">
                {submitError}
              </div>
            )}

            <div className="flex flex-col gap-2 mt-5">
              <button
                disabled={confirmedIds.length === 0 || isSubmitting}
                onClick={handlePublish}
                className="w-full py-3.5 rounded-full font-semibold text-[15px] transition disabled:bg-[#DBD6CC] disabled:text-[#6B665F] bg-[#111111] text-white hover:bg-black/90 flex items-center justify-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {submitStage === "uploading"
                      ? "Uploading video to Zernio..."
                      : "Starting publish..."}
                  </>
                ) : confirmedIds.length === 0 ? (
                  "Select verified accounts to upload"
                ) : (
                  `Upload to ${confirmedIds.length} verified ${
                    confirmedIds.length === 1 ? "account" : "accounts"
                  }`
                )}
              </button>
              <button
                onClick={onClose}
                className="w-full py-2 text-[#111111] font-medium text-[14px]"
              >
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
