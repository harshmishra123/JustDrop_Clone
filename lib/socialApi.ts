import { onAuthStateChanged, type User } from "firebase/auth";
import { auth, isFirebaseConfigured } from "@/lib/firebase";

export type SocialPlatform =
  | "instagram"
  | "youtube"
  | "tiktok"
  | "facebook"
  | "linkedin"
  | "threads"
  | "pinterest"
  | "bluesky"
  | "telegram"
  | "discord";
export type ConnectMode = "oauth" | "credentials" | "telegram";
export type ConnectionStatus = "connected" | "revoked" | "expired";
export type PublishJobStatus =
  | "queued"
  | "uploading"
  | "processing"
  | "published"
  | "failed"
  | "needs_reconnect";

export interface PlatformMeta {
  id: SocialPlatform;
  name: string;
  formatLabel: string;
  shortCode: string;
  badgeBg: string;
  badgeText: string;
  description: string;
  connectMode: ConnectMode;
  targetKind?: "board" | "channel";
}

export const PLATFORM_LIST: PlatformMeta[] = [
  {
    id: "instagram",
    name: "Instagram",
    formatLabel: "Reels",
    shortCode: "IG",
    badgeBg: "bg-[#FCE7F3]",
    badgeText: "text-[#9D174D]",
    description: "Connect your Instagram Business or Creator account via Zernio.",
    connectMode: "oauth",
  },
  {
    id: "youtube",
    name: "YouTube",
    formatLabel: "Shorts",
    shortCode: "YT",
    badgeBg: "bg-[#FEE2E2]",
    badgeText: "text-[#B91C1C]",
    description: "Publishes vertical reels as YouTube Shorts via Zernio.",
    connectMode: "oauth",
  },
  {
    id: "tiktok",
    name: "TikTok",
    formatLabel: "Video",
    shortCode: "TT",
    badgeBg: "bg-[#EAE7E1]",
    badgeText: "text-[#111111]",
    description: "Connect and publish vertical videos directly to TikTok via Zernio.",
    connectMode: "oauth",
  },
  {
    id: "facebook",
    name: "Facebook",
    formatLabel: "Reels",
    shortCode: "FB",
    badgeBg: "bg-[#DBEAFE]",
    badgeText: "text-[#1D4ED8]",
    description: "Connects managed Facebook Pages and publishes Reels via Zernio.",
    connectMode: "oauth",
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    formatLabel: "Video",
    shortCode: "IN",
    badgeBg: "bg-[#E0F2FE]",
    badgeText: "text-[#0369A1]",
    description: "Publish video posts to your LinkedIn profile or Company Page via Zernio.",
    connectMode: "oauth",
  },
  {
    id: "threads",
    name: "Threads",
    formatLabel: "Video",
    shortCode: "TH",
    badgeBg: "bg-[#F3F4F6]",
    badgeText: "text-[#111827]",
    description: "Post videos up to 5 minutes directly to Threads via Zernio.",
    connectMode: "oauth",
  },
  {
    id: "pinterest",
    name: "Pinterest",
    formatLabel: "Video Pin",
    shortCode: "PI",
    badgeBg: "bg-[#FEE2E2]",
    badgeText: "text-[#991B1B]",
    description: "Publish Video Pins to your chosen Pinterest board via Zernio.",
    connectMode: "oauth",
    targetKind: "board",
  },
  {
    id: "bluesky",
    name: "Bluesky",
    formatLabel: "Video",
    shortCode: "BS",
    badgeBg: "bg-[#E0F2FE]",
    badgeText: "text-[#0284C7]",
    description: "Connect with your Bluesky handle and an App Password via Zernio.",
    connectMode: "credentials",
  },
  {
    id: "telegram",
    name: "Telegram",
    formatLabel: "Video",
    shortCode: "TG",
    badgeBg: "bg-[#DBEAFE]",
    badgeText: "text-[#0369A1]",
    description: "Link a Telegram channel or group using Zernio's bot code or chat ID.",
    connectMode: "telegram",
  },
  {
    id: "discord",
    name: "Discord",
    formatLabel: "Video",
    shortCode: "DC",
    badgeBg: "bg-[#E0E7FF]",
    badgeText: "text-[#3730A3]",
    description: "Invite the Zernio bot and post videos to a Discord channel.",
    connectMode: "oauth",
    targetKind: "channel",
  },
];

export interface PlatformTargetOption {
  id: string;
  name: string;
  kind: "board" | "channel";
  meta?: string;
}

export interface StartConnectResponse {
  success: boolean;
  platform: SocialPlatform;
  mode?: ConnectMode;
  authUrl?: string;
  expiresAt?: string;
  connectionId?: string;
  accessCode?: string;
  botUsername?: string;
  instructions?: string;
  expiresIn?: number | null;
}

export interface PlatformPublishOptions {
  title?: string;
  boardId?: string;
  channelId?: string;
  privacyLevel?: string;
}

export interface SocialConnectionDTO {
  id: string;
  platform: SocialPlatform;
  platformUserId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  accountType: string;
  tokenExpiresAt?: string | null;
  scopes: string[];
  status: ConnectionStatus;
  verifiedAt?: string | null;
  lastError?: string | null;
  updatedAt?: string;
}

export interface PublishJobDTO {
  id: string;
  reelId: string;
  connectionId: string;
  handle?: string;
  displayName?: string;
  platform: SocialPlatform;
  status: PublishJobStatus;
  externalPostId?: string | null;
  externalUrl?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  attempts: number;
  updatedAt?: string;
}

const BACKEND_BASE = (process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000").replace(
  /\/+$/,
  ""
);

export class SocialApiError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "SocialApiError";
    this.status = status;
    this.code = code;
  }
}

async function waitForFirebaseUser(): Promise<User | null> {
  if (!isFirebaseConfigured || !auth) return null;
  if (auth.currentUser) return auth.currentUser;
  const authInstance = auth;
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        unsub();
        resolve(authInstance.currentUser);
      }
    }, 3000);
    const unsub = onAuthStateChanged(authInstance, (user) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        unsub();
        resolve(user);
      }
    });
  });
}

async function getFirebaseIdToken(): Promise<string> {
  const user = await waitForFirebaseUser();
  if (!isFirebaseConfigured || !user) {
    throw new SocialApiError(
      "Sign in with Google to verify and connect social accounts.",
      401,
      "AUTH_REQUIRED"
    );
  }
  return user.getIdToken();
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const idToken = await getFirebaseIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
    ...(init.body ? { "Content-Type": "application/json" } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  let res: Response;
  try {
    res = await fetch(`${BACKEND_BASE}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new SocialApiError(
      `Cannot reach the JustDrop backend at ${BACKEND_BASE}. Start the backend server and try again.`,
      0,
      "BACKEND_UNREACHABLE"
    );
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new SocialApiError(
      typeof data.error === "string" ? data.error : `Request failed (HTTP ${res.status})`,
      res.status,
      typeof data.code === "string" ? data.code : undefined
    );
  }

  return data as T;
}

export async function fetchSocialConnections(): Promise<SocialConnectionDTO[]> {
  const data = await apiFetch<{ success: boolean; connections: SocialConnectionDTO[] }>(
    "/api/social/connections"
  );
  return data.connections || [];
}

export async function startSocialOAuth(
  platform: SocialPlatform
): Promise<StartConnectResponse> {
  return apiFetch<StartConnectResponse>(`/api/social/${platform}/connect/start`, {
    method: "POST",
  });
}

export async function connectBlueskyCredentials(params: {
  identifier: string;
  appPassword: string;
}): Promise<void> {
  await apiFetch("/api/social/bluesky/connect/credentials", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function checkTelegramConnection(code: string): Promise<{
  status: "pending" | "connected" | "expired";
  expiresAt: string | null;
  expiresIn: number | null;
}> {
  return apiFetch("/api/social/telegram/connect/check", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export async function connectTelegramDirect(chatId: string): Promise<void> {
  await apiFetch("/api/social/telegram/connect/direct", {
    method: "POST",
    body: JSON.stringify({ chatId }),
  });
}

export async function fetchConnectionTargets(connectionId: string): Promise<{
  kind: "board" | "channel" | null;
  targets: PlatformTargetOption[];
}> {
  return apiFetch(`/api/social/connections/${encodeURIComponent(connectionId)}/targets`);
}

export async function presignReelMedia(params: {
  filename: string;
  contentType: string;
  size?: number;
}): Promise<{ uploadUrl: string; publicUrl: string; key: string; expiresIn: number }> {
  return apiFetch("/api/reels/media/presign", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function uploadBlobToPresignedUrl(
  uploadUrl: string,
  blob: Blob,
  contentType: string
): Promise<void> {
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: blob,
  });
  if (!res.ok) {
    throw new SocialApiError(
      `Failed to upload video file to Zernio media storage (HTTP ${res.status}).`,
      res.status,
      "MEDIA_UPLOAD_FAILED"
    );
  }
}

export async function disconnectSocialConnection(connectionId: string): Promise<void> {
  await apiFetch(`/api/social/${encodeURIComponent(connectionId)}`, {
    method: "DELETE",
  });
}

export async function publishReelToAccounts(params: {
  reelId: string;
  connectionIds: string[];
  caption?: string;
  idempotencyKey: string;
  videoUrl?: string;
  title?: string;
  duration?: string;
  platformOptions?: Record<string, PlatformPublishOptions>;
}): Promise<{ idempotentReplay: boolean; jobs: PublishJobDTO[] }> {
  return apiFetch<{ success: boolean; idempotentReplay: boolean; jobs: PublishJobDTO[] }>(
    `/api/reels/${encodeURIComponent(params.reelId)}/publish`,
    {
      method: "POST",
      body: JSON.stringify({
        connectionIds: params.connectionIds,
        caption: params.caption,
        idempotencyKey: params.idempotencyKey,
        ...(params.videoUrl ? { videoUrl: params.videoUrl } : {}),
        ...(params.title ? { title: params.title } : {}),
        ...(params.duration ? { duration: params.duration } : {}),
        ...(params.platformOptions ? { platformOptions: params.platformOptions } : {}),
      }),
    }
  );
}

export async function fetchPublishStatus(reelId: string): Promise<PublishJobDTO[]> {
  const data = await apiFetch<{ success: boolean; jobs: PublishJobDTO[] }>(
    `/api/reels/${encodeURIComponent(reelId)}/publish-status`
  );
  return data.jobs || [];
}

export function getPlatformMeta(id: SocialPlatform): PlatformMeta {
  return PLATFORM_LIST.find((p) => p.id === id) || PLATFORM_LIST[0];
}
