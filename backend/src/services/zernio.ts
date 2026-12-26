import Zernio, { ZernioV2Error } from "@zernio/node";
import { env } from "../config/env";
import { SocialConnection, type SocialPlatform } from "../models/SocialConnection";
import { ZernioProfile } from "../models/ZernioProfile";
import { PublishError } from "./publishers/types";
import {
  type ZernioPlatformOptions,
  buildPlatformSpecificData,
  isSupportedZernioPlatform,
  normalizeZernioHandle,
  validatePublicVideoUrl,
} from "./zernioHelpers";

export function isZernioConfigured(): boolean {
  return Boolean(env.zernioApiKey && env.zernioApiKey.trim().length > 0);
}

export class ZernioApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly retryable?: boolean;

  constructor(message: string, status: number, code?: string, retryable?: boolean) {
    super(message);
    this.name = "ZernioApiError";
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export interface ZernioAccount {
  accountId: string;
  platform: SocialPlatform;
  platformUserId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  accountType: string;
  isActive: boolean;
  tokenExpiresAt: Date | null;
  scopes: string[];
}

export interface ZernioPublishResult {
  externalPostId: string;
  externalUrl: string | null;
  status: "published" | "processing";
}

export interface ZernioPresignResult {
  uploadUrl: string;
  publicUrl: string;
  key: string;
  expiresIn: number;
}

export interface ZernioTargetOption {
  id: string;
  name: string;
  kind: "board" | "channel";
  meta?: string;
}

export interface ZernioTelegramStartResult {
  connectionId: string;
  accessCode: string;
  botUsername: string;
  instructions: string;
  expiresAt: string | null;
  expiresIn: number | null;
}

export interface ZernioTelegramStatusResult {
  status: "pending" | "connected" | "expired";
  expiresAt: string | null;
  expiresIn: number | null;
}

let cachedClient: Zernio | null = null;
let cachedKey = "";

function getZernioClient(): Zernio {
  if (!isZernioConfigured()) {
    throw new ZernioApiError(
      "Zernio is not configured on the backend. Set ZERNIO_API_KEY in backend/.env.",
      503,
      "ZERNIO_NOT_CONFIGURED"
    );
  }
  const key = env.zernioApiKey.trim();
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new Zernio({ apiKey: key });
    cachedKey = key;
  }
  return cachedClient;
}

function wrapZernioError(err: unknown, fallbackMessage: string): ZernioApiError {
  if (err instanceof ZernioApiError) return err;
  if (err instanceof ZernioV2Error) {
    return new ZernioApiError(
      err.message || fallbackMessage,
      err.status || 502,
      err.code,
      err.retryable
    );
  }
  const anyErr = err as { message?: string; status?: number; code?: string; retryable?: boolean };
  if (anyErr && typeof anyErr.status === "number") {
    return new ZernioApiError(
      anyErr.message || fallbackMessage,
      anyErr.status,
      anyErr.code,
      anyErr.retryable
    );
  }
  const msg = err instanceof Error ? err.message : fallbackMessage;
  return new ZernioApiError(msg, 502, "ZERNIO_ERROR");
}

function normalizeAccount(raw: Record<string, any>): ZernioAccount | null {
  const rawPlatform = String(raw.platform || "").toLowerCase();
  if (!isSupportedZernioPlatform(rawPlatform)) return null;
  const platform: SocialPlatform = rawPlatform;

  const accountId = String(raw.id || raw._id || "");
  if (!accountId) return null;

  const status = String(raw.status || "").toLowerCase();
  const isActive =
    typeof raw.isActive === "boolean"
      ? raw.isActive
      : status !== "expired" && status !== "disconnected" && status !== "revoked";

  return {
    accountId,
    platform,
    platformUserId: String(raw.platformUserId || accountId),
    handle: normalizeZernioHandle(platform, {
      username: raw.username,
      handle: raw.handle,
      displayName: raw.displayName,
      name: raw.name,
    }),
    displayName: String(raw.displayName || raw.name || raw.username || "").trim(),
    avatarUrl: String(raw.profilePicture || raw.avatarUrl || "").trim(),
    accountType: String(raw.accountType || "zernio").trim(),
    isActive,
    tokenExpiresAt: raw.tokenExpiresAt ? new Date(raw.tokenExpiresAt) : null,
    scopes: Array.isArray(raw.scopes) ? raw.scopes.map(String) : [],
  };
}

/**
 * Ensures there is a 1:1 Zernio v2 profile for this Firebase user.
 * Uses `externalId = userId` so profiles can be safely re-linked if the DB is reset.
 */
export async function ensureZernioProfileForUser(
  userId: string,
  displayHint?: string
): Promise<string> {
  const existing = await ZernioProfile.findOne({ userId }).lean();
  if (existing?.zernioProfileId) {
    return existing.zernioProfileId;
  }

  const zernio = getZernioClient();
  try {
    const listRes = (await zernio.v2.profiles.listProfiles({
      query: { limit: 100 },
    })) as unknown as { data?: Array<Record<string, any>> };

    const profiles = Array.isArray(listRes?.data) ? listRes.data : [];
    const matched = profiles.find((p) => p.externalId === userId);
    if (matched?.id) {
      const matchedId = String(matched.id);
      await ZernioProfile.findOneAndUpdate(
        { userId },
        {
          $set: {
            zernioProfileId: matchedId,
            name: String(matched.name || displayHint || `JustDrop ${userId.slice(0, 8)}`),
          },
        },
        { upsert: true, new: true }
      );
      return matchedId;
    }

    const profileName = (displayHint || `JustDrop ${userId.slice(0, 8)}`).slice(0, 100);
    const created = (await zernio.v2.profiles.createProfile({
      body: {
        name: profileName,
        externalId: userId,
      },
    })) as unknown as Record<string, any>;

    const createdId = String(created?.id || "");
    if (!createdId) {
      throw new ZernioApiError(
        "Zernio created a profile but did not return a profile ID.",
        502,
        "ZERNIO_INVALID_PROFILE_RESPONSE"
      );
    }

    await ZernioProfile.findOneAndUpdate(
      { userId },
      { $set: { zernioProfileId: createdId, name: String(created.name || profileName) } },
      { upsert: true, new: true }
    );

    return createdId;
  } catch (err) {
    throw wrapZernioError(err, "Failed to ensure Zernio v2 profile.");
  }
}

/**
 * Starts a Zernio API v2 OAuth connection (`POST /v2/connections`).
 */
export async function getZernioConnectUrl(params: {
  platform: SocialPlatform;
  profileId: string;
  redirectUrl: string;
  reconnectAccountId?: string | null;
}): Promise<string> {
  const zernio = getZernioClient();
  try {
    const started = (await zernio.v2.connections.createConnection({
      body: {
        platform: params.platform,
        profileId: params.profileId,
        redirectUrl: params.redirectUrl,
        ...(params.reconnectAccountId ? { reconnectAccountId: params.reconnectAccountId } : {}),
      } as any,
    })) as unknown as Record<string, any>;

    const authUrl = typeof started?.authUrl === "string" ? started.authUrl : "";
    if (!authUrl) {
      throw new ZernioApiError(
        `Zernio v2 did not return an authorization URL for ${params.platform}.`,
        502,
        "ZERNIO_MISSING_AUTH_URL"
      );
    }
    return authUrl;
  } catch (err) {
    throw wrapZernioError(err, `Failed to start Zernio v2 connection for ${params.platform}.`);
  }
}

/**
 * Connects a Bluesky account via Zernio v2 (`POST /v2/connections`).
 */
export async function connectZernioBluesky(params: {
  profileId: string;
  identifier: string;
  appPassword: string;
}): Promise<void> {
  const zernio = getZernioClient();
  try {
    await zernio.v2.connections.createConnection({
      body: {
        platform: "bluesky",
        profileId: params.profileId,
        identifier: params.identifier.trim(),
        appPassword: params.appPassword.trim(),
      } as any,
    });
  } catch (err) {
    throw wrapZernioError(err, "Failed to connect Bluesky via Zernio v2.");
  }
}

/**
 * Starts Telegram bot access-code flow via Zernio v2 (`POST /v2/connections`).
 */
export async function startZernioTelegramConnect(
  profileId: string
): Promise<ZernioTelegramStartResult> {
  const zernio = getZernioClient();
  try {
    const res = (await zernio.v2.connections.createConnection({
      body: {
        platform: "telegram",
        profileId,
      } as any,
    })) as unknown as Record<string, any>;

    const accessCode = String(res?.accessCode || res?.code || "");
    const connectionId = String(res?.id || "");
    if (!accessCode) {
      throw new ZernioApiError(
        "Zernio v2 did not return a Telegram access code.",
        502,
        "ZERNIO_MISSING_TELEGRAM_CODE"
      );
    }
    const botUsername = String(res?.botUsername || res?.bot || "@LateScheduleBot");
    const formattedBot = botUsername.startsWith("@") ? botUsername : `@${botUsername}`;
    const instructions =
      typeof res?.instructions === "string" && res.instructions.trim()
        ? res.instructions.trim()
        : `Add ${formattedBot} as an admin to your Telegram channel or group, then send the access code below in a private message to ${formattedBot}.`;

    return {
      connectionId,
      accessCode,
      botUsername: formattedBot,
      instructions,
      expiresAt: typeof res?.expiresAt === "string" ? res.expiresAt : null,
      expiresIn: typeof res?.expiresIn === "number" ? res.expiresIn : null,
    };
  } catch (err) {
    throw wrapZernioError(err, "Failed to start Telegram connection via Zernio v2.");
  }
}

/**
 * Checks a pending Telegram connection status via Zernio v2 (`GET /v2/connections/{connectionId}`).
 */
export async function checkZernioTelegramConnect(
  codeOrConnectionId: string
): Promise<ZernioTelegramStatusResult> {
  const zernio = getZernioClient();
  try {
    const res = (await zernio.v2.connections.getConnection({
      path: { connectionId: codeOrConnectionId.trim() },
    })) as unknown as Record<string, any>;

    const rawStatus = String(res?.status || "pending").toLowerCase();
    const status: ZernioTelegramStatusResult["status"] =
      rawStatus === "connected"
        ? "connected"
        : rawStatus === "expired" || rawStatus === "failed"
          ? "expired"
          : "pending";
    return {
      status,
      expiresAt: typeof res?.expiresAt === "string" ? res.expiresAt : null,
      expiresIn: typeof res?.expiresIn === "number" ? res.expiresIn : null,
    };
  } catch (err) {
    throw wrapZernioError(err, "Failed to check Telegram connection status via Zernio v2.");
  }
}

/**
 * Directly connects a Telegram channel/group where Zernio's bot is already an admin.
 */
export async function connectZernioTelegramDirect(params: {
  profileId: string;
  chatId: string;
}): Promise<void> {
  const zernio = getZernioClient();
  try {
    await zernio.v2.connections.createConnection({
      body: {
        platform: "telegram",
        profileId: params.profileId,
        chatId: params.chatId.trim(),
      } as any,
    });
  } catch (err) {
    throw wrapZernioError(err, "Failed to connect Telegram channel via Zernio v2.");
  }
}

/**
 * Lists connected accounts for a given Zernio profile via API v2 (`GET /v2/accounts`).
 */
export async function listZernioAccounts(profileId: string): Promise<ZernioAccount[]> {
  const zernio = getZernioClient();
  try {
    const res = (await zernio.v2.accounts.listAccounts({
      query: { profileId, limit: 100 },
    })) as unknown as { data?: Array<Record<string, any>> };

    const rawList = Array.isArray(res?.data) ? res.data : [];
    return rawList.map(normalizeAccount).filter((a): a is ZernioAccount => a !== null);
  } catch (err) {
    throw wrapZernioError(err, "Failed to list Zernio v2 accounts.");
  }
}

/**
 * Disconnects an account in Zernio v2 (`DELETE /v2/accounts/{accountId}`). Treats 404 as already removed.
 */
export async function deleteZernioAccount(accountId: string): Promise<void> {
  const zernio = getZernioClient();
  try {
    await zernio.v2.accounts.deleteAccount({
      path: { accountId },
    });
  } catch (err) {
    const wrapped = wrapZernioError(err, "Failed to disconnect Zernio v2 account.");
    if (wrapped.status === 404) return;
    throw wrapped;
  }
}

/**
 * Syncs Zernio's live account list into MongoDB SocialConnection rows.
 */
export async function syncZernioConnectionsForUser(userId: string): Promise<void> {
  const profile = await ZernioProfile.findOne({ userId }).lean();
  if (!profile?.zernioProfileId) {
    return;
  }

  const remoteAccounts = await listZernioAccounts(profile.zernioProfileId);
  const seenAccountIds = new Set<string>();

  for (const acct of remoteAccounts) {
    seenAccountIds.add(acct.accountId);
    await SocialConnection.findOneAndUpdate(
      {
        userId,
        platform: acct.platform,
        platformUserId: acct.platformUserId,
      },
      {
        $set: {
          provider: "zernio",
          zernioAccountId: acct.accountId,
          zernioProfileId: profile.zernioProfileId,
          handle: acct.handle,
          displayName: acct.displayName,
          avatarUrl: acct.avatarUrl,
          accountType: acct.accountType,
          tokenExpiresAt: acct.tokenExpiresAt,
          scopes: acct.scopes,
          status: acct.isActive ? "connected" : "expired",
          verifiedAt: new Date(),
          lastError: acct.isActive
            ? null
            : "Authorization expired in Zernio. Reconnect this account.",
        },
      },
      { upsert: true, new: true }
    );
  }

  const existingZernio = await SocialConnection.find({
    userId,
    provider: "zernio",
    status: { $ne: "revoked" },
  })
    .select("_id zernioAccountId")
    .lean();

  const revokedIds = existingZernio
    .filter((row) => !row.zernioAccountId || !seenAccountIds.has(row.zernioAccountId))
    .map((row) => row._id);

  if (revokedIds.length > 0) {
    await SocialConnection.updateMany(
      { _id: { $in: revokedIds } },
      {
        $set: {
          status: "revoked",
          lastError: "Account disconnected in Zernio.",
        },
      }
    );
  }
}

async function listDestinations(
  accountId: string,
  kind: "board" | "channel"
): Promise<ZernioTargetOption[]> {
  const zernio = getZernioClient();
  try {
    const res = (await zernio.v2.accounts.listAccountDestinations({
      path: { accountId },
      query: { limit: 100 },
    })) as unknown as { data?: Array<Record<string, any>> };

    const list = Array.isArray(res?.data) ? res.data : [];
    return list
      .map((item): ZernioTargetOption | null => {
        const id = String(item.id || item.boardId || item.channelId || "");
        if (!id) return null;
        const rawName = String(item.name || item.title || id);
        return {
          id,
          name: kind === "channel" && !rawName.startsWith("#") ? `#${rawName}` : rawName,
          kind,
          meta: typeof item.privacy === "string" ? item.privacy : typeof item.type === "string" ? item.type : undefined,
        };
      })
      .filter((item): item is ZernioTargetOption => item !== null);
  } catch (err) {
    throw wrapZernioError(err, `Failed to list ${kind}s from Zernio v2.`);
  }
}

export function listZernioPinterestBoards(accountId: string): Promise<ZernioTargetOption[]> {
  return listDestinations(accountId, "board");
}

export function listZernioDiscordChannels(accountId: string): Promise<ZernioTargetOption[]> {
  return listDestinations(accountId, "channel");
}

/**
 * Creates a presigned media upload URL via Zernio API v2 (`POST /v2/media/uploads`).
 */
export async function presignZernioMedia(params: {
  filename: string;
  contentType: string;
  size?: number;
}): Promise<ZernioPresignResult> {
  const zernio = getZernioClient();
  try {
    const res = (await zernio.v2.media.createMediaUpload({
      body: {
        filename: params.filename,
        contentType: params.contentType as any,
        ...(typeof params.size === "number" && params.size > 0 ? { size: params.size } : {}),
      },
    } as any)) as unknown as Record<string, any>;

    const uploadUrl = typeof res?.uploadUrl === "string" ? res.uploadUrl : "";
    const publicUrl = typeof res?.url === "string" ? res.url : "";
    if (!uploadUrl || !publicUrl) {
      throw new ZernioApiError(
        "Zernio v2 did not return presigned media upload URLs.",
        502,
        "ZERNIO_INVALID_PRESIGN_RESPONSE"
      );
    }
    return {
      uploadUrl,
      publicUrl,
      key: typeof res?.id === "string" ? res.id : "",
      expiresIn: typeof res?.expiresIn === "number" ? res.expiresIn : 3600,
    };
  } catch (err) {
    throw wrapZernioError(err, "Failed to create Zernio v2 media upload.");
  }
}

function assertPublicVideoUrl(videoUrl: string): void {
  const check = validatePublicVideoUrl(videoUrl);
  if (!check.valid) {
    throw new PublishError(check.message, { code: check.code });
  }
}

/**
 * Publishes a reel/video to a single connected Zernio account via API v2 (`POST /v2/posts`).
 */
export async function publishViaZernio(params: {
  accountId: string;
  platform: SocialPlatform;
  videoUrl: string;
  caption: string;
  platformOptions?: ZernioPlatformOptions;
}): Promise<ZernioPublishResult> {
  assertPublicVideoUrl(params.videoUrl);

  const effectiveOptions: ZernioPlatformOptions = { ...(params.platformOptions || {}) };
  if (params.platform === "pinterest" && !effectiveOptions.boardId?.trim()) {
    const boards = await listZernioPinterestBoards(params.accountId).catch(() => []);
    if (boards.length > 0) {
      effectiveOptions.boardId = boards[0].id;
    }
  }

  const platformOptions = buildPlatformSpecificData(params.platform, effectiveOptions);
  const platformEntry: Record<string, unknown> = {
    platform: params.platform,
    accountId: params.accountId,
    ...(platformOptions ? { platformOptions } : {}),
  };

  const zernio = getZernioClient();
  let post: Record<string, any>;
  try {
    post = (await zernio.v2.posts.createPost({
      body: {
        content: params.caption || "",
        mediaItems: [
          {
            type: "video",
            url: params.videoUrl,
          },
        ],
        platforms: [platformEntry as any],
        publishNow: true,
      },
    } as any)) as unknown as Record<string, any>;
  } catch (err) {
    const wrapped = wrapZernioError(err, `Zernio v2 failed to publish to ${params.platform}.`);
    const needsReconnect =
      wrapped.status === 401 ||
      wrapped.code === "reconnect_required" ||
      wrapped.code === "invalid_credentials" ||
      /reconnect|token.*expired|unauthorized|account.*inactive|disconnected/i.test(wrapped.message);
    throw new PublishError(wrapped.message, {
      code: wrapped.code || `ZERNIO_HTTP_${wrapped.status}`,
      needsReconnect,
      retryable: Boolean(wrapped.retryable),
    });
  }

  const externalPostId = String(post?.id || "");
  const platforms = Array.isArray(post?.platforms) ? post.platforms : [];
  const matchedPlatform = platforms.find(
    (p: Record<string, any>) =>
      p.accountId === params.accountId ||
      String(p.platform || "").toLowerCase() === params.platform
  );

  if (matchedPlatform?.status === "failed") {
    const msg =
      matchedPlatform.errorMessage ||
      matchedPlatform.error ||
      `Zernio v2 failed to publish to ${params.platform}.`;
    const needsReconnect = /reconnect|token.*expired|unauthorized|permission/i.test(msg);
    throw new PublishError(msg, {
      code: "ZERNIO_PUBLISH_FAILED",
      needsReconnect,
    });
  }

  const rawStatus = String(matchedPlatform?.status || post?.status || "").toLowerCase();
  const isPublished =
    rawStatus === "published" ||
    rawStatus === "completed" ||
    Boolean(matchedPlatform?.platformPostUrl);

  return {
    externalPostId: isPublished
      ? String(matchedPlatform?.platformPostId || externalPostId)
      : externalPostId,
    externalUrl: matchedPlatform?.platformPostUrl || null,
    status: isPublished ? "published" : "processing",
  };
}

/**
 * Checks a Zernio v2 post's current status (`GET /v2/posts/{postId}`).
 */
export async function getZernioPostStatus(
  postId: string,
  platform: SocialPlatform
): Promise<{
  status: "published" | "processing" | "failed";
  externalUrl: string | null;
  errorMessage: string | null;
}> {
  const zernio = getZernioClient();
  const post = (await zernio.v2.posts.getPost({
    path: { postId },
  })) as unknown as Record<string, any>;

  const platforms = Array.isArray(post?.platforms) ? post.platforms : [];
  const matched = platforms.find(
    (p: Record<string, any>) => String(p.platform || "").toLowerCase() === platform
  );
  const rawStatus = String(matched?.status || post?.status || "").toLowerCase();

  if (rawStatus === "failed") {
    return {
      status: "failed",
      externalUrl: null,
      errorMessage: matched?.errorMessage || matched?.error || "Publishing failed on Zernio.",
    };
  }
  if (rawStatus === "published" || rawStatus === "completed" || matched?.platformPostUrl) {
    return {
      status: "published",
      externalUrl: matched?.platformPostUrl || null,
      errorMessage: null,
    };
  }
  return {
    status: "processing",
    externalUrl: null,
    errorMessage: null,
  };
}
