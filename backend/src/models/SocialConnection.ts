import mongoose, { Schema, type Document } from "mongoose";

export const SOCIAL_PLATFORMS_LIST = [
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
] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS_LIST)[number];
export type SocialConnectionStatus = "connected" | "revoked" | "expired";
export type SocialConnectionProvider = "direct" | "zernio";

export interface ISocialConnection extends Document {
  userId: string; // Firebase UID
  provider: SocialConnectionProvider;
  zernioAccountId?: string | null;
  zernioProfileId?: string | null;
  platform: SocialPlatform;
  platformUserId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  accountType: string;
  encryptedAccessToken: string;
  encryptedRefreshToken?: string;
  tokenExpiresAt?: Date | null;
  scopes: string[];
  status: SocialConnectionStatus;
  verifiedAt?: Date | null;
  lastError?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const SocialConnectionSchema = new Schema<ISocialConnection>(
  {
    userId: { type: String, required: true, index: true },
    provider: {
      type: String,
      enum: ["direct", "zernio"],
      default: "direct",
    },
    zernioAccountId: { type: String, default: null, index: true },
    zernioProfileId: { type: String, default: null },
    platform: {
      type: String,
      enum: SOCIAL_PLATFORMS_LIST,
      required: true,
    },
    platformUserId: { type: String, required: true },
    handle: { type: String, required: true },
    displayName: { type: String, default: "" },
    avatarUrl: { type: String, default: "" },
    accountType: { type: String, default: "standard" },
    encryptedAccessToken: { type: String, default: "", select: false },
    encryptedRefreshToken: { type: String, default: null, select: false },
    tokenExpiresAt: { type: Date, default: null },
    scopes: [{ type: String }],
    status: {
      type: String,
      enum: ["connected", "revoked", "expired"],
      default: "connected",
    },
    verifiedAt: { type: Date, default: null },
    lastError: { type: String, default: null },
  },
  { timestamps: true }
);

// Prevent duplicate connections for the same account while allowing multiple distinct handles per user
SocialConnectionSchema.index(
  { userId: 1, platform: 1, platformUserId: 1 },
  { unique: true }
);

export const SocialConnection: mongoose.Model<ISocialConnection> =
  (mongoose.models.SocialConnection as mongoose.Model<ISocialConnection>) ||
  mongoose.model<ISocialConnection>("SocialConnection", SocialConnectionSchema);
