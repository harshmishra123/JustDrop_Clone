"use client";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup } from "firebase/auth";
import { auth, isFirebaseConfigured } from "@/lib/firebase";

function getFriendlyAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || "";
  switch (code) {
    case "auth/popup-closed-by-user":
      return "Sign-in was cancelled. Tap Continue with Google to try again.";
    case "auth/popup-blocked":
      return "Your browser blocked the sign-in popup. Please allow popups for this site and try again.";
    case "auth/operation-not-allowed":
      return "Google sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method → Google).";
    case "auth/unauthorized-domain":
      return "This domain is not authorized in Firebase Authentication settings.";
    case "auth/network-request-failed":
      return "Network error during sign-in. Check your connection and try again.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using a different sign-in method.";
    default:
      return err instanceof Error ? err.message : "Google sign-in failed. Please try again.";
  }
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function getNextRouteFromLocalProfile(): "/dashboard" | "/onboarding" {
  try {
    const saved = JSON.parse(localStorage.getItem("justdrop_profile") || "{}");
    if (saved.firstName && saved.businessName && saved.category) {
      return "/dashboard";
    }
  } catch {}
  return "/onboarding";
}

export default function AuthPage() {
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(isFirebaseConfigured);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setCheckingSession(false);
      return;
    }

    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        router.replace(getNextRouteFromLocalProfile());
        return;
      }
      setCheckingSession(false);
    });

    return () => unsub();
  }, [router]);

  const handleGoogleSignIn = async () => {
    if (isSigningIn) return;
    setError("");

    if (!isFirebaseConfigured || !auth) {
      setError("Firebase is not configured. Add NEXT_PUBLIC_FIREBASE_* keys to .env.local.");
      return;
    }

    setIsSigningIn(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });

      const cred = await signInWithPopup(auth, provider);
      const user = cred.user;
      const firstName = user.displayName?.trim().split(/\s+/)[0] || "";
      const email = user.email || "";
      const photoUrl = user.photoURL || "";

      try {
        const existing = JSON.parse(localStorage.getItem("justdrop_profile") || "{}");
        localStorage.setItem(
          "justdrop_profile",
          JSON.stringify({
            ...existing,
            email,
            photoUrl,
            ...(firstName && !existing.firstName ? { firstName } : {}),
          })
        );
      } catch {}

      let nextRoute: "/dashboard" | "/onboarding" = getNextRouteFromLocalProfile();

      // Best-effort profile sync (does not block sign-in if MongoDB isn't configured yet)
      try {
        const res = await fetch("/api/user", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firebaseUid: user.uid,
            email,
            photoUrl,
            ...(firstName ? { firstName } : {}),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            user?: { firstName?: string; businessName?: string; category?: string };
          };
          if (data.user?.firstName && data.user?.businessName && data.user?.category) {
            nextRoute = "/dashboard";
          }
        }
      } catch {}

      router.replace(nextRoute);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || "";
      if (code !== "auth/cancelled-popup-request") {
        setError(getFriendlyAuthError(err));
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4EFEA]">
        <Loader2 className="w-6 h-6 animate-spin text-[#5C5852]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen px-6 pt-6 pb-10 flex flex-col justify-between bg-[#F4EFEA]">
      <div>
        <button
          onClick={() => router.push("/")}
          aria-label="Go back"
          className="mb-10 self-start"
        >
          <ArrowLeft className="w-6 h-6 text-[#111111]" />
        </button>

        <h1 className="font-serif-display text-[36px] leading-[1.1] font-bold text-[#111111]">
          Welcome to JustDrop
        </h1>
        <p className="text-[#5C5852] text-[15px] mt-3 leading-relaxed">
          Sign in with your Google account to create, edit, and publish studio-grade reels.
        </p>

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-2xl bg-[#FEF2F2] border border-[#FCA5A5] px-4 py-3 text-[#991B1B] text-[13px] leading-snug"
          >
            {error}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <button
          type="button"
          disabled={isSigningIn}
          onClick={() => void handleGoogleSignIn()}
          className="w-full py-4 px-5 bg-white border border-[#DDD6CC] hover:border-[#111111] text-[#111111] rounded-full font-semibold text-[16px] shadow-sm transition flex items-center justify-center gap-3 disabled:opacity-60"
        >
          {isSigningIn ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin text-[#5C5852]" />
              Signing in...
            </>
          ) : (
            <>
              <GoogleIcon />
              Continue with Google
            </>
          )}
        </button>
        <p className="text-center text-[#6F6A63] text-[12px] mt-1">
          Only Google sign-in is enabled. Powered by Firebase Auth.
        </p>
      </div>
    </div>
  );
}
