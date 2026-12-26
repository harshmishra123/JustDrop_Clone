import mongoose, { Schema, Document } from "mongoose";

export interface IReel extends Document {
  userId: mongoose.Types.ObjectId;
  videoUrl: string;
  duration: string;
  extraPhotos: string[];
  extraClips: string[];
  status: "ready" | "processing" | "completed";
  createdAt: Date;
}

const ReelSchema = new Schema<IReel>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    videoUrl: { type: String, required: true },
    duration: { type: String, default: "1:26" },
    extraPhotos: [{ type: String }],
    extraClips: [{ type: String }],
    status: { type: String, enum: ["ready", "processing", "completed"], default: "processing" },
  },
  { timestamps: true }
);

export const Reel = mongoose.models.Reel || mongoose.model<IReel>("Reel", ReelSchema);
