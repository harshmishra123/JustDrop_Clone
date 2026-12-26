import crypto from "crypto";

const ENVELOPE_VERSION = "v1";
const IV_LENGTH = 12; // Recommended 96-bit nonce for AES-256-GCM
const AUTH_TAG_LENGTH = 16;

/**
 * Parses a 32-byte AES-256 key from either hex (64 chars) or base64 (44 chars).
 */
export function parseEncryptionKey(rawKey?: string): Buffer {
  const keyStr = (rawKey ?? process.env.SOCIAL_TOKEN_ENC_KEY ?? "").trim();
  if (!keyStr) {
    throw new Error("SOCIAL_TOKEN_ENC_KEY is not configured");
  }

  let key: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(keyStr)) {
    key = Buffer.from(keyStr, "hex");
  } else {
    key = Buffer.from(keyStr, "base64");
  }

  if (key.length !== 32) {
    throw new Error(
      `SOCIAL_TOKEN_ENC_KEY must decode to exactly 32 bytes (got ${key.length})`
    );
  }

  return key;
}

/**
 * Encrypts a secret string (e.g. OAuth access/refresh token) using AES-256-GCM.
 * Returns a versioned envelope: `v1:<iv_b64>:<authTag_b64>:<ciphertext_b64>`.
 */
export function encryptToken(plaintext: string, rawKey?: string): string {
  if (typeof plaintext !== "string" || plaintext.length === 0) {
    throw new Error("Token plaintext must be a non-empty string");
  }

  const key = parseEncryptionKey(rawKey);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    ENVELOPE_VERSION,
    iv.toString("base64"),
    authTag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

/**
 * Decrypts a token produced by `encryptToken` using AES-256-GCM.
 * Throws if format is invalid, key does not match, or ciphertext/tag was tampered with.
 */
export function decryptToken(envelope: string, rawKey?: string): string {
  if (typeof envelope !== "string" || !envelope.trim()) {
    throw new Error("Encrypted token envelope must be a non-empty string");
  }

  const parts = envelope.split(":");
  if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) {
    throw new Error("Invalid encrypted token envelope format");
  }

  const key = parseEncryptionKey(rawKey);
  const iv = Buffer.from(parts[1], "base64");
  const authTag = Buffer.from(parts[2], "base64");
  const ciphertext = Buffer.from(parts[3], "base64");

  if (iv.length !== IV_LENGTH) {
    throw new Error("Invalid encrypted token IV length");
  }
  if (authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error("Invalid encrypted token auth tag length");
  }

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function randomTokenBase64Url(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}
