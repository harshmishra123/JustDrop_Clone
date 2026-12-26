"use client";
import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ImagePlus, Loader2 } from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import { auth, isFirebaseConfigured } from "@/lib/firebase";
import { CATEGORIES, extractLocalDigits } from "@/lib/profile";

export default function OnboardingPage() {
  const router = useRouter();
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [step, setStep] = useState(1);
  const [firstName, setFirstName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [category, setCategory] = useState("");
  const [logoPreview, setLogoPreview] = useState("");
  const [whatsapp, setWhatsapp] = useState("");

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user) {
        router.replace("/auth");
        return;
      }
      if (user.displayName) {
        const googleFirst = user.displayName.trim().split(/\s+/)[0] || "";
        if (googleFirst) {
          setFirstName((prev) => prev || googleFirst);
        }
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [router]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("justdrop_profile") || "{}");
      if (saved.firstName) setFirstName(saved.firstName);
      if (saved.businessName) setBusinessName(saved.businessName);
      if (saved.category) setCategory(saved.category);
      if (saved.logoPreview) setLogoPreview(saved.logoPreview);
      if (saved.whatsappNumber) setWhatsapp(extractLocalDigits(saved.whatsappNumber));
      else if (saved.phone) setWhatsapp(extractLocalDigits(saved.phone));
    } catch {}
  }, []);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setLogoPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const saveAndNext = async (finish = false, skipWhatsapp = false) => {
    try {
      const existing = JSON.parse(localStorage.getItem("justdrop_profile") || "{}");
      localStorage.setItem(
        "justdrop_profile",
        JSON.stringify({
          ...existing,
          firstName,
          businessName,
          category,
          logoPreview,
          whatsappNumber: skipWhatsapp ? "" : `+91${extractLocalDigits(whatsapp)}`,
        })
      );
    } catch {}

    const uid = isFirebaseConfigured ? auth?.currentUser?.uid : null;
    if (uid) {
      try {
        await fetch("/api/user", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firebaseUid: uid,
            email: auth?.currentUser?.email || undefined,
            photoUrl: auth?.currentUser?.photoURL || undefined,
            firstName,
            businessName,
            category,
            whatsappNumber: skipWhatsapp ? "" : `+91${extractLocalDigits(whatsapp)}`,
          }),
        });
      } catch {}
    }
    if (finish) router.push("/dashboard");
    else setStep((s) => s + 1);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#5C5852]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen px-6 pt-6 pb-8 flex flex-col justify-between">
      <div>
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          {step > 1 ? (
            <button onClick={() => setStep((s) => s - 1)}>
              <ArrowLeft className="w-6 h-6 text-[#111111]" />
            </button>
          ) : (
            <button onClick={() => router.push("/")} aria-label="Back to home">
              <ArrowLeft className="w-6 h-6 text-[#111111]" />
            </button>
          )}
          <span className="font-mono-label text-[12px] text-[#5C5852]">
            {step <= 4 ? `${step} OF 4${step === 4 ? " · OPTIONAL" : ""}` : "LAST · OPTIONAL"}
          </span>
        </div>

        {/* Step 1: Name */}
        {step === 1 && (
          <>
            <h1 className="font-serif-display text-[32px] font-bold mb-6">What is your name?</h1>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Your first name"
              className="w-full bg-[#FAF8F5] border border-[#DDD6CC] rounded-2xl px-4 py-4 outline-none text-[16px]"
            />
          </>
        )}

        {/* Step 2: Business Name */}
        {step === 2 && (
          <>
            <h1 className="font-serif-display text-[32px] font-bold leading-tight mb-6">
              What is your business called?
            </h1>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Shop or brand name"
              className="w-full bg-[#FAF8F5] border border-[#DDD6CC] rounded-2xl px-4 py-4 outline-none text-[16px]"
            />
            <p className="text-[#5C5852] text-[13px] mt-3">This name can appear in your reels.</p>
          </>
        )}

        {/* Step 3: Category Grid */}
        {step === 3 && (
          <>
            <h1 className="font-serif-display text-[32px] font-bold mb-5">What do you do?</h1>
            <div className="grid grid-cols-2 gap-3 pb-4">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setCategory(cat.id)}
                  className={`${cat.bg} relative h-28 rounded-2xl p-3.5 text-left flex flex-col justify-between transition border-2 ${
                    category === cat.id ? "border-[#111111]" : "border-transparent"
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

        {/* Step 4: Logo */}
        {step === 4 && (
          <div className="flex flex-col items-center">
            <h1 className="font-serif-display text-[32px] font-bold self-start mb-8">
              Add your logo
            </h1>
            <label className="w-36 h-36 border-2 border-dashed border-[#A8A29A] rounded-3xl flex items-center justify-center cursor-pointer hover:bg-black/5 transition overflow-hidden">
              {logoPreview ? (
                <img src={logoPreview} alt="Logo preview" className="w-full h-full object-cover" />
              ) : (
                <ImagePlus className="w-9 h-9 text-[#111111]" />
              )}
              <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            </label>
            <p className="text-center text-[#5C5852] text-[14px] mt-5 max-w-[260px]">
              Your logo goes on your reels, and its colours tint the app.
            </p>
            <div className="w-full bg-[#FAF8F5] rounded-2xl p-3.5 flex items-center gap-3.5 mt-6">
              {logoPreview ? (
                <img
                  src={logoPreview}
                  alt="Logo"
                  className="w-11 h-11 rounded-xl object-cover"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-[#111111] text-white font-serif-display font-bold text-xl flex items-center justify-center">
                  {businessName ? businessName[0].toUpperCase() : "Z"}
                </div>
              )}
              <span className="text-[14px] text-[#5C5852]">
                {logoPreview ? "Logo ready to use." : "No logo? We use this sign for now."}
              </span>
            </div>
          </div>
        )}

        {/* Step 5: WhatsApp */}
        {step === 5 && (
          <>
            <h1 className="font-serif-display text-[32px] font-bold leading-tight mb-6">
              WhatsApp number to show in your reels
            </h1>
            <div className="flex items-center bg-[#FAF8F5] border border-[#DDD6CC] rounded-2xl px-4 py-4">
              <span className="font-medium pr-3 border-r border-[#DDD6CC]">+91</span>
              <input
                type="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className="flex-1 bg-transparent pl-3 outline-none text-[16px]"
              />
            </div>
            <p className="text-[#5C5852] text-[13px] mt-3 leading-relaxed">
              Optional. Customers can message you on this number directly from your reels.
            </p>
          </>
        )}
      </div>

      {/* Bottom Action Buttons */}
      <div className="pt-4">
        {step <= 3 && (
          <button
            disabled={
              (step === 1 && !firstName) || (step === 2 && !businessName) || (step === 3 && !category)
            }
            onClick={() => saveAndNext()}
            className="w-full py-4 rounded-full font-semibold transition disabled:bg-[#DBD6CC] disabled:text-[#6B665F] bg-[#111111] text-white"
          >
            Next
          </button>
        )}

        {step === 4 && (
          <div className="flex flex-col gap-3">
            <button
              onClick={() => saveAndNext()}
              className="w-full py-4 bg-[#111111] text-white rounded-full font-semibold"
            >
              Add logo
            </button>
            <button
              onClick={() => setStep(5)}
              className="w-full py-2 text-[#111111] font-medium text-[15px]"
            >
              Skip for now
            </button>
          </div>
        )}

        {step === 5 && (
          <div className="flex flex-col gap-3">
            <button
              onClick={() => saveAndNext(true, false)}
              className="w-full py-4 bg-[#111111] text-white rounded-full font-semibold"
            >
              Finish
            </button>
            <button
              onClick={() => saveAndNext(true, true)}
              className="w-full py-2 text-[#111111] font-medium text-[15px]"
            >
              Do not show a number
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
