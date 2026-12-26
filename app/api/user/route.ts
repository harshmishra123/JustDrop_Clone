import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { User } from "@/models/User";

export async function POST(req: Request) {
  try {
    await connectDB();
    const body = await req.json();
    const {
      firebaseUid,
      email,
      photoUrl,
      phone,
      firstName,
      businessName,
      category,
      logoUrl,
      whatsappNumber,
    } = body;

    if (!firebaseUid || typeof firebaseUid !== "string") {
      return NextResponse.json({ success: false, error: "firebaseUid is required" }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if (email !== undefined) updates.email = email;
    if (photoUrl !== undefined) updates.photoUrl = photoUrl;
    if (phone !== undefined) updates.phone = phone;
    if (firstName !== undefined && firstName !== "") updates.firstName = firstName;
    if (businessName !== undefined && businessName !== "") updates.businessName = businessName;
    if (category !== undefined && category !== "") updates.category = category;
    if (logoUrl !== undefined && logoUrl !== "") updates.logoUrl = logoUrl;
    if (whatsappNumber !== undefined) updates.whatsappNumber = whatsappNumber;

    const user = await User.findOneAndUpdate(
      { firebaseUid },
      { $set: updates },
      { upsert: true, new: true }
    );

    return NextResponse.json({ success: true, user });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const firebaseUid = searchParams.get("uid");
    if (!firebaseUid) {
      return NextResponse.json({ success: false, error: "uid is required" }, { status: 400 });
    }
    await connectDB();
    const user = await User.findOne({ firebaseUid });
    return NextResponse.json({ success: true, user });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
