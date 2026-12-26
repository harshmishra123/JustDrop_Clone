import { encryptToken } from "../utils/crypto";
import { SocialConnection } from "../models/SocialConnection";
import { PublishJob, type IPublishJob } from "../models/PublishJob";
import { Reel } from "../models/Reel";
import { getPublisherAdapter } from "./publishers";
import { PublishError } from "./publishers/types";
import { publishViaZernio } from "./zernio";
import type { ZernioPlatformOptions } from "./zernioHelpers";

/**
 * Executes a single PublishJob asynchronously against its provider adapter.
 * Re-encrypts refreshed access tokens and flags expired/revoked connections cleanly.
 */
async function processPublishJob(jobId: string): Promise<void> {
  const job = await PublishJob.findById(jobId);
  if (!job || job.status === "published") return;

  job.status = "uploading";
  job.attempts = (job.attempts || 0) + 1;
  job.errorCode = null;
  job.errorMessage = null;
  await job.save();

  const connection = await SocialConnection.findById(job.connectionId).select(
    "+encryptedAccessToken +encryptedRefreshToken"
  );
  if (!connection || connection.userId !== job.userId) {
    job.status = "needs_reconnect";
    job.errorCode = "CONNECTION_NOT_FOUND";
    job.errorMessage = "This social account is no longer connected.";
    await job.save();
    return;
  }

  if (connection.status !== "connected") {
    job.status = "needs_reconnect";
    job.errorCode = `CONNECTION_${connection.status.toUpperCase()}`;
    job.errorMessage = `Account status is ${connection.status}. Please reconnect before publishing.`;
    await job.save();
    return;
  }

  const reel = await Reel.findById(job.reelId);
  if (!reel || reel.userId !== job.userId) {
    job.status = "failed";
    job.errorCode = "REEL_NOT_FOUND";
    job.errorMessage = "Reel not found or does not belong to this user.";
    await job.save();
    return;
  }

  try {
    if (connection.provider === "zernio") {
      if (!connection.zernioAccountId) {
        throw new PublishError("Missing Zernio account ID. Please reconnect this account.", {
          code: "ZERNIO_ACCOUNT_MISSING",
          needsReconnect: true,
        });
      }

      const platformOptions =
        job.platformOptions && typeof job.platformOptions === "object"
          ? (job.platformOptions as ZernioPlatformOptions)
          : undefined;

      const result = await publishViaZernio({
        accountId: connection.zernioAccountId,
        platform: job.platform,
        videoUrl: reel.videoUrl,
        caption: job.caption || "",
        platformOptions: {
          title: reel.title,
          ...platformOptions,
        },
      });

      job.status = result.status;
      job.externalPostId = result.externalPostId || null;
      job.externalUrl = result.externalUrl;
      job.errorCode = null;
      job.errorMessage = null;
      await job.save();
      return;
    }

    const adapter = getPublisherAdapter(job.platform);
    const result = await adapter.publishReel(connection, reel, job);

    // Persist refreshed access token encrypted (e.g., YouTube token rotation)
    if (result.updatedAccessToken) {
      connection.encryptedAccessToken = encryptToken(result.updatedAccessToken);
      if (result.updatedTokenExpiresAt) {
        connection.tokenExpiresAt = result.updatedTokenExpiresAt;
      }
      connection.lastError = null;
      await connection.save();
    }

    job.status = "published";
    job.externalPostId = result.externalPostId;
    job.externalUrl = result.externalUrl;
    job.errorCode = null;
    job.errorMessage = null;
    await job.save();
  } catch (err: unknown) {
    if (err instanceof PublishError) {
      job.status = err.needsReconnect ? "needs_reconnect" : "failed";
      job.errorCode = err.code;
      job.errorMessage = err.message;
      await job.save();

      if (err.needsReconnect) {
        connection.status = "expired";
        connection.lastError = err.message;
        await connection.save();
      }
      return;
    }

    const message = err instanceof Error ? err.message : "Unexpected publishing error";
    job.status = "failed";
    job.errorCode = "INTERNAL_ERROR";
    job.errorMessage = message;
    await job.save();
  }
}

export function enqueuePublishJobs(jobs: IPublishJob[]): void {
  for (const job of jobs) {
    const jobId = String(job._id);
    setImmediate(() => {
      processPublishJob(jobId).catch((err) => {
        console.error(`[publishQueue] Unhandled error processing job ${jobId}:`, err);
      });
    });
  }
}
