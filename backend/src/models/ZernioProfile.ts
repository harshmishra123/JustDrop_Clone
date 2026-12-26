import mongoose, { Schema, type Document } from "mongoose";

export interface IZernioProfile extends Document {
  userId: string; // Firebase UID
  zernioProfileId: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

const ZernioProfileSchema = new Schema<IZernioProfile>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    zernioProfileId: { type: String, required: true, unique: true },
    name: { type: String, default: "" },
  },
  { timestamps: true }
);

export const ZernioProfile: mongoose.Model<IZernioProfile> =
  (mongoose.models.ZernioProfile as mongoose.Model<IZernioProfile>) ||
  mongoose.model<IZernioProfile>("ZernioProfile", ZernioProfileSchema);
