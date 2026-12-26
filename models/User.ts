import mongoose, { Schema, Document } from "mongoose";

export interface IUser extends Document {
  firebaseUid: string;
  email: string;
  photoUrl?: string;
  phone?: string;
  firstName: string;
  businessName: string;
  category: string;
  logoUrl?: string;
  whatsappNumber?: string;
  credits: number;
  createdAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    firebaseUid: { type: String, required: true, unique: true },
    email: { type: String, default: "" },
    photoUrl: { type: String, default: "" },
    phone: { type: String, default: "" },
    firstName: { type: String, default: "" },
    businessName: { type: String, default: "" },
    category: { type: String, default: "" },
    logoUrl: { type: String, default: "" },
    whatsappNumber: { type: String, default: "" },
    credits: { type: Number, default: 1 }, // 1 Free Credit
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model<IUser>("User", UserSchema);
