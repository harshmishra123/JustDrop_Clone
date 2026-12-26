import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Reel } from "@/models/Reel";
import { User } from "@/models/User";

export async function POST(req: Request) {
  try {
    await connectDB();
    const { firebaseUid, videoUrl, duration, extraPhotos, extraClips } = await req.json();

    const user = await User.findOne({ firebaseUid });
    if (!user || user.credits < 1) {
      return NextResponse.json({ error: "Insufficient credits" }, { status: 400 });
    }

    const reel = await Reel.create({
      userId: user._id,
      videoUrl,
      duration,
      extraPhotos,
      extraClips,
      status: "processing",
    });

    user.credits -= 1;
    await user.save();

    return NextResponse.json({ success: true, reel, creditsRemaining: user.credits });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
