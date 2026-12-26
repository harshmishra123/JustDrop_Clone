import crypto from "crypto";
import { randomTokenBase64Url, safeEqual, sha256Hex } from "./crypto";

export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export type SupportedPlatform = "instagram" | "youtube" | "tiktok" | "facebook";

export interface SignedStatePayload {
  nonce: string;
  userId: string;
  platform: SupportedPlatform;
  exp: number; // unix epoch ms
}

export interface StoredStateRecord {
  stateHash: string;
  userId: string;
  platform: SupportedPlatform;
  expiresAt: Date;
  usedAt?: Date | null;
}

function signPayload(encodedPayload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload, "utf8")
    .digest("base64url");
}

export function getStateSigningSecret(): string {
  const explicit = process.env.OAUTH_STATE_SECRET?.trim();
  if (explicit) return explicit;
  const encKey = process.env.SOCIAL_TOKEN_ENC_KEY?.trim();
  if (encKey) {
    return sha256Hex(`justdrop-oauth-state:${encKey}`);
  }
  throw new Error("OAUTH_STATE_SECRET or SOCIAL_TOKEN_ENC_KEY must be configured");
}

/**
 * Generates a signed OAuth `state` token bound to `userId` and `platform` with a 10-minute TTL,
 * plus its SHA-256 hash to store in MongoDB for single-use verification.
 */
export function createSignedOAuthState(
  userId: string,
  platform: SupportedPlatform,
  secret?: string,
  nowMs = Date.now(),
  ttlMs = OAUTH_STATE_TTL_MS
): { state: string; stateHash: string; expiresAt: Date; payload: SignedStatePayload } {
  const signingSecret = secret ?? getStateSigningSecret();
  const payload: SignedStatePayload = {
    nonce: randomTokenBase64Url(24),
    userId,
    platform,
    exp: nowMs + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signPayload(encodedPayload, signingSecret);
  const state = `${encodedPayload}.${signature}`;
  return {
    state,
    stateHash: sha256Hex(state),
    expiresAt: new Date(payload.exp),
    payload,
  };
}

export type StateValidationResult =
  | { ok: true; payload: SignedStatePayload }
  | { ok: false; error: string };

/**
 * Pure validation helper checking HMAC signature, format, expiry, platform binding,
 * and matching DB record state (ownership + unused + unexpired).
 */
export function validateOAuthState(params: {
  state: string;
  expectedPlatform: SupportedPlatform;
  storedRecord: StoredStateRecord | null;
  secret?: string;
  nowMs?: number;
}): StateValidationResult {
  const { state, expectedPlatform, storedRecord } = params;
  const nowMs = params.nowMs ?? Date.now();
  const signingSecret = params.secret ?? getStateSigningSecret();

  if (!state || typeof state !== "string") {
    return { ok: false, error: "Missing OAuth state" };
  }

  const parts = state.split(".");
  if (parts.length !== 2) {
    return { ok: false, error: "Malformed OAuth state" };
  }

  const [encodedPayload, signature] = parts;
  const expectedSig = signPayload(encodedPayload, signingSecret);
  if (!safeEqual(signature, expectedSig)) {
    return { ok: false, error: "Invalid OAuth state signature" };
  }

  let payload: SignedStatePayload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "Invalid OAuth state payload" };
  }

  if (!payload.nonce || !payload.userId || !payload.platform || typeof payload.exp !== "number") {
    return { ok: false, error: "Incomplete OAuth state payload" };
  }

  if (payload.platform !== expectedPlatform) {
    return { ok: false, error: "OAuth state platform mismatch" };
  }

  if (nowMs > payload.exp) {
    return { ok: false, error: "OAuth state expired" };
  }

  if (!storedRecord) {
    return { ok: false, error: "OAuth state not found or already consumed" };
  }

  const computedHash = sha256Hex(state);
  if (!safeEqual(computedHash, storedRecord.stateHash)) {
    return { ok: false, error: "OAuth state hash mismatch" };
  }

  if (storedRecord.usedAt) {
    return { ok: false, error: "OAuth state has already been used" };
  }

  if (storedRecord.userId !== payload.userId) {
    return { ok: false, error: "OAuth state user binding mismatch" };
  }

  if (storedRecord.platform !== expectedPlatform) {
    return { ok: false, error: "Stored OAuth state platform mismatch" };
  }

  if (nowMs > storedRecord.expiresAt.getTime()) {
    return { ok: false, error: "Stored OAuth state expired" };
  }

  return { ok: true, payload };
}

/**
 * Generates a PKCE code verifier + S256 code challenge (used for TikTok OAuth v2).
 */
export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomTokenBase64Url(32);
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier, "ascii")
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}
