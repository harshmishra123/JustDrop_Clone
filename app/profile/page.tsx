"use client";
import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, LogOut, Trash2, Coins } from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import { auth, isFirebaseConfigured } from "@/lib/firebase";
import { clearAllVideos } from "@/lib/videoStore";
import {
  CATEGORIES,
  DEFAULT_PROFILE,
  type UserProfile,
  extractLocalDigits,
  formatIndianPhone,
  getCategoryLabel,
  getNextResetLabel,
  loadProfile,
  saveProfile,
} from "@/lib/profile";
type EditableField =
  | "firstName"
  | "businessName"
  | "category"
  | "whatsappNumber"
  | "credits"
  | null;

export default function ProfilePage() {
  const router = useRouter();
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [editing, setEditing] = useState<EditableField>(null);
  const [draftValue, setDraftValue] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [confirmAction, setConfirmAction] = useState<"signout" | "delete" | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    setProfile(loadProfile());
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthEmail(user?.email || "");
    });
    return () => unsub();
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2000);
  };

  const persistUpdate = async (updates: Partial<UserProfile>, toastMsg?: string) => {
    const updated = saveProfile(updates);
    setProfile(updated);

    const uid = isFirebaseConfigured ? auth?.currentUser?.uid : null;
    if (uid) {
      try {
        await fetch("/api/user", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ firebaseUid: uid, ...updates }),
        });
      } catch {}
    }

    if (toastMsg) showToast(toastMsg);
  };

  const openEditor = (field: Exclude<EditableField, null>) => {
    setEditing(field);
    if (field === "firstName") setDraftValue(profile.firstName);
    else if (field === "businessName") setDraftValue(profile.businessName);
    else if (field === "category") setDraftValue(profile.category);
    else if (field === "whatsappNumber") setDraftValue(extractLocalDigits(profile.whatsappNumber));
    else setDraftValue("");
  };

  const handleSave = async () => {
    if (!editing || editing === "credits") return;
    if (editing === "firstName") {
      await persistUpdate({ firstName: draftValue.trim() }, "Name updated");
    } else if (editing === "businessName") {
      const nextName = draftValue.trim();
      if (!nextName) return;
      await persistUpdate({ businessName: nextName }, "Business name updated");
    } else if (editing === "category") {
      await persistUpdate({ category: draftValue }, "Business type updated");
    } else if (editing === "whatsappNumber") {
      const digits = extractLocalDigits(draftValue);
      await persistUpdate(
        { whatsappNumber: digits ? `+91${digits}` : "" },
        digits ? "WhatsApp number updated" : "WhatsApp number hidden"
      );
    }
    setEditing(null);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        persistUpdate({ logoPreview: reader.result }, "Logo updated");
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSignOut = async () => {
    if (isFirebaseConfigured && auth) {
      try {
        await auth.signOut();
      } catch {}
    }
    setConfirmAction(null);
    router.push("/");
  };

  const handleDeleteAccount = async () => {
    try {
      localStorage.removeItem("justdrop_profile");
      localStorage.removeItem("justdrop_reels");
      localStorage.removeItem("justdrop_socials");
    } catch {}
    await clearAllVideos();
    if (isFirebaseConfigured && auth) {
      try {
        await auth.signOut();
      } catch {}
    }
    setConfirmAction(null);
    router.push("/");
  };

  const freeCreditLabel = `${profile.credits} free ${profile.credits === 1 ? "credit" : "credits"}`;
  const creditsSummary = `${profile.paidCredits} + ${freeCreditLabel}`;
  const formattedWhatsApp = profile.whatsappNumber
    ? formatIndianPhone(profile.whatsappNumber)
    : "Not shown";
  const googleAccountEmail = authEmail || profile.email;

  // Dedicated Edit Screen (matches onboarding aesthetic)
  if (editing) {
    return (
      <div className="min-h-screen px-6 pt-6 pb-8 flex flex-col justify-between bg-[#F4EFEA]">
        <div>
          <div className="flex items-center gap-4 mb-8">
            <button onClick={() => setEditing(null)} aria-label="Back to profile">
              <ArrowLeft className="w-6 h-6 text-[#111111]" />
            </button>
            <span className="font-semibold text-[17px]">Edit profile</span>
          </div>

          {editing === "firstName" && (
            <>
              <h1 className="font-serif-display text-[32px] font-bold mb-6">Your name</h1>
              <input
                type="text"
                autoFocus
                value={draftValue}
                onChange={(e) => setDraftValue(e.target.value)}
                placeholder="Your first name"
                className="w-full bg-[#FAF8F5] border border-[#DDD6CC] rounded-2xl px-4 py-4 outline-none focus:border-[#111111] text-[16px]"
              />
            </>
          )}

          {editing === "businessName" && (
            <>
              <h1 className="font-serif-display text-[32px] font-bold leading-tight mb-6">
                Business name
              </h1>
              <input
                type="text"
                autoFocus
                value={draftValue}
                onChange={(e) => setDraftValue(e.target.value)}
                placeholder="Shop or brand name"
                className="w-full bg-[#FAF8F5] border border-[#DDD6CC] rounded-2xl px-4 py-4 outline-none focus:border-[#111111] text-[16px]"
              />
              <p className="text-[#5C5852] text-[13px] mt-3">
                This name can appear in your reels and dashboard header.
              </p>
            </>
          )}

          {editing === "category" && (
            <>
              <h1 className="font-serif-display text-[32px] font-bold mb-5">What you do</h1>
              <div className="grid grid-cols-2 gap-3 pb-4">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setDraftValue(cat.id)}
                    className={`${cat.bg} relative h-28 rounded-2xl p-3.5 text-left flex flex-col justify-between transition border-2 ${
                      draftValue === cat.id ? "border-[#111111]" : "border-transparent"
                    }`}
                  >
                    <span className="font-serif-display font-semibold text-[15px] leading-snug">
                      {cat.label}
                    </span>
                    <span className="self-end text-4xl drop-shadow-sm">{cat.emoji}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {editing === "whatsappNumber" && (
            <>
              <h1 className="font-serif-display text-[32px] font-bold leading-tight mb-6">
                WhatsApp number in your reels
              </h1>
              <div className="flex items-center bg-[#FAF8F5] border border-[#DDD6CC] focus-within:border-[#111111] rounded-2xl px-4 py-4">
                <span className="font-medium pr-3 border-r border-[#DDD6CC]">+91</span>
                <input
                  type="tel"
                  autoFocus
                  value={draftValue}
                  onChange={(e) => setDraftValue(extractLocalDigits(e.target.value))}
                  placeholder="Mobile number"
                  className="flex-1 bg-transparent pl-3 outline-none text-[16px]"
                />
              </div>
              <p className="text-[#5C5852] text-[13px] mt-3 leading-relaxed">
                Customers can message you on this number directly from your reels.
              </p>
            </>
          )}

          {editing === "credits" && (
            <>
              <h1 className="font-serif-display text-[32px] font-bold mb-4">Credits</h1>
              <div className="bg-[#FAF8F5] border border-[#DDD6CC] rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[#111111] font-medium text-[15px] block">
                      Daily free credit
                    </span>
                    <span className="text-[12px] text-[#5C5852]">
                      {profile.credits > 0
                        ? "1 free credit refreshed for today"
                        : `Resets in ${getNextResetLabel()}`}
                    </span>
                  </div>
                  <span
                    className={`font-mono-label text-[10px] uppercase px-2.5 py-1 rounded-full ${
                      profile.credits > 0
                        ? "bg-[#DCFCE7] text-[#166534]"
                        : "bg-[#F9EBC4] text-[#6B4A00]"
                    }`}
                  >
                    {profile.credits > 0 ? "Available" : "Used today"}
                  </span>
                </div>
                <div className="border-t border-[#E5DED4]" />
                <div className="flex items-center justify-between">
                  <span className="text-[#5C5852] text-[15px]">Free credits</span>
                  <span className="font-bold text-[18px]">{profile.credits}</span>
                </div>
                <div className="border-t border-[#E5DED4]" />
                <div className="flex items-center justify-between">
                  <span className="text-[#5C5852] text-[15px]">Paid credits</span>
                  <span className="font-bold text-[18px]">{profile.paidCredits}</span>
                </div>
                <div className="border-t border-[#E5DED4]" />
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[15px]">Total available</span>
                  <span className="font-bold text-[20px]">
                    {profile.credits + profile.paidCredits}
                  </span>
                </div>
              </div>
              <p className="text-[#5C5852] text-[13px] mt-3">
                You automatically receive 1 free credit every day at midnight. Each Gemini-edited
                reel uses 1 credit.
              </p>
            </>
          )}
        </div>

        <div className="pt-6 flex flex-col gap-3">
          {editing === "credits" ? (
            <>
              <button
                onClick={() => persistUpdate({ credits: profile.credits + 1 }, "Added 1 free credit")}
                className="w-full py-4 bg-[#111111] text-white rounded-full font-semibold flex items-center justify-center gap-2 hover:bg-black/90 transition"
              >
                <Coins className="w-4 h-4" />
                Add 1 demo credit
              </button>
              <button
                onClick={() => setEditing(null)}
                className="w-full py-2 text-[#111111] font-medium text-[15px]"
              >
                Done
              </button>
            </>
          ) : (
            <>
              <button
                disabled={
                  (editing === "firstName" && !draftValue.trim()) ||
                  (editing === "businessName" && !draftValue.trim()) ||
                  (editing === "category" && !draftValue)
                }
                onClick={handleSave}
                className="w-full py-4 rounded-full font-semibold transition disabled:bg-[#DBD6CC] disabled:text-[#6B665F] bg-[#111111] text-white hover:bg-black/90"
              >
                Save
              </button>
              {editing === "whatsappNumber" && (
                <button
                  onClick={async () => {
                    await persistUpdate({ whatsappNumber: "" }, "WhatsApp number hidden");
                    setEditing(null);
                  }}
                  className="w-full py-2 text-[#111111] font-medium text-[15px]"
                >
                  Do not show a number
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen px-5 pt-5 pb-10 bg-[#F4EFEA] relative">
      {/* Top Bar */}
      <header className="flex items-center gap-4 mb-7">
        <button onClick={() => router.push("/dashboard")} aria-label="Back to dashboard">
          <ArrowLeft className="w-6 h-6 text-[#111111]" />
        </button>
        <span className="font-semibold text-[18px] text-[#111111]">Profile</span>
      </header>

      {/* Avatar & Business Name */}
      <section className="flex items-center gap-5 mb-7">
        <button
          onClick={() => logoInputRef.current?.click()}
          aria-label="Upload business logo"
          className="w-[74px] h-[74px] rounded-[20px] bg-[#111111] text-white font-serif-display font-bold text-[34px] flex items-center justify-center shrink-0 overflow-hidden shadow-sm hover:opacity-95 transition"
        >
          {profile.logoPreview ? (
            <img
              src={profile.logoPreview}
              alt={profile.businessName}
              className="w-full h-full object-cover"
            />
          ) : (
            profile.businessName[0]?.toUpperCase() || "Z"
          )}
        </button>

        <div className="min-w-0">
          <h1 className="font-serif-display text-[28px] font-bold leading-tight text-[#111111] truncate">
            {profile.businessName}
          </h1>
          <button
            onClick={() => logoInputRef.current?.click()}
            className="text-[#B33A2B] font-semibold text-[15px] mt-1 hover:underline"
          >
            {profile.logoPreview ? "Change logo" : "Add a logo"}
          </button>
          <input
            ref={logoInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleLogoUpload}
          />
        </div>
      </section>

      {/* Editable Profile Rows */}
      <section className="divide-y divide-[#DFD8CE]">
        <ProfileRow
          label="Your name"
          value={profile.firstName || "Add your name"}
          muted={!profile.firstName}
          onClick={() => openEditor("firstName")}
        />
        <ProfileRow
          label="Business name"
          value={profile.businessName}
          onClick={() => openEditor("businessName")}
        />
        <ProfileRow
          label="What you do"
          value={getCategoryLabel(profile.category)}
          onClick={() => openEditor("category")}
        />
        <ProfileRow
          label="WhatsApp number in your reels"
          value={formattedWhatsApp}
          muted={!profile.whatsappNumber}
          onClick={() => openEditor("whatsappNumber")}
        />
        <div className="py-4">
          <p className="text-[#6F6A63] text-[14px] leading-snug">Google account</p>
          <p
            className={`text-[16px] font-semibold mt-0.5 truncate ${
              googleAccountEmail ? "text-[#111111]" : "text-[#8A847C]"
            }`}
          >
            {googleAccountEmail || "Not signed in"}
          </p>
        </div>
        <ProfileRow
          label="Credits"
          value={creditsSummary}
          onClick={() => openEditor("credits")}
        />
        <ProfileRow
          label="Connected social accounts"
          value="Verify & manage handles"
          onClick={() => router.push("/settings/connections")}
        />
      </section>

      {/* Account Actions */}
      <section className="mt-8 border-t border-[#DFD8CE]">
        <button
          onClick={() => setConfirmAction("signout")}
          className="w-full flex items-center justify-between py-5 text-left hover:opacity-75 transition"
        >
          <span className="flex items-center gap-3.5 text-[#111111] font-semibold text-[16px]">
            <LogOut className="w-5 h-5" />
            Sign out
          </span>
          <ChevronRight className="w-5 h-5 text-[#6F6A63]" />
        </button>

        <button
          onClick={() => setConfirmAction("delete")}
          className="w-full flex items-center gap-3.5 py-4 text-left text-[#B33A2B] font-semibold text-[16px] hover:opacity-75 transition"
        >
          <Trash2 className="w-5 h-5" />
          Delete my account
        </button>
      </section>

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-[#111111] text-white text-[13px] font-medium px-4 py-2.5 rounded-full shadow-lg z-50">
          {toast}
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 bg-black/45 flex items-end sm:items-center justify-center z-50 p-4">
          <div className="w-full max-w-[390px] bg-[#FAF8F5] rounded-3xl p-6 shadow-2xl">
            <h2 className="font-serif-display text-[24px] font-bold text-[#111111]">
              {confirmAction === "signout" ? "Sign out?" : "Delete your account?"}
            </h2>
            <p className="text-[#5C5852] text-[14px] mt-2 leading-relaxed">
              {confirmAction === "signout"
                ? "You can come back anytime. Your saved demo details will stay on this device."
                : "This clears your saved profile and demo reels from this device."}
            </p>
            <div className="flex flex-col gap-2.5 mt-6">
              <button
                onClick={confirmAction === "signout" ? handleSignOut : handleDeleteAccount}
                className={`w-full py-3.5 rounded-full font-semibold text-white transition ${
                  confirmAction === "delete"
                    ? "bg-[#B33A2B] hover:bg-[#993022]"
                    : "bg-[#111111] hover:bg-black/90"
                }`}
              >
                {confirmAction === "signout" ? "Sign out" : "Delete my account"}
              </button>
              <button
                onClick={() => setConfirmAction(null)}
                className="w-full py-2.5 text-[#111111] font-medium text-[15px]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProfileRow({
  label,
  value,
  muted,
  onClick,
}: {
  label: string;
  value: string;
  muted?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center justify-between py-4 text-left hover:bg-black/[0.02] transition"
    >
      <div className="min-w-0 pr-3">
        <p className="text-[#6F6A63] text-[14px] leading-snug">{label}</p>
        <p
          className={`text-[16px] font-semibold mt-0.5 truncate ${
            muted ? "text-[#8A847C]" : "text-[#111111]"
          }`}
        >
          {value}
        </p>
      </div>
      <ChevronRight className="w-5 h-5 text-[#6F6A63] shrink-0" />
    </button>
  );
}
