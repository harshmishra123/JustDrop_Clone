import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  FREE_VIDEO_PLATFORMS,
  buildPlatformSpecificData,
  isSupportedZernioPlatform,
  normalizeZernioHandle,
  validatePublicVideoUrl,
} from "../src/services/zernioHelpers";

describe("Zernio free video platform helpers", () => {
  it("includes all 10 free video/reel platforms and excludes paid/unavailable ones", () => {
    assert.deepEqual([...FREE_VIDEO_PLATFORMS], [
      "instagram",
      "youtube",
      "tiktok",
      "facebook",
      "linkedin",
      "threads",
      "pinterest",
      "bluesky",
      "telegram",
      "discord",
    ]);

    assert.equal(isSupportedZernioPlatform("Instagram"), true);
    assert.equal(isSupportedZernioPlatform("bluesky"), true);
    assert.equal(isSupportedZernioPlatform("telegram"), true);
    assert.equal(isSupportedZernioPlatform("discord"), true);
    assert.equal(isSupportedZernioPlatform("twitter"), false);
    assert.equal(isSupportedZernioPlatform("x"), false);
    assert.equal(isSupportedZernioPlatform("reddit"), false);
    assert.equal(isSupportedZernioPlatform("snapchat"), false);
    assert.equal(isSupportedZernioPlatform("googlebusiness"), false);
  });

  it("normalizes handles according to platform conventions", () => {
    assert.equal(normalizeZernioHandle("instagram", { username: "myshop" }), "@myshop");
    assert.equal(normalizeZernioHandle("instagram", { username: "@myshop" }), "@myshop");
    assert.equal(normalizeZernioHandle("facebook", { name: "My Shop Page" }), "My Shop Page");
    assert.equal(normalizeZernioHandle("linkedin", { displayName: "Acme Co" }), "Acme Co");
    assert.equal(normalizeZernioHandle("discord", { name: "Creators Server" }), "Creators Server");
    assert.equal(normalizeZernioHandle("bluesky", {}), "@bluesky");
  });

  it("builds correct platformSpecificData payloads for reel/video publishing", () => {
    assert.deepEqual(buildPlatformSpecificData("instagram"), { shareToFeed: true });
    assert.deepEqual(buildPlatformSpecificData("youtube", { title: "New Drop" }), {
      visibility: "public",
      title: "New Drop",
    });
    assert.deepEqual(buildPlatformSpecificData("tiktok"), {
      privacyLevel: "PUBLIC_TO_EVERYONE",
      allowComment: true,
      allowDuet: true,
      allowStitch: true,
      contentPreviewConfirmed: true,
      expressConsentGiven: true,
    });
    assert.deepEqual(buildPlatformSpecificData("bluesky"), { langs: ["en"] });
    assert.deepEqual(buildPlatformSpecificData("telegram"), { parseMode: "HTML" });
    assert.equal(buildPlatformSpecificData("pinterest"), undefined);
    assert.deepEqual(
      buildPlatformSpecificData("pinterest", { boardId: "board_1", title: "Pin Title" }),
      { boardId: "board_1", title: "Pin Title" }
    );
    assert.equal(buildPlatformSpecificData("discord"), undefined);
    assert.equal(buildPlatformSpecificData("discord", { channelId: "12345" }), undefined);
    assert.equal(buildPlatformSpecificData("facebook"), undefined);
    assert.equal(buildPlatformSpecificData("linkedin"), undefined);
    assert.equal(buildPlatformSpecificData("threads"), undefined);
  });

  it("validates public video URLs for Zernio uploads", () => {
    assert.deepEqual(
      validatePublicVideoUrl("https://media.zernio.com/temp/123_reel.mp4"),
      { valid: true }
    );
    assert.equal(validatePublicVideoUrl("blob:http://localhost:3000/abc").valid, false);
    assert.equal(validatePublicVideoUrl("data:video/mp4;base64,AAAA").valid, false);
    assert.equal(validatePublicVideoUrl("http://localhost:4000/reel.mp4").valid, false);
    assert.equal(validatePublicVideoUrl("not-a-url").valid, false);
  });
});
