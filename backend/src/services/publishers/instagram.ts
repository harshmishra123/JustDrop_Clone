import { env } from "../../config/env";
import { decryptToken } from "../../utils/crypto";
import type { ISocialConnection } from "../../models/SocialConnection";
import type { IReel } from "../../models/Reel";
import type { IPublishJob } from "../../models/PublishJob";
import { PublishError, type PublisherAdapter, type PublishResult } from "./types";

const MAX_POLL_ATTEMPTS = 24;
const POLL_INTERVAL_MS = 5000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mapInstagramError(error: Record<string, any> | undefined, fallback: string): PublishError {
  const code = Number(error?.code || 0);
  const subcode = Number(error?.error_subcode || 0);
  const msg = String(error?.message || fallback);

  // Expired/revoked Meta access token
  if (code === 190 || subcode === 463 || subcode === 467) {
    return new PublishError(
      "Your Instagram connection has expired. Please reconnect your account.",
      { code: "IG_TOKEN_EXPIRED", needsReconnect: true }
    );
  }

  // Missing permissions / unlinked / non-professional account
  if (
    code === 10 ||
    code === 200 ||
    code === 2207001 ||
    /professional|business account|instagram_content_publish|permission/i.test(msg)
  ) {
    return new PublishError(
      "Instagram publishing requires a Business or Creator account linked to a Facebook Page with publishing permissions.",
      { code: "IG_ACCOUNT_INELIGIBLE", needsReconnect: true }
    );
  }

  // Rate limit or transient errors
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 2) {
    return new PublishError("Instagram is temporarily busy. Please retry shortly.", {
      code: "IG_RATE_LIMITED",
      retryable: true,
    });
  }

  return new PublishError(msg, { code: code ? `IG_${code}` : "IG_PUBLISH_ERROR" });
}

export const instagramPublisher: PublisherAdapter = {
  async publishReel(
    connection: ISocialConnection,
    reel: IReel,
    job: IPublishJob
  ): Promise<PublishResult> {
    if (!reel.videoUrl || !/^https?:\/\//i.test(reel.videoUrl)) {
      throw new PublishError(
        "Instagram Reels publishing requires a publicly reachable HTTPS video URL.",
        { code: "IG_INVALID_VIDEO_URL" }
      );
    }

    const accessToken = decryptToken(connection.encryptedAccessToken);
    const igUserId = connection.platformUserId;
    const base = `https://graph.facebook.com/${env.metaGraphVersion}`;

    // Step 1: Create Reels media container
    const createRes = await fetch(`${base}/${encodeURIComponent(igUserId)}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        media_type: "REELS",
        video_url: reel.videoUrl,
        caption: job.caption || reel.title || "",
        share_to_feed: "true",
        access_token: accessToken,
      }),
    });

    const createData = (await createRes.json()) as Record<string, any>;
    if (!createRes.ok || !createData.id) {
      throw mapInstagramError(createData?.error, "Failed to create Instagram Reel container.");
    }

    const containerId = String(createData.id);

    // Step 2: Poll container processing status_code until FINISHED
    job.status = "processing";
    await job.save();

    let isReady = false;
    for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
      await sleep(POLL_INTERVAL_MS);

      const statusRes = await fetch(
        `${base}/${encodeURIComponent(containerId)}?fields=status_code,status&access_token=${encodeURIComponent(
          accessToken
        )}`
      );
      const statusData = (await statusRes.json()) as Record<string, any>;

      if (!statusRes.ok) {
        throw mapInstagramError(statusData?.error, "Failed to poll Instagram processing status.");
      }

      const statusCode = String(statusData.status_code || "").toUpperCase();
      if (statusCode === "FINISHED") {
        isReady = true;
        break;
      }
      if (statusCode === "ERROR" || statusCode === "EXPIRED") {
        throw new PublishError(
          statusData.status || `Instagram rejected the reel container (${statusCode}).`,
          { code: `IG_CONTAINER_${statusCode}` }
        );
      }
    }

    if (!isReady) {
      throw new PublishError(
        "Instagram is still processing this reel. Please check status or retry shortly.",
        { code: "IG_PROCESSING_TIMEOUT", retryable: true }
      );
    }

    // Step 3: Publish the finished container
    const publishRes = await fetch(`${base}/${encodeURIComponent(igUserId)}/media_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        creation_id: containerId,
        access_token: accessToken,
      }),
    });
    const publishData = (await publishRes.json()) as Record<string, any>;
    if (!publishRes.ok || !publishData.id) {
      throw mapInstagramError(publishData?.error, "Failed to publish Instagram Reel.");
    }

    const mediaId = String(publishData.id);

    // Best-effort permalink fetch
    let externalUrl = `https://www.instagram.com/${connection.handle.replace(/^@/, "")}/`;
    try {
      const metaRes = await fetch(
        `${base}/${encodeURIComponent(mediaId)}?fields=permalink&access_token=${encodeURIComponent(
          accessToken
        )}`
      );
      const metaData = (await metaRes.json()) as Record<string, any>;
      if (metaRes.ok && typeof metaData.permalink === "string") {
        externalUrl = metaData.permalink;
      }
    } catch {}

    return {
      externalPostId: mediaId,
      externalUrl,
    };
  },
};
