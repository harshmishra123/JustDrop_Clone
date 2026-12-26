import { env } from "../../config/env";
import { decryptToken } from "../../utils/crypto";
import type { ISocialConnection } from "../../models/SocialConnection";
import type { IReel } from "../../models/Reel";
import type { IPublishJob } from "../../models/PublishJob";
import { PublishError, type PublisherAdapter, type PublishResult } from "./types";

/**
 * TikTok Content Posting API adapter.
 * Gated behind ENABLE_TIKTOK_PUBLISH=true because TikTok Direct Post requires app audit/review.
 */
export const tiktokPublisher: PublisherAdapter = {
  async publishReel(
    connection: ISocialConnection,
    reel: IReel,
    job: IPublishJob
  ): Promise<PublishResult> {
    if (!env.enableTiktokPublish) {
      throw new PublishError(
        "TikTok direct publishing is disabled. Complete TikTok Content Posting API review and set ENABLE_TIKTOK_PUBLISH=true.",
        { code: "TIKTOK_FEATURE_DISABLED" }
      );
    }

    if (!env.tiktokClientKey || !env.tiktokClientSecret) {
      throw new PublishError(
        "Missing TIKTOK_CLIENT_KEY or TIKTOK_CLIENT_SECRET environment variables.",
        { code: "TIKTOK_ENV_MISSING" }
      );
    }

    if (!connection.scopes.includes("video.publish")) {
      throw new PublishError(
        "Missing TikTok video.publish scope. Please reconnect your TikTok account and approve publishing permissions.",
        { code: "TIKTOK_SCOPE_MISSING", needsReconnect: true }
      );
    }

    if (!reel.videoUrl || !/^https?:\/\//i.test(reel.videoUrl)) {
      throw new PublishError(
        "TikTok PULL_FROM_URL requires a verified publicly accessible HTTPS video URL.",
        { code: "TIKTOK_INVALID_VIDEO_URL" }
      );
    }

    const accessToken = decryptToken(connection.encryptedAccessToken);
    const res = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        post_info: {
          title: (job.caption || reel.title || "").slice(0, 150),
          privacy_level: "PUBLIC_TO_EVERYONE",
        },
        source_info: {
          source: "PULL_FROM_URL",
          video_url: reel.videoUrl,
        },
      }),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    const publishId = data?.data?.publish_id;
    if (!res.ok || !publishId) {
      const code = data?.error?.code || "TIKTOK_INIT_FAILED";
      const isAuthError = /access_token|scope|unauthorized/i.test(String(code));
      throw new PublishError(
        data?.error?.message || "TikTok rejected the video publish request.",
        { code: String(code), needsReconnect: isAuthError }
      );
    }

    return {
      externalPostId: String(publishId),
      externalUrl: `https://www.tiktok.com/${connection.handle.startsWith("@") ? connection.handle : `@${connection.handle}`}`,
    };
  },
};
