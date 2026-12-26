import { Router, type Request, type Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { env } from "../config/env";
import { requireFirebaseAuth } from "../middleware/auth";
import { SocialConnection, type SocialPlatform } from "../models/SocialConnection";
import {
  ZernioApiError,
  checkZernioTelegramConnect,
  connectZernioBluesky,
  connectZernioTelegramDirect,
  deleteZernioAccount,
  ensureZernioProfileForUser,
  getZernioConnectUrl,
  isZernioConfigured,
  listZernioDiscordChannels,
  listZernioPinterestBoards,
  startZernioTelegramConnect,
  syncZernioConnectionsForUser,
} from "../services/zernio";
import { FREE_VIDEO_PLATFORMS, isSupportedZernioPlatform } from "../services/zernioHelpers";

const BlueskyConnectSchema = z.object({
  identifier: z.string().trim().min(3, "Enter your Bluesky handle (e.g. name.bsky.social)."),
  appPassword: z.string().trim().min(8, "Enter a valid Bluesky App Password."),
});

const TelegramCheckSchema = z.object({
  code: z.string().trim().min(3, "Missing Telegram access code."),
});

const TelegramDirectSchema = z.object({
  chatId: z.string().trim().min(2, "Enter a Telegram channel @username or numeric chat ID."),
});

function parsePlatform(raw: string): SocialPlatform | null {
  const lower = (raw || "").toLowerCase();
  return isSupportedZernioPlatform(lower) ? lower : null;
}

function handleZernioRouteError(res: Response, err: unknown, fallback: string): void {
  if (err instanceof ZernioApiError) {
    res.status(err.status >= 400 && err.status < 600 ? err.status : 502).json({
      error: err.message,
      code: err.code,
    });
    return;
  }
  const msg = err instanceof Error ? err.message : fallback;
  res.status(500).json({ error: msg });
}

export const socialRouter = Router();

/**
 * GET /api/social/platforms
 * Lists the free video/reel-capable platforms enabled via Zernio.
 */
socialRouter.get("/platforms", (_req: Request, res: Response) => {
  res.json({
    success: true,
    provider: "zernio",
    configured: isZernioConfigured(),
    platforms: FREE_VIDEO_PLATFORMS,
  });
});

/**
 * GET /api/social/connections
 * Syncs connected accounts from Zernio for this Firebase user and returns them.
 * NEVER returns tokens.
 */
socialRouter.get("/connections", requireFirebaseAuth, async (req: Request, res: Response) => {
  if (!isZernioConfigured()) {
    res.status(503).json({
      error: "Zernio is not configured on the backend. Set ZERNIO_API_KEY in backend/.env.",
      code: "ZERNIO_NOT_CONFIGURED",
    });
    return;
  }

  try {
    const userId = req.user!.uid;
    await syncZernioConnectionsForUser(userId);

    const rows = await SocialConnection.find({ userId, provider: "zernio" })
      .select(
        "_id platform platformUserId handle displayName avatarUrl accountType tokenExpiresAt scopes status verifiedAt lastError createdAt updatedAt"
      )
      .sort({ updatedAt: -1 })
      .lean();

    const connections = rows.map((row) => ({
      id: String(row._id),
      platform: row.platform,
      platformUserId: row.platformUserId,
      handle: row.handle,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      accountType: row.accountType,
      tokenExpiresAt: row.tokenExpiresAt,
      scopes: row.scopes,
      status: row.status,
      verifiedAt: row.verifiedAt,
      lastError: row.lastError,
      updatedAt: row.updatedAt,
    }));

    res.json({ success: true, connections });
    } catch (err: unknown) {
      handleZernioRouteError(res, err, "Failed to load social connections");
    }
});

/**
 * GET /api/social/connections/:connectionId/targets
 * Returns selectable sub-targets (Pinterest boards / Discord channels) for a connected account.
 */
socialRouter.get(
  "/connections/:connectionId/targets",
  requireFirebaseAuth,
  async (req: Request, res: Response) => {
    const { connectionId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(connectionId)) {
      res.status(400).json({ error: "Invalid connectionId" });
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
      const userId = req.user!.uid;
      const conn = await SocialConnection.findOne({ _id: connectionId, userId, provider: "zernio" })
        .select("platform zernioAccountId status")
        .lean();

      if (!conn || !conn.zernioAccountId) {
        res.status(404).json({ error: "Social connection not found." });
        return;
      }

      if (conn.platform === "pinterest") {
        const targets = await listZernioPinterestBoards(conn.zernioAccountId);
        res.json({ success: true, kind: "board", targets });
        return;
      }
      if (conn.platform === "discord") {
        const targets = await listZernioDiscordChannels(conn.zernioAccountId);
        res.json({ success: true, kind: "channel", targets });
        return;
      }

      res.json({ success: true, kind: null, targets: [] });
    } catch (err: unknown) {
      handleZernioRouteError(res, err, "Failed to load platform targets");
    }
  }
);

/**
 * POST /api/social/bluesky/connect/credentials
 * Connects a Bluesky account via handle + App Password on Zernio.
 */
socialRouter.post(
  "/bluesky/connect/credentials",
  requireFirebaseAuth,
  async (req: Request, res: Response) => {
    const parsed = BlueskyConnectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid Bluesky credentials." });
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
      const userId = req.user!.uid;
      const profileId = await ensureZernioProfileForUser(userId, req.user?.email);
      await connectZernioBluesky({
        profileId,
        identifier: parsed.data.identifier,
        appPassword: parsed.data.appPassword,
      });
      await syncZernioConnectionsForUser(userId);
      res.json({ success: true, platform: "bluesky" });
    } catch (err: unknown) {
      handleZernioRouteError(res, err, "Failed to connect Bluesky account");
    }
  }
);

/**
 * POST /api/social/telegram/connect/check
 * Polls pending Telegram bot access-code connection status and syncs on completion.
 */
socialRouter.post(
  "/telegram/connect/check",
  requireFirebaseAuth,
  async (req: Request, res: Response) => {
    const parsed = TelegramCheckSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Missing access code." });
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
      const result = await checkZernioTelegramConnect(parsed.data.code);
      if (result.status === "connected") {
        await syncZernioConnectionsForUser(req.user!.uid);
      }
      res.json({ success: true, ...result });
    } catch (err: unknown) {
      handleZernioRouteError(res, err, "Failed to check Telegram connection status");
    }
  }
);

/**
 * POST /api/social/telegram/connect/direct
 * Connects a Telegram channel/group directly when Zernio's bot is already an admin.
 */
socialRouter.post(
  "/telegram/connect/direct",
  requireFirebaseAuth,
  async (req: Request, res: Response) => {
    const parsed = TelegramDirectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid Telegram chat ID." });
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
      const userId = req.user!.uid;
      const profileId = await ensureZernioProfileForUser(userId, req.user?.email);
      await connectZernioTelegramDirect({ profileId, chatId: parsed.data.chatId });
      await syncZernioConnectionsForUser(userId);
      res.json({ success: true, platform: "telegram" });
    } catch (err: unknown) {
      handleZernioRouteError(res, err, "Failed to connect Telegram channel");
    }
  }
);

/**
 * POST /api/social/:platform/connect/start
 * Ensures a 1:1 Zernio profile exists for req.user.uid and returns a Zernio OAuth URL.
 */
socialRouter.post(
  "/:platform/connect/start",
  requireFirebaseAuth,
  async (req: Request, res: Response) => {
    const platform = parsePlatform(req.params.platform);
    if (!platform) {
      res.status(400).json({ error: `Unsupported platform: ${req.params.platform}` });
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
      const userId = req.user!.uid;
      const profileId = await ensureZernioProfileForUser(userId, req.user?.email);

      if (platform === "bluesky") {
        res.json({
          success: true,
          platform,
          mode: "credentials",
          message: "Use POST /api/social/bluesky/connect/credentials with handle and App Password.",
        });
        return;
      }

      if (platform === "telegram") {
        const tg = await startZernioTelegramConnect(profileId);
        res.json({
          success: true,
          platform,
          mode: "telegram",
          ...tg,
        });
        return;
      }

      // If user has an expired Zernio connection for this platform, pass reconnectAccountId
      const bodyReconnectId =
        typeof req.body?.reconnectAccountId === "string" ? req.body.reconnectAccountId : null;
      let reconnectAccountId = bodyReconnectId;
      if (!reconnectAccountId) {
        const expired = await SocialConnection.findOne({
          userId,
          provider: "zernio",
          platform,
          status: "expired",
        })
          .select("zernioAccountId")
          .lean();
        if (expired?.zernioAccountId) {
          reconnectAccountId = expired.zernioAccountId;
        }
      }

      const redirectUrl = `${env.frontendUrl}/settings/connections?zernio=1&platform=${encodeURIComponent(
        platform
      )}`;

      const authUrl = await getZernioConnectUrl({
        platform,
        profileId,
        redirectUrl,
        reconnectAccountId,
      });

      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
      res.json({
        success: true,
        platform,
        mode: "oauth",
        authUrl,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (err: unknown) {
      handleZernioRouteError(res, err, "Failed to start Zernio OAuth flow");
    }
  }
);

/**
 * GET /api/social/:platform/callback
 * Pass-through redirect helper for any callbacks directed at the backend URL.
 */
socialRouter.get("/:platform/callback", (req: Request, res: Response) => {
  const platform = parsePlatform(req.params.platform);
  const redirectBase = `${env.frontendUrl}/settings/connections`;

  const providerError = typeof req.query.error === "string" ? req.query.error : "";
  if (providerError) {
    const detail =
      typeof req.query.error_description === "string"
        ? req.query.error_description
        : providerError;
    res.redirect(
      `${redirectBase}?platform=${encodeURIComponent(platform || req.params.platform)}&error=${encodeURIComponent(detail)}`
    );
    return;
  }

  if (!platform) {
    res.redirect(`${redirectBase}?error=${encodeURIComponent("Unsupported platform")}`);
    return;
  }

  res.redirect(`${redirectBase}?connected=${encodeURIComponent(platform)}`);
});

/**
 * DELETE /api/social/:connectionId
 * Disconnects the account in Zernio and marks the local SocialConnection as revoked.
 */
socialRouter.delete("/:connectionId", requireFirebaseAuth, async (req: Request, res: Response) => {
  const { connectionId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(connectionId)) {
    res.status(400).json({ error: "Invalid connectionId" });
    return;
  }

  try {
    const userId = req.user!.uid;
    const existing = await SocialConnection.findOne({ _id: connectionId, userId })
      .select("_id platform handle status provider zernioAccountId")
      .lean();

    if (!existing) {
      res.status(404).json({ error: "Social connection not found" });
      return;
    }

    if (existing.provider === "zernio" && existing.zernioAccountId && isZernioConfigured()) {
      await deleteZernioAccount(existing.zernioAccountId);
    }

    const updated = await SocialConnection.findOneAndUpdate(
      { _id: connectionId, userId },
      {
        $set: {
          status: "revoked",
          encryptedAccessToken: "",
          encryptedRefreshToken: null,
          tokenExpiresAt: null,
          lastError: "Disconnected by user",
        },
      },
      { new: true }
    ).select("_id platform handle status");

    res.json({
      success: true,
      connection: {
        id: String(updated!._id),
        platform: updated!.platform,
        handle: updated!.handle,
        status: updated!.status,
      },
    });
  } catch (err: unknown) {
    if (err instanceof ZernioApiError) {
      res.status(err.status >= 400 && err.status < 600 ? err.status : 502).json({
        error: err.message,
        code: err.code,
      });
      return;
    }
    const msg = err instanceof Error ? err.message : "Failed to disconnect account";
    res.status(500).json({ error: msg });
  }
});
