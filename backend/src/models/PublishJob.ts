import mongoose, { Schema, type Document } from "mongoose";
import { SOCIAL_PLATFORMS_LIST, type SocialPlatform } from "./SocialConnection";

export type PublishJobStatus =
  | "queued"
  | "uploading"
  | "processing"
  | "published"
  | "failed"
  | "needs_reconnect";

export interface IPublishJob extends Document {
  userId: string; // Firebase UID
  reelId: string;
  connectionId: mongoose.Types.ObjectId;
  platform: SocialPlatform;
  caption: string;
  status: PublishJobStatus;
  externalPostId?: string | null;
  externalUrl?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  platformOptions?: Record<string, unknown> | null;
  idempotencyKey: string;
  attempts: number;
  createdAt: Date;
  updatedAt: Date;
}

const PublishJobSchema = new Schema<IPublishJob>(
  {
    userId: { type: String, required: true, index: true },
    reelId: { type: String, required: true, index: true },
    connectionId: {
      type: Schema.Types.ObjectId,
      ref: "SocialConnection",
      required: true,
    },
    platform: {
      type: String,
      enum: SOCIAL_PLATFORMS_LIST,
      required: true,
    },
    caption: { type: String, default: "" },
    status: {
      type: String,
      enum: ["queued", "uploading", "processing", "published", "failed", "needs_reconnect"],
      default: "queued",
      index: true,
    },
    externalPostId: { type: String, default: null },
    externalUrl: { type: String, default: null },
    errorCode: { type: String, default: null },
    errorMessage: { type: String, default: null },
    platformOptions: { type: Schema.Types.Mixed, default: null },
    idempotencyKey: { type: String, required: true },
    attempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Enforces strict idempotency per (user, reel, target connection, idempotencyKey)
PublishJobSchema.index(
  { userId: 1, reelId: 1, connectionId: 1, idempotencyKey: 1 },
  { unique: true }
);

export const PublishJob =
  mongoose.models.PublishJob ||
  mongoose.model<IPublishJob>("PublishJob", PublishJobSchema);
