import mongoose, { Schema, type Document } from "mongoose";

export interface IReel extends Document {
  userId: string; // Firebase UID
  clientReelId?: string | null;
  title: string;
  videoUrl: string;
  duration: string;
  extraPhotos: string[];
  extraClips: string[];
  status: "ready" | "processing" | "completed";
  createdAt: Date;
  updatedAt: Date;
}

const ReelSchema = new Schema<IReel>(
  {
    userId: { type: String, required: true, index: true },
    clientReelId: { type: String, default: null },
    title: { type: String, default: "Untitled reel" },
    videoUrl: { type: String, required: true },
    duration: { type: String, default: "0:30" },
    extraPhotos: [{ type: String }],
    extraClips: [{ type: String }],
    status: {
      type: String,
      enum: ["ready", "processing", "completed"],
      default: "ready",
    },
  },
  { timestamps: true }
);

ReelSchema.index(
  { userId: 1, clientReelId: 1 },
  { unique: true, sparse: true }
);

export const Reel = mongoose.models.Reel || mongoose.model<IReel>("Reel", ReelSchema);
