import mongoose, { Schema, type Document } from "mongoose";
import { SOCIAL_PLATFORMS_LIST, type SocialPlatform } from "./SocialConnection";

export interface IOAuthState extends Document {
  stateHash: string;
  userId: string;
  platform: SocialPlatform;
  codeVerifier?: string | null;
  expiresAt: Date;
  usedAt?: Date | null;
  createdAt: Date;
}

const OAuthStateSchema = new Schema<IOAuthState>(
  {
    stateHash: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    platform: {
      type: String,
      enum: SOCIAL_PLATFORMS_LIST,
      required: true,
    },
    codeVerifier: { type: String, default: null },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    usedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const OAuthState =
  mongoose.models.OAuthState ||
  mongoose.model<IOAuthState>("OAuthState", OAuthStateSchema);
