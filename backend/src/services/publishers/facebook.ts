import { env } from "../../config/env";
import { decryptToken } from "../../utils/crypto";
import type { ISocialConnection } from "../../models/SocialConnection";
import type { IReel } from "../../models/Reel";
import type { IPublishJob } from "../../models/PublishJob";
import { PublishError, type PublisherAdapter, type PublishResult } from "./types";

/**
 * Facebook Page Reels adapter.
 * Gated behind ENABLE_FB_PUBLISH=true because Meta pages_manage_posts/publish_video require App Review.
 */
export const facebookPublisher: PublisherAdapter = {
  async publishReel(
    connection: ISocialConnection,
    reel: IReel,
    job: IPublishJob
  ): Promise<PublishResult> {
    if (!env.enableFbPublish) {
      throw new PublishError(
        "Facebook Reels publishing is disabled. Complete Meta App Review for publish_video/pages_manage_posts and set ENABLE_FB_PUBLISH=true.",
        { code: "FB_FEATURE_DISABLED" }
      );
    }

    if (!env.metaAppId || !env.metaAppSecret) {
      throw new PublishError("Missing META_APP_ID or META_APP_SECRET environment variables.", {
        code: "FB_ENV_MISSING",
      });
    }

    if (!reel.videoUrl || !/^https?:\/\//i.test(reel.videoUrl)) {
      throw new PublishError(
        "Facebook Reels publishing requires a publicly accessible HTTPS video URL.",
        { code: "FB_INVALID_VIDEO_URL" }
      );
    }

    const accessToken = decryptToken(connection.encryptedAccessToken);
    const pageId = connection.platformUserId;
    const base = `https://graph.facebook.com/${env.metaGraphVersion}`;

    // Step 1: Initialize Reel upload session
    const startRes = await fetch(`${base}/${encodeURIComponent(pageId)}/video_reels`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        upload_phase: "start",
        access_token: accessToken,
      }),
    });
    const startData = (await startRes.json().catch(() => ({}))) as Record<string, any>;
    if (!startRes.ok || !startData.video_id) {
      const code = Number(startData?.error?.code || 0);
      throw new PublishError(
        startData?.error?.message || "Failed to initialize Facebook Reel upload.",
        {
          code: code ? `FB_${code}` : "FB_INIT_FAILED",
          needsReconnect: code === 190 || code === 10 || code === 200,
        }
      );
    }

    const videoId = String(startData.video_id);
    const uploadUrl =
      typeof startData.upload_url === "string"
        ? startData.upload_url
        : `https://rupload.facebook.com/video-upload/${env.metaGraphVersion}/${videoId}`;

    // Step 2: Upload via file_url
    job.status = "uploading";
    await job.save();

    const transferRes = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        Authorization: `OAuth ${accessToken}`,
        file_url: reel.videoUrl,
      },
    });
    if (!transferRes.ok) {
      throw new PublishError(`Facebook rejected video transfer (HTTP ${transferRes.status}).`, {
        code: "FB_UPLOAD_FAILED",
        retryable: transferRes.status >= 500,
      });
    }

    // Step 3: Finish and publish
    job.status = "processing";
    await job.save();

    const finishRes = await fetch(`${base}/${encodeURIComponent(pageId)}/video_reels`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        upload_phase: "finish",
        video_id: videoId,
        video_state: "PUBLISHED",
        description: job.caption || reel.title || "",
        access_token: accessToken,
      }),
    });
    const finishData = (await finishRes.json().catch(() => ({}))) as Record<string, any>;
    if (!finishRes.ok || finishData.success === false) {
      throw new PublishError(
        finishData?.error?.message || "Failed to finalize Facebook Reel publishing.",
        { code: "FB_FINISH_FAILED" }
      );
    }

    return {
      externalPostId: videoId,
      externalUrl: `https://www.facebook.com/reel/${videoId}`,
    };
  },
};
