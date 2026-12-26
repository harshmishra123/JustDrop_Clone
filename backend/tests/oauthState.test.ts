import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  OAUTH_STATE_TTL_MS,
  createSignedOAuthState,
  generatePkcePair,
  validateOAuthState,
} from "../src/utils/oauthState";

const TEST_SECRET = "unit-test-oauth-signing-secret-32-chars!!";

describe("OAuth state signing and validation", () => {
  it("validates a freshly created matching state", () => {
    const now = 1_700_000_000_000;
    const created = createSignedOAuthState("firebase-uid-123", "instagram", TEST_SECRET, now);

    const result = validateOAuthState({
      state: created.state,
      expectedPlatform: "instagram",
      storedRecord: {
        stateHash: created.stateHash,
        userId: "firebase-uid-123",
        platform: "instagram",
        expiresAt: created.expiresAt,
        usedAt: null,
      },
      secret: TEST_SECRET,
      nowMs: now + 60_000,
    });

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.payload.userId, "firebase-uid-123");
      assert.equal(result.payload.platform, "instagram");
    }
  });

  it("rejects state after 10-minute TTL expires", () => {
    const now = 1_700_000_000_000;
    const created = createSignedOAuthState("uid-1", "youtube", TEST_SECRET, now);

    const result = validateOAuthState({
      state: created.state,
      expectedPlatform: "youtube",
      storedRecord: {
        stateHash: created.stateHash,
        userId: "uid-1",
        platform: "youtube",
        expiresAt: created.expiresAt,
        usedAt: null,
      },
      secret: TEST_SECRET,
      nowMs: now + OAUTH_STATE_TTL_MS + 1,
    });

    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.error, /expired/i);
  });

  it("rejects already-consumed (replayed) state", () => {
    const now = 1_700_000_000_000;
    const created = createSignedOAuthState("uid-1", "tiktok", TEST_SECRET, now);

    const result = validateOAuthState({
      state: created.state,
      expectedPlatform: "tiktok",
      storedRecord: {
        stateHash: created.stateHash,
        userId: "uid-1",
        platform: "tiktok",
        expiresAt: created.expiresAt,
        usedAt: new Date(now + 10_000),
      },
      secret: TEST_SECRET,
      nowMs: now + 20_000,
    });

    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.error, /already been used/i);
  });

  it("rejects tampered signatures and platform/user mismatches", () => {
    const now = 1_700_000_000_000;
    const created = createSignedOAuthState("uid-owner", "instagram", TEST_SECRET, now);

    const tamperedState = `${created.state.slice(0, -1)}${
      created.state.endsWith("A") ? "B" : "A"
    }`;
    assert.equal(
      validateOAuthState({
        state: tamperedState,
        expectedPlatform: "instagram",
        storedRecord: {
          stateHash: created.stateHash,
          userId: "uid-owner",
          platform: "instagram",
          expiresAt: created.expiresAt,
        },
        secret: TEST_SECRET,
        nowMs: now + 5_000,
      }).ok,
      false
    );

    const wrongPlatform = validateOAuthState({
      state: created.state,
      expectedPlatform: "facebook",
      storedRecord: {
        stateHash: created.stateHash,
        userId: "uid-owner",
        platform: "instagram",
        expiresAt: created.expiresAt,
      },
      secret: TEST_SECRET,
      nowMs: now + 5_000,
    });
    assert.equal(wrongPlatform.ok, false);

    const wrongUser = validateOAuthState({
      state: created.state,
      expectedPlatform: "instagram",
      storedRecord: {
        stateHash: created.stateHash,
        userId: "different-uid",
        platform: "instagram",
        expiresAt: created.expiresAt,
      },
      secret: TEST_SECRET,
      nowMs: now + 5_000,
    });
    assert.equal(wrongUser.ok, false);
  });

  it("rejects missing DB state record", () => {
    const now = 1_700_000_000_000;
    const created = createSignedOAuthState("uid-1", "facebook", TEST_SECRET, now);
    const result = validateOAuthState({
      state: created.state,
      expectedPlatform: "facebook",
      storedRecord: null,
      secret: TEST_SECRET,
      nowMs: now + 1000,
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.error, /not found/i);
  });

  it("generates distinct PKCE S256 pairs", () => {
    const a = generatePkcePair();
    const b = generatePkcePair();
    assert.notEqual(a.codeVerifier, b.codeVerifier);
    assert.notEqual(a.codeChallenge, a.codeVerifier);
    assert.ok(a.codeChallenge.length >= 43);
  });
});
