"use client";
import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  Trash2,
  Loader2,
  ExternalLink,
  LogIn,
  KeyRound,
  Send,
  Copy,
  Check,
  ChevronDown,
  X,
} from "lucide-react";
import {
  PLATFORM_LIST,
  SocialApiError,
  type PlatformMeta,
  type SocialConnectionDTO,
  type SocialPlatform,
  checkTelegramConnection,
  connectBlueskyCredentials,
  connectTelegramDirect,
  disconnectSocialConnection,
  fetchSocialConnections,
  startSocialOAuth,
} from "@/lib/socialApi";

function ConnectionsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [connections, setConnections] = useState<SocialConnectionDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [busyPlatform, setBusyPlatform] = useState<SocialPlatform | null>(null);
  const [disconnectTarget, setDisconnectTarget] = useState<SocialConnectionDTO | null>(null);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [showUnavailableNote, setShowUnavailableNote] = useState(false);

  // Bluesky App Password modal state
  const [blueskyOpen, setBlueskyOpen] = useState(false);
  const [bskyIdentifier, setBskyIdentifier] = useState("");
  const [bskyPassword, setBskyPassword] = useState("");
  const [bskyError, setBskyError] = useState<string | null>(null);
  const [bskySubmitting, setBskySubmitting] = useState(false);

  // Telegram Bot Code / Direct modal state
  const [telegramModal, setTelegramModal] = useState<{
    connectionId: string;
    accessCode: string;
    botUsername: string;
    instructions: string;
  } | null>(null);
  const [telegramTab, setTelegramTab] = useState<"code" | "direct">("code");
  const [telegramChatId, setTelegramChatId] = useState("");
  const [telegramError, setTelegramError] = useState<string | null>(null);
  const [telegramStatusMsg, setTelegramStatusMsg] = useState<string | null>(null);
  const [telegramBusy, setTelegramBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setErrorCode(null);
    try {
      const rows = await fetchSocialConnections();
      setConnections(rows);
    } catch (err: unknown) {
      if (err instanceof SocialApiError) {
        setError(err.message);
        setErrorCode(err.code || null);
      } else {
        setError(err instanceof Error ? err.message : "Failed to load verified accounts.");
      }
      setConnections([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const connected =
      searchParams.get("connected") ||
      (searchParams.get("zernio") === "1" && !searchParams.get("error")
        ? searchParams.get("platform")
        : null);
    const callbackError = searchParams.get("error");
    if (connected) {
      setBanner({
        kind: "success",
        text: `${connected.charAt(0).toUpperCase() + connected.slice(1)} account ownership verified and connected via Zernio.`,
      });
    } else if (callbackError) {
      setBanner({ kind: "error", text: callbackError });
    }
    load();
  }, [searchParams, load]);

  const handleStartConnect = async (platform: PlatformMeta) => {
    setBanner(null);

    if (platform.connectMode === "credentials") {
      setBskyError(null);
      setBskyIdentifier("");
      setBskyPassword("");
      setBlueskyOpen(true);
      return;
    }

    setBusyPlatform(platform.id);
    try {
      const res = await startSocialOAuth(platform.id);
      if (platform.connectMode === "telegram" || res.mode === "telegram") {
        setTelegramError(null);
        setTelegramStatusMsg(null);
        setTelegramTab("code");
        setTelegramModal({
          connectionId: res.connectionId || res.accessCode || "",
          accessCode: res.accessCode || "",
          botUsername: res.botUsername || "@LateScheduleBot",
          instructions:
            res.instructions ||
            "Add the bot as an admin to your Telegram channel or group, then send the access code to the bot in a private chat.",
        });
        setBusyPlatform(null);
        return;
      }

      if (res.authUrl) {
        window.location.href = res.authUrl;
        return;
      }
      throw new Error(`No authorization URL returned for ${platform.name}.`);
    } catch (err: unknown) {
      setBanner({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : `Unable to start connection flow for ${platform.name}.`,
      });
      setBusyPlatform(null);
    }
  };

  const handleBlueskySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bskyIdentifier.trim() || !bskyPassword.trim()) return;
    setBskySubmitting(true);
    setBskyError(null);
    try {
      await connectBlueskyCredentials({
        identifier: bskyIdentifier.trim(),
        appPassword: bskyPassword.trim(),
      });
      setBlueskyOpen(false);
      setBanner({
        kind: "success",
        text: "Bluesky account connected via Zernio.",
      });
      await load();
    } catch (err: unknown) {
      setBskyError(err instanceof Error ? err.message : "Failed to connect Bluesky account.");
    } finally {
      setBskySubmitting(false);
    }
  };

  const handleCopyTelegramCode = async () => {
    if (!telegramModal?.accessCode) return;
    try {
      await navigator.clipboard.writeText(telegramModal.accessCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {}
  };

  const handleCheckTelegram = async () => {
    if (!telegramModal?.connectionId && !telegramModal?.accessCode) return;
    setTelegramBusy(true);
    setTelegramError(null);
    setTelegramStatusMsg(null);
    try {
      const result = await checkTelegramConnection(
        telegramModal.connectionId || telegramModal.accessCode
      );
      if (result.status === "connected") {
        setTelegramModal(null);
        setBanner({
          kind: "success",
          text: "Telegram channel connected via Zernio.",
        });
        await load();
      } else if (result.status === "expired") {
        setTelegramError("This access code expired. Close and generate a new code.");
      } else {
        setTelegramStatusMsg(
          "Still waiting for the bot to receive your code. Send it in Telegram and check again."
        );
      }
    } catch (err: unknown) {
      setTelegramError(err instanceof Error ? err.message : "Failed to check Telegram status.");
    } finally {
      setTelegramBusy(false);
    }
  };

  const handleTelegramDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!telegramChatId.trim()) return;
    setTelegramBusy(true);
    setTelegramError(null);
    try {
      await connectTelegramDirect(telegramChatId.trim());
      setTelegramModal(null);
      setTelegramChatId("");
      setBanner({
        kind: "success",
        text: "Telegram channel connected via Zernio.",
      });
      await load();
    } catch (err: unknown) {
      setTelegramError(err instanceof Error ? err.message : "Failed to connect Telegram channel.");
    } finally {
      setTelegramBusy(false);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!disconnectTarget) return;
    setIsDisconnecting(true);
    try {
      await disconnectSocialConnection(disconnectTarget.id);
      setBanner({
        kind: "success",
        text: `Disconnected ${disconnectTarget.handle} from Zernio.`,
      });
      setDisconnectTarget(null);
      await load();
    } catch (err: unknown) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to disconnect account.",
      });
    } finally {
      setIsDisconnecting(false);
    }
  };

  return (
    <div className="min-h-screen px-5 pt-5 pb-12 bg-[#f3eee4]">
      {/* Header */}
      <header className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3.5">
          <button
            onClick={() => router.push("/dashboard")}
            aria-label="Back to dashboard"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/5 transition"
          >
            <ArrowLeft className="w-5 h-5 text-[#111111]" />
          </button>
          <span className="font-semibold text-[17px] text-[#111111]">Connected accounts</span>
        </div>
        <button
          onClick={load}
          aria-label="Refresh connections"
          className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/5 transition"
        >
          <RefreshCw className={`w-4 h-4 text-[#5C5852] ${loading ? "animate-spin" : ""}`} />
        </button>
      </header>

      <div className="mb-5">
        <h1 className="font-serif-display text-[32px] leading-[1.1] font-bold text-[#111111]">
          Verify your handles
        </h1>
        <p className="text-[#5C5852] text-[14px] mt-2 leading-relaxed">
          Connect any free video-capable social handle supported by Zernio. Tokens and credentials
          are managed server-side and never stored in your browser.
        </p>
      </div>

      {/* Zernio Free-Tier Summary */}
      <div className="mb-5 rounded-2xl bg-[#FAF8F5] border border-[#DDD6CC] px-4 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono-label text-[10px] uppercase text-[#6F6A63]">
            Zernio free video platforms · {PLATFORM_LIST.length} supported
          </p>
          <p className="text-[12px] text-[#5C5852] mt-0.5 leading-snug">
            First 2 connected accounts are free on Zernio (no credit card required).
          </p>
        </div>
        <span className="shrink-0 font-mono-label text-[10px] uppercase bg-[#EFEAE2] text-[#111111] px-2.5 py-1 rounded-full">
          {connections.filter((c) => c.status !== "revoked").length} linked
        </span>
      </div>

      {/* Callback / Action Banner */}
      {banner && (
        <div
          role="status"
          className={`mb-5 rounded-2xl p-3.5 text-[13px] flex items-start gap-2.5 border ${
            banner.kind === "success"
              ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
              : "bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]"
          }`}
        >
          {banner.kind === "success" ? (
            <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <span className="leading-snug">{banner.text}</span>
        </div>
      )}

      {/* Auth / Backend Unavailable State */}
      {!loading && error && (
        <div className="mb-6 rounded-2xl bg-[#FAF8F5] border border-[#DDD6CC] p-4 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#B33A2B] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[14px] text-[#111111]">
                {errorCode === "AUTH_REQUIRED"
                  ? "Sign in required for OAuth verification"
                  : "Verification service unavailable"}
              </p>
              <p className="text-[13px] text-[#5C5852] mt-1 leading-snug">{error}</p>
            </div>
          </div>
          {errorCode === "AUTH_REQUIRED" && (
            <Link
              href="/auth"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111111] text-white text-[13px] font-semibold"
            >
              <LogIn className="w-3.5 h-3.5" />
              Go to sign in
            </Link>
          )}
        </div>
      )}

      {/* Platform List */}
      <section className="space-y-3.5">
        {PLATFORM_LIST.map((platform) => {
          const matching = connections.filter(
            (c) => c.platform === platform.id && c.status !== "revoked"
          );
          const isBusy = busyPlatform === platform.id;

          return (
            <div
              key={platform.id}
              className="rounded-[24px] bg-[#FAF8F5] border border-[#DDD6CC] p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-2xl font-bold text-[13px] flex items-center justify-center shrink-0 ${platform.badgeBg} ${platform.badgeText}`}
                  >
                    {platform.shortCode}
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-serif-display text-[20px] font-bold leading-tight text-[#111111]">
                      {platform.name}{" "}
                      <span className="font-sans text-[12px] font-normal text-[#6F6A63]">
                        · {platform.formatLabel}
                      </span>
                    </h2>
                    <p className="text-[12px] text-[#5C5852] mt-0.5 leading-snug">
                      {platform.description}
                    </p>
                  </div>
                </div>
              </div>

              {/* Connected Accounts for this Platform */}
              {matching.length > 0 && (
                <div className="space-y-2 pt-1">
                  {matching.map((conn) => {
                    const isExpired = conn.status === "expired";
                    return (
                      <div
                        key={conn.id}
                        className="rounded-2xl bg-white border border-[#E6DFD5] p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {conn.avatarUrl ? (
                            <img
                              src={conn.avatarUrl}
                              alt={conn.handle}
                              className="w-9 h-9 rounded-full object-cover shrink-0 border border-[#E6DFD5]"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-[#111111] text-white font-serif-display font-bold text-sm flex items-center justify-center shrink-0">
                              {(conn.handle.replace(/^@/, "")[0] || platform.shortCode[0]).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-[14px] text-[#111111] truncate">
                                {conn.handle}
                              </span>
                              {isExpired ? (
                                <span className="inline-flex items-center gap-1 font-mono-label text-[9px] uppercase bg-[#FEF3C7] text-[#92400E] px-2 py-0.5 rounded-full">
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  Expired
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-mono-label text-[9px] uppercase bg-[#DCFCE7] text-[#166534] px-2 py-0.5 rounded-full">
                                  <ShieldCheck className="w-2.5 h-2.5" />
                                  Verified
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#6F6A63] truncate mt-0.5">
                              {conn.accountType}
                              {conn.verifiedAt
                                ? ` · Verified ${new Date(conn.verifiedAt).toLocaleDateString()}`
                                : ""}
                            </p>
                            {conn.lastError && isExpired && (
                              <p className="text-[11px] text-[#92400E] mt-1 leading-snug">
                                {conn.lastError}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isExpired && (
                            <button
                              disabled={isBusy}
                              onClick={() => handleStartConnect(platform)}
                              className="px-3 py-1.5 rounded-full bg-[#111111] text-white text-[12px] font-semibold hover:bg-black/90 transition"
                            >
                              Reconnect
                            </button>
                          )}
                          <button
                            onClick={() => setDisconnectTarget(conn)}
                            aria-label={`Disconnect ${conn.handle}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[#E2D6D3] text-[#B33A2B] hover:bg-[#FEF2F2] text-[12px] font-semibold transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Disconnect</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Primary Connect button */}
              <div className="pt-1 flex items-center justify-between gap-2">
                <button
                  disabled={isBusy}
                  onClick={() => handleStartConnect(platform)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-[#111111] text-white text-[13px] font-semibold hover:bg-black/90 transition disabled:opacity-60"
                >
                  {isBusy ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {platform.connectMode === "telegram" ? "Generating code..." : "Opening OAuth..."}
                    </>
                  ) : platform.connectMode === "credentials" ? (
                    <>
                      <KeyRound className="w-3.5 h-3.5" />
                      {matching.length > 0 ? "Connect another handle" : "Connect with App Password"}
                    </>
                  ) : platform.connectMode === "telegram" ? (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      {matching.length > 0 ? "Link another channel" : "Connect Telegram bot"}
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {matching.length > 0 ? "Connect another handle" : "Verify & Connect"}
                      <ExternalLink className="w-3 h-3 opacity-75" />
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* Unavailable platforms note */}
      <div className="mt-5 rounded-2xl bg-[#FAF8F5] border border-[#E5DED4] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowUnavailableNote((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between text-left text-[12px] font-semibold text-[#5C5852]"
        >
          <span>Why aren&apos;t X, Reddit, Snapchat, or Google Business listed?</span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 transition-transform ${
              showUnavailableNote ? "rotate-180" : ""
            }`}
          />
        </button>
        {showUnavailableNote && (
          <div className="px-4 pb-3.5 text-[12px] text-[#6F6A63] space-y-1.5 leading-snug border-t border-[#ECE5DB] pt-2.5">
            <p>
              <strong className="text-[#111111]">X (Twitter):</strong> Requires prepaid per-call API
              billing on Zernio (not included in the free tier).
            </p>
            <p>
              <strong className="text-[#111111]">Reddit:</strong> Organic posting is temporarily
              disabled on Zernio due to Reddit API restrictions.
            </p>
            <p>
              <strong className="text-[#111111]">Snapchat:</strong> Currently restricted to closed
              beta on Zernio.
            </p>
            <p>
              <strong className="text-[#111111]">Google Business Profile:</strong> Does not support
              video posts via the API.
            </p>
          </div>
        )}
      </div>

      {/* Bluesky App Password Modal */}
      {blueskyOpen && (
        <div className="fixed inset-0 bg-black/45 flex items-end sm:items-center justify-center z-50 p-4">
          <form
            role="dialog"
            aria-modal="true"
            onSubmit={handleBlueskySubmit}
            className="w-full max-w-[390px] bg-[#FAF8F5] rounded-3xl p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-serif-display text-[24px] font-bold text-[#111111]">
                  Connect Bluesky
                </h2>
                <p className="text-[12px] text-[#5C5852] mt-1 leading-snug">
                  Create an App Password in Bluesky Settings → Privacy and security → App passwords.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBlueskyOpen(false)}
                aria-label="Close Bluesky dialog"
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5 shrink-0"
              >
                <X className="w-4 h-4 text-[#111111]" />
              </button>
            </div>

            <label className="block">
              <span className="font-mono-label text-[10px] uppercase text-[#5C5852]">
                Bluesky handle
              </span>
              <input
                type="text"
                required
                value={bskyIdentifier}
                onChange={(e) => setBskyIdentifier(e.target.value)}
                placeholder="yourhandle.bsky.social"
                className="mt-1.5 w-full bg-white border border-[#DDD6CC] focus:border-[#111111] rounded-2xl px-3.5 py-2.5 text-[14px] outline-none"
              />
            </label>

            <label className="block">
              <span className="font-mono-label text-[10px] uppercase text-[#5C5852]">
                App password
              </span>
              <input
                type="password"
                required
                value={bskyPassword}
                onChange={(e) => setBskyPassword(e.target.value)}
                placeholder="xxxx-xxxx-xxxx-xxxx"
                className="mt-1.5 w-full bg-white border border-[#DDD6CC] focus:border-[#111111] rounded-2xl px-3.5 py-2.5 text-[14px] outline-none"
              />
            </label>

            {bskyError && (
              <p className="text-[12px] text-[#991B1B] bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl px-3 py-2">
                {bskyError}
              </p>
            )}

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="submit"
                disabled={bskySubmitting || !bskyIdentifier.trim() || !bskyPassword.trim()}
                className="w-full py-3.5 rounded-full bg-[#111111] text-white font-semibold text-[14px] hover:bg-black/90 transition disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {bskySubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Connecting...
                  </>
                ) : (
                  "Connect Bluesky"
                )}
              </button>
              <button
                type="button"
                onClick={() => setBlueskyOpen(false)}
                className="w-full py-2 text-[#111111] font-medium text-[14px]"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Telegram Bot Code / Direct Modal */}
      {telegramModal && (
        <div className="fixed inset-0 bg-black/45 flex items-end sm:items-center justify-center z-50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-[390px] bg-[#FAF8F5] rounded-3xl p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-serif-display text-[24px] font-bold text-[#111111]">
                  Connect Telegram
                </h2>
                <p className="text-[12px] text-[#5C5852] mt-1 leading-snug">
                  Add <span className="font-semibold text-[#111111]">{telegramModal.botUsername}</span>{" "}
                  as an admin to your channel or group.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTelegramModal(null)}
                aria-label="Close Telegram dialog"
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5 shrink-0"
              >
                <X className="w-4 h-4 text-[#111111]" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-[#EFEAE2] p-1 rounded-full">
              <button
                type="button"
                onClick={() => {
                  setTelegramTab("code");
                  setTelegramError(null);
                }}
                className={`py-1.5 rounded-full text-[12px] font-semibold transition ${
                  telegramTab === "code" ? "bg-white text-[#111111] shadow-sm" : "text-[#5C5852]"
                }`}
              >
                Access code
              </button>
              <button
                type="button"
                onClick={() => {
                  setTelegramTab("direct");
                  setTelegramError(null);
                }}
                className={`py-1.5 rounded-full text-[12px] font-semibold transition ${
                  telegramTab === "direct" ? "bg-white text-[#111111] shadow-sm" : "text-[#5C5852]"
                }`}
              >
                Direct chat ID
              </button>
            </div>

            {telegramTab === "code" ? (
              <div className="space-y-3">
                <p className="text-[12px] text-[#5C5852] leading-snug">
                  {telegramModal.instructions}
                </p>
                <div className="flex items-center justify-between gap-2 bg-white border border-[#DDD6CC] rounded-2xl px-4 py-3">
                  <span className="font-mono text-[16px] font-bold tracking-wide text-[#111111]">
                    {telegramModal.accessCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyTelegramCode}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#111111] px-2.5 py-1 rounded-full bg-[#EFEAE2] hover:bg-[#E5DED4]"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCode ? "Copied" : "Copy"}
                  </button>
                </div>

                {telegramStatusMsg && (
                  <p className="text-[12px] text-[#92400E] bg-[#FFFBEB] border border-[#FCD34D] rounded-xl px-3 py-2">
                    {telegramStatusMsg}
                  </p>
                )}
                {telegramError && (
                  <p className="text-[12px] text-[#991B1B] bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl px-3 py-2">
                    {telegramError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={telegramBusy}
                  onClick={handleCheckTelegram}
                  className="w-full py-3.5 rounded-full bg-[#111111] text-white font-semibold text-[14px] hover:bg-black/90 transition disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {telegramBusy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Checking...
                    </>
                  ) : (
                    "I sent the code — check status"
                  )}
                </button>
              </div>
            ) : (
              <form onSubmit={handleTelegramDirect} className="space-y-3">
                <p className="text-[12px] text-[#5C5852] leading-snug">
                  If {telegramModal.botUsername} is already an admin, enter your channel username or
                  numeric chat ID directly.
                </p>
                <input
                  type="text"
                  required
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  placeholder="@mychannel or -1001234567890"
                  className="w-full bg-white border border-[#DDD6CC] focus:border-[#111111] rounded-2xl px-3.5 py-2.5 text-[14px] outline-none"
                />
                {telegramError && (
                  <p className="text-[12px] text-[#991B1B] bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl px-3 py-2">
                    {telegramError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={telegramBusy || !telegramChatId.trim()}
                  className="w-full py-3.5 rounded-full bg-[#111111] text-white font-semibold text-[14px] hover:bg-black/90 transition disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {telegramBusy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Connecting...
                    </>
                  ) : (
                    "Connect channel"
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Disconnect Confirmation Modal */}
      {disconnectTarget && (
        <div className="fixed inset-0 bg-black/45 flex items-end sm:items-center justify-center z-50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-[390px] bg-[#FAF8F5] rounded-3xl p-6 shadow-2xl"
          >
            <h2 className="font-serif-display text-[24px] font-bold text-[#111111]">
              Disconnect account?
            </h2>
            <p className="text-[#5C5852] text-[14px] mt-2 leading-relaxed">
              This revokes server-side tokens for{" "}
              <span className="font-semibold text-[#111111]">{disconnectTarget.handle}</span>. You
              will need to verify ownership again before publishing reels to it.
            </p>
            <div className="flex flex-col gap-2.5 mt-6">
              <button
                disabled={isDisconnecting}
                onClick={handleConfirmDisconnect}
                className="w-full py-3.5 rounded-full bg-[#B33A2B] hover:bg-[#993022] text-white font-semibold transition disabled:opacity-60"
              >
                {isDisconnecting ? "Disconnecting..." : "Disconnect"}
              </button>
              <button
                onClick={() => setDisconnectTarget(null)}
                className="w-full py-2.5 text-[#111111] font-medium text-[15px]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ConnectionsSettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f3eee4] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#5C5852]" />
        </div>
      }
    >
      <ConnectionsContent />
    </Suspense>
  );
}
