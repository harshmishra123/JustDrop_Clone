import { Router, type Request, type Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireFirebaseAuth } from "../middleware/auth";
import { SocialConnection } from "../models/SocialConnection";
import { PublishJob, type IPublishJob } from "../models/PublishJob";
import { Reel } from "../models/Reel";
import { planIdempotentJobs } from "../services/idempotency";
import { enqueuePublishJobs } from "../services/publishQueue";
import {
  ZernioApiError,
  getZernioPostStatus,
  isZernioConfigured,
  presignZernioMedia,
} from "../services/zernio";
import { validatePublicVideoUrl } from "../services/zernioHelpers";

const PresignMediaSchema = z.object({
  filename: z.string().trim().min(1, "filename is required").max(180),
  contentType: z
    .string()
    .trim()
    .refine((val) => val.startsWith("video/"), "Only video MIME types are allowed for reel uploads."),
  size: z.number().int().positive().max(5 * 1024 * 1024 * 1024).optional(),
});

const PlatformOptionSchema = z.object({
  title: z.string().max(120).optional(),
  boardId: z.string().max(128).optional(),
  channelId: z.string().max(128).optional(),
  privacyLevel: z.string().max(64).optional(),
});

const PublishRequestSchema = z.object({
  connectionIds: z.array(z.string().min(1)).min(1, "Select at least one connected account"),
  caption: z.string().max(2200).optional(),
  idempotencyKey: z.string().min(8, "idempotencyKey must be at least 8 characters").max(128),
  videoUrl: z.string().url("videoUrl must be a valid public URL").optional(),
  title: z.string().max(120).optional(),
  duration: z.string().max(32).optional(),
  platformOptions: z.record(z.string(), PlatformOptionSchema).optional(),
});

export const reelsRouter = Router();

/**
 * POST /api/reels/media/presign
 * Returns a Zernio presigned upload URL so browser-stored videos can be uploaded
 * directly to Zernio media storage (free, up to 5 GB) before publishing.
 */
reelsRouter.post("/media/presign", requireFirebaseAuth, async (req: Request, res: Response) => {
  const parsed = PresignMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "Invalid media presign request.",
    });
    return;
  }

  if (!isZernioConfigured()) {
    res.status(503).json({
      error: "Zernio is not configured on the backend. Set ZERNIO_API_KEY in backend/.env.",
      code: "ZERNIO_NOT_CONFIGURED",
    });
    return;
  }

  try {
    const presigned = await presignZernioMedia(parsed.data);
    res.json({ success: true, ...presigned });
  } catch (err: unknown) {
    if (err instanceof ZernioApiError) {
      res.status(err.status >= 400 && err.status < 600 ? err.status : 502).json({
        error: err.message,
        code: err.code,
      });
      return;
    }
    const msg = err instanceof Error ? err.message : "Failed to prepare Zernio media upload.";
    res.status(500).json({ error: msg });
  }
});

/**
 * POST /api/reels/:id/publish
 * Accepts `{ connectionIds, caption?, idempotencyKey }`.
 * Creates one idempotent PublishJob per verified SocialConnection owned by req.user.uid
 * and triggers async publishing via the provider adapters.
 */
reelsRouter.post("/:id/publish", requireFirebaseAuth, async (req: Request, res: Response) => {
  const reelId = req.params.id;
  const userId = req.user!.uid;

  const parsed = PublishRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "Invalid publish payload",
      issues: parsed.error.issues,
    });
    return;
  }

  const {
    connectionIds,
    caption = "",
    idempotencyKey,
    videoUrl,
    title,
    duration,
    platformOptions = {},
  } = parsed.data;

  // Validate ObjectId format for all requested connectionIds
  const validIds = connectionIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
  if (validIds.length !== connectionIds.length) {
    res.status(400).json({ error: "One or more connectionIds are invalid." });
    return;
  }

  try {
    // Resolve reel: either an existing MongoDB Reel ObjectId OR a client/IndexedDB reel ID
    // accompanied by a public videoUrl (e.g. uploaded via Zernio /api/reels/media/presign).
    let canonicalReelId = reelId;
    if (mongoose.Types.ObjectId.isValid(reelId)) {
      const reel = await Reel.findOne({ _id: reelId, userId }).select("_id videoUrl title");
      if (!reel) {
        res.status(404).json({ error: "Reel not found for this user." });
        return;
      }
      if (videoUrl) {
        const urlCheck = validatePublicVideoUrl(videoUrl);
        if (!urlCheck.valid) {
          res.status(400).json({ error: urlCheck.message, code: urlCheck.code });
          return;
        }
        reel.videoUrl = videoUrl;
        if (title?.trim()) reel.title = title.trim();
        await reel.save();
      }
      canonicalReelId = String(reel._id);
    } else {
      let existingLocal = await Reel.findOne({ userId, clientReelId: reelId });
      if (!existingLocal && !videoUrl) {
        res.status(400).json({
          error:
            "Upload your video first so Zernio receives a public media URL before publishing.",
          code: "VIDEO_URL_REQUIRED",
        });
        return;
      }
      if (videoUrl) {
        const urlCheck = validatePublicVideoUrl(videoUrl);
        if (!urlCheck.valid) {
          res.status(400).json({ error: urlCheck.message, code: urlCheck.code });
          return;
        }
        existingLocal = await Reel.findOneAndUpdate(
          { userId, clientReelId: reelId },
          {
            $set: {
              videoUrl,
              title: title?.trim() || existingLocal?.title || "Untitled reel",
              duration: duration?.trim() || existingLocal?.duration || "0:30",
              status: "ready",
            },
          },
          { upsert: true, new: true }
        );
      }
      canonicalReelId = String(existingLocal!._id);
    }

    // Verify all connections belong to this user
    const connections = await SocialConnection.find({
      _id: { $in: validIds },
      userId,
    })
      .select("_id platform handle status")
      .lean();

    if (connections.length !== new Set(validIds).size) {
      res.status(403).json({
        error: "One or more selected accounts do not belong to your profile.",
      });
      return;
    }

    const inactive = connections.filter((c) => c.status !== "connected");
    if (inactive.length > 0) {
      res.status(409).json({
        error: `Reconnect expired/revoked accounts before publishing: ${inactive
          .map((c) => `${c.platform} (${c.handle})`)
          .join(", ")}`,
        code: "NEEDS_RECONNECT",
      });
      return;
    }

    // Check existing jobs for idempotency
    const existingRows = await PublishJob.find({
      userId,
      reelId: canonicalReelId,
      connectionId: { $in: validIds },
      idempotencyKey,
    }).lean();

    const plan = planIdempotentJobs(
      connections.map((c) => ({
        userId,
        reelId: canonicalReelId,
        connectionId: String(c._id),
        platform: c.platform,
        caption,
        idempotencyKey,
      })),
      existingRows.map((row) => ({
        id: String(row._id),
        userId: row.userId,
        reelId: row.reelId,
        connectionId: String(row.connectionId),
        platform: row.platform,
        caption: row.caption,
        idempotencyKey: row.idempotencyKey,
        status: row.status,
      }))
    );

    let createdJobs: IPublishJob[] = [];
    if (plan.toCreate.length > 0) {
      createdJobs = await PublishJob.insertMany(
        plan.toCreate.map((target) => {
          const perConn = platformOptions[target.connectionId];
          const mergedOptions =
            perConn || title?.trim()
              ? { ...(title?.trim() ? { title: title.trim() } : {}), ...(perConn || {}) }
              : null;
          return {
            ...target,
            connectionId: new mongoose.Types.ObjectId(target.connectionId),
            platformOptions: mergedOptions,
            status: "queued",
            attempts: 0,
          };
        })
      );
      enqueuePublishJobs(createdJobs);
    }

    const allJobs = await PublishJob.find({
      userId,
      reelId: canonicalReelId,
      connectionId: { $in: validIds },
      idempotencyKey,
    })
      .sort({ createdAt: -1 })
      .lean();

    res.status(202).json({
      success: true,
      idempotentReplay: createdJobs.length === 0,
      jobs: allJobs.map((j) => ({
        id: String(j._id),
        reelId: j.reelId,
        connectionId: String(j.connectionId),
        platform: j.platform,
        status: j.status,
        externalPostId: j.externalPostId,
        externalUrl: j.externalUrl,
        errorCode: j.errorCode,
        errorMessage: j.errorMessage,
        attempts: j.attempts,
        updatedAt: j.updatedAt,
      })),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to queue publish jobs";
    res.status(500).json({ error: msg });
  }
});

/**
 * GET /api/reels/:id/publish-status
 * Polls PublishJob statuses and external URLs for the specified reel owned by req.user.uid.
 */
reelsRouter.get("/:id/publish-status", requireFirebaseAuth, async (req: Request, res: Response) => {
  const reelId = req.params.id;
  const userId = req.user!.uid;

  try {
    let resolvedReelId = reelId;
    if (!mongoose.Types.ObjectId.isValid(reelId)) {
      const localReel = (await Reel.findOne({ userId, clientReelId: reelId })
        .select("_id")
        .lean()) as { _id: unknown } | null;
      if (!localReel) {
        res.json({ success: true, jobs: [] });
        return;
      }
      resolvedReelId = String(localReel._id);
    }

    const jobs = await PublishJob.find({ userId, reelId: resolvedReelId })
      .sort({ createdAt: -1 })
      .populate("connectionId", "handle displayName platform status provider")
      .lean();

    // Refresh any in-flight Zernio jobs before returning status
    if (isZernioConfigured()) {
      for (const j of jobs as Array<Record<string, any>>) {
        const conn =
          j.connectionId && typeof j.connectionId === "object" ? j.connectionId : null;
        if (conn?.provider === "zernio" && j.status === "processing" && j.externalPostId) {
          try {
            const live = await getZernioPostStatus(String(j.externalPostId), j.platform);
            if (live.status !== "processing") {
              await PublishJob.findByIdAndUpdate(j._id, {
                $set: {
                  status: live.status,
                  externalUrl: live.externalUrl,
                  errorMessage: live.errorMessage,
                  errorCode: live.status === "failed" ? "ZERNIO_PUBLISH_FAILED" : null,
                },
              });
              j.status = live.status;
              j.externalUrl = live.externalUrl;
              j.errorMessage = live.errorMessage;
              j.errorCode = live.status === "failed" ? "ZERNIO_PUBLISH_FAILED" : null;
            }
          } catch {
            // Best-effort live refresh — keep existing DB status on transient Zernio error
          }
        }
      }
    }

    res.json({
      success: true,
      jobs: jobs.map((j: Record<string, any>) => {
        const conn =
          j.connectionId && typeof j.connectionId === "object" ? j.connectionId : null;
        return {
          id: String(j._id),
          reelId: j.reelId,
          connectionId: conn ? String(conn._id) : String(j.connectionId),
          handle: conn?.handle || "",
          displayName: conn?.displayName || "",
          platform: j.platform,
          status: j.status,
          externalPostId: j.externalPostId,
          externalUrl: j.externalUrl,
          errorCode: j.errorCode,
          errorMessage: j.errorMessage,
          attempts: j.attempts,
          updatedAt: j.updatedAt,
        };
      }),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to fetch publish status";
    res.status(500).json({ error: msg });
  }
});
