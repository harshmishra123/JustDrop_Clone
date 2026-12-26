import type { SocialPlatform } from "../../models/SocialConnection";
import type { PublisherAdapter } from "./types";
import { instagramPublisher } from "./instagram";
import { youtubePublisher } from "./youtube";
import { tiktokPublisher } from "./tiktok";
import { facebookPublisher } from "./facebook";

const ADAPTERS: Partial<Record<SocialPlatform, PublisherAdapter>> = {
  instagram: instagramPublisher,
  youtube: youtubePublisher,
  tiktok: tiktokPublisher,
  facebook: facebookPublisher,
};

export function getPublisherAdapter(platform: SocialPlatform): PublisherAdapter {
  const adapter = ADAPTERS[platform];
  if (!adapter) {
    throw new Error(
      `Direct publishing is not available for ${platform}. Connect and publish via Zernio instead.`
    );
  }
  return adapter;
}
