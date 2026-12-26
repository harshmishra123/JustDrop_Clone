import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { decryptToken, encryptToken, parseEncryptionKey } from "../src/utils/crypto";

const HEX_KEY = crypto.randomBytes(32).toString("hex");
const BASE64_KEY = crypto.randomBytes(32).toString("base64");
const OTHER_KEY = crypto.randomBytes(32).toString("hex");

describe("AES-256-GCM token encryption", () => {
  it("supports both 32-byte hex and base64 keys", () => {
    assert.equal(parseEncryptionKey(HEX_KEY).length, 32);
    assert.equal(parseEncryptionKey(BASE64_KEY).length, 32);
  });

  it("rejects invalid key lengths", () => {
    assert.throws(() => parseEncryptionKey("abcd"), /32 bytes/);
    assert.throws(() => parseEncryptionKey(""), /not configured/);
  });

  it("round-trips access and refresh tokens with hex and base64 keys", () => {
    const token = "EAABsbCS1iHgBO_real_provider_access_token_12345";
    const envHex = encryptToken(token, HEX_KEY);
    const envB64 = encryptToken(token, BASE64_KEY);

    assert.ok(envHex.startsWith("v1:"));
    assert.ok(!envHex.includes(token));
    assert.equal(decryptToken(envHex, HEX_KEY), token);
    assert.equal(decryptToken(envB64, BASE64_KEY), token);
  });

  it("generates a unique random IV on every encryption", () => {
    const token = "same-token-value";
    const first = encryptToken(token, HEX_KEY);
    const second = encryptToken(token, HEX_KEY);
    assert.notEqual(first, second);
    assert.equal(decryptToken(first, HEX_KEY), token);
    assert.equal(decryptToken(second, HEX_KEY), token);
  });

  it("fails decryption with wrong key", () => {
    const encrypted = encryptToken("secret-refresh-token", HEX_KEY);
    assert.throws(() => decryptToken(encrypted, OTHER_KEY));
  });

  it("fails decryption if ciphertext or auth tag is tampered with", () => {
    const encrypted = encryptToken("secret-token", HEX_KEY);
    const parts = encrypted.split(":");
    // Flip a byte in ciphertext
    const ct = Buffer.from(parts[3], "base64");
    ct[0] = ct[0] ^ 0xff;
    const tampered = [parts[0], parts[1], parts[2], ct.toString("base64")].join(":");
    assert.throws(() => decryptToken(tampered, HEX_KEY));

    // Corrupt auth tag
    const tag = Buffer.from(parts[2], "base64");
    tag[0] = tag[0] ^ 0xff;
    const tamperedTag = [parts[0], parts[1], tag.toString("base64"), parts[3]].join(":");
    assert.throws(() => decryptToken(tamperedTag, HEX_KEY));
  });

  it("rejects malformed envelopes", () => {
    assert.throws(() => decryptToken("not-an-envelope", HEX_KEY), /Invalid encrypted token/);
    assert.throws(() => decryptToken("v2:aa:bb:cc", HEX_KEY), /Invalid encrypted token/);
  });
});
