import type { SocialPlatform } from "../models/SocialConnection";

/**
 * All social platforms supported by Zernio for free-tier video/reel publishing.
 *
 * Intentionally excluded:
 * - x / twitter: Requires prepaid per-call API billing on Zernio (not free).
 * - reddit: Organic posting disabled by Zernio (PLATFORM_DISABLED / 503).
 * - snapchat: Closed beta on Zernio (PLATFORM_BETA_RESTRICTED / 403).
 * - googlebusiness: Does not support video posts via API.
 */
export const FREE_VIDEO_PLATFORMS: readonly SocialPlatform[] = [
  "instagram",
  "youtube",
  "tiktok",
  "facebook",
  "linkedin",
  "threads",
  "pinterest",
  "bluesky",
  "telegram",
  "discord",
] as const;

export const SUPPORTED_ZERNIO_PLATFORMS = new Set<SocialPlatform>(FREE_VIDEO_PLATFORMS);

const AT_PREFIX_LESS_PLATFORMS = new Set<SocialPlatform>([
  "facebook",
  "linkedin",
  "discord",
]);

export interface ZernioPlatformOptions {
  title?: string;
  boardId?: string;
  channelId?: string;
  privacyLevel?: string;
}

export function isSupportedZernioPlatform(raw: string): raw is SocialPlatform {
  return SUPPORTED_ZERNIO_PLATFORMS.has(String(raw || "").toLowerCase() as SocialPlatform);
}

export function normalizeZernioHandle(
  platform: SocialPlatform,
  raw: {
    username?: string;
    handle?: string;
    displayName?: string;
    name?: string;
  }
): string {
  const value = (raw.username || raw.handle || raw.displayName || raw.name || "").trim();
  if (!value) return `@${platform}`;
  if (value.startsWith("@") || AT_PREFIX_LESS_PLATFORMS.has(platform)) {
    return value;
  }
  return `@${value}`;
}

export function buildPlatformSpecificData(
  platform: SocialPlatform,
  options?: ZernioPlatformOptions
): Record<string, unknown> | undefined {
  switch (platform) {
    case "instagram":
      return { shareToFeed: true };
    case "youtube":
      return {
        visibility: "public",
        ...(options?.title?.trim() ? { title: options.title.trim().slice(0, 100) } : {}),
      };
    case "tiktok":
      return {
        privacyLevel: options?.privacyLevel || "PUBLIC_TO_EVERYONE",
        allowComment: true,
        allowDuet: true,
        allowStitch: true,
        contentPreviewConfirmed: true,
        expressConsentGiven: true,
      };
    case "bluesky":
      return { langs: ["en"] };
    case "telegram":
      return { parseMode: "HTML" };
    case "pinterest":
      return options?.boardId?.trim()
        ? {
            boardId: options.boardId.trim(),
            ...(options?.title?.trim() ? { title: options.title.trim().slice(0, 100) } : {}),
          }
        : undefined;
    case "discord":
    case "facebook":
    case "linkedin":
    case "threads":
    default:
      return undefined;
  }
}

export function validatePublicVideoUrl(
  videoUrl: string
): { valid: true } | { valid: false; code: string; message: string } {
  let parsed: URL;
  try {
    parsed = new URL(videoUrl);
  } catch {
    return {
      valid: false,
      code: "INVALID_VIDEO_URL",
      message: "Reel videoUrl must be a valid publicly accessible HTTPS URL for Zernio publishing.",
    };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      valid: false,
      code: "INVALID_VIDEO_URL",
      message: "Reel videoUrl must use http(s):// — blob/data URLs cannot be uploaded by Zernio.",
    };
  }

  if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
    return {
      valid: false,
      code: "VIDEO_URL_NOT_PUBLIC",
      message:
        "Zernio servers cannot download videos from localhost. Upload the MP4 via Zernio presigned storage first.",
    };
  }

  return { valid: true };
}
