import { env } from "../../config/env";
import { decryptToken } from "../../utils/crypto";
import type { ISocialConnection } from "../../models/SocialConnection";
import type { IReel } from "../../models/Reel";
import type { IPublishJob } from "../../models/PublishJob";
import { PublishError, type PublisherAdapter, type PublishResult } from "./types";

const EXPIRY_BUFFER_MS = 2 * 60 * 1000; // Refresh if expiring within 2 minutes

async function refreshGoogleAccessToken(
  refreshToken: string
): Promise<{ accessToken: string; expiresAt: Date }> {
  if (!env.googleClientId || !env.googleClientSecret) {
    throw new PublishError(
      "Missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET on server.",
      { code: "YT_ENV_MISSING" }
    );
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  const data = (await res.json()) as Record<string, any>;
  if (!res.ok || !data.access_token) {
    throw new PublishError(
      "Your YouTube authorization expired or was revoked. Please reconnect your channel.",
      { code: "YT_REFRESH_FAILED", needsReconnect: true }
    );
  }

  const expiresIn = Number(data.expires_in || 3600);
  return {
    accessToken: data.access_token,
    expiresAt: new Date(Date.now() + expiresIn * 1000),
  };
}

export const youtubePublisher: PublisherAdapter = {
  async publishReel(
    connection: ISocialConnection,
    reel: IReel,
    job: IPublishJob
  ): Promise<PublishResult> {
    if (!reel.videoUrl || !/^https?:\/\//i.test(reel.videoUrl)) {
      throw new PublishError(
        "YouTube Shorts publishing requires a valid HTTPS video URL.",
        { code: "YT_INVALID_VIDEO_URL" }
      );
    }

    let accessToken = decryptToken(connection.encryptedAccessToken);
    let updatedAccessToken: string | undefined;
    let updatedTokenExpiresAt: Date | undefined;

    // Refresh access token if expired or close to expiring
    const isExpiring =
      connection.tokenExpiresAt &&
      connection.tokenExpiresAt.getTime() <= Date.now() + EXPIRY_BUFFER_MS;

    if (isExpiring) {
      if (!connection.encryptedRefreshToken) {
        throw new PublishError(
          "YouTube access token expired and no refresh token is stored. Please reconnect your channel.",
          { code: "YT_NO_REFRESH_TOKEN", needsReconnect: true }
        );
      }
      const refreshToken = decryptToken(connection.encryptedRefreshToken);
      const refreshed = await refreshGoogleAccessToken(refreshToken);
      accessToken = refreshed.accessToken;
      updatedAccessToken = refreshed.accessToken;
      updatedTokenExpiresAt = refreshed.expiresAt;
    }

    // Download source video bytes from storage URL
    const videoRes = await fetch(reel.videoUrl);
    if (!videoRes.ok) {
      throw new PublishError(
        `Unable to download video file from storage (HTTP ${videoRes.status}).`,
        { code: "YT_VIDEO_FETCH_FAILED", retryable: true }
      );
    }
    const videoContentType = videoRes.headers.get("content-type") || "video/mp4";
    const videoBuffer = Buffer.from(await videoRes.arrayBuffer());

    // Step 1: Initiate resumable upload session for YouTube Shorts
    const caption = job.caption || reel.title || "New Short";
    const title = caption.slice(0, 95).includes("#Shorts")
      ? caption.slice(0, 100)
      : `${caption.slice(0, 91)} #Shorts`;

    const initRes = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Length": String(videoBuffer.length),
          "X-Upload-Content-Type": videoContentType,
        },
        body: JSON.stringify({
          snippet: {
            title,
            description: `${caption}\n\n#Shorts`,
            categoryId: "22", // People & Blogs
          },
          status: {
            privacyStatus: "public",
            selfDeclaredMadeForKids: false,
          },
        }),
      }
    );

    if (initRes.status === 401) {
      throw new PublishError(
        "YouTube rejected the access token. Please reconnect your channel.",
        { code: "YT_UNAUTHORIZED", needsReconnect: true }
      );
    }

    const uploadUrl = initRes.headers.get("location");
    if (!initRes.ok || !uploadUrl) {
      const errBody = await initRes.text().catch(() => "");
      throw new PublishError(
        `Failed to initiate YouTube resumable upload (HTTP ${initRes.status}). ${errBody.slice(0, 160)}`,
        { code: "YT_INIT_FAILED" }
      );
    }

    // Step 2: Upload bytes to the resumable session URI
    job.status = "uploading";
    await job.save();

    const uploadRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": videoContentType,
        "Content-Length": String(videoBuffer.length),
      },
      body: videoBuffer,
    });

    const uploadData = (await uploadRes.json().catch(() => ({}))) as Record<string, any>;
    if (!uploadRes.ok || !uploadData.id) {
      throw new PublishError(
        uploadData?.error?.message || `YouTube upload failed (HTTP ${uploadRes.status}).`,
        { code: "YT_UPLOAD_FAILED", retryable: uploadRes.status >= 500 }
      );
    }

    const videoId = String(uploadData.id);
    return {
      externalPostId: videoId,
      externalUrl: `https://youtube.com/shorts/${videoId}`,
      updatedAccessToken,
      updatedTokenExpiresAt,
    };
  },
};
