export interface CategoryOption {
  id: string;
  label: string;
  bg: string;
  emoji: string;
}

export const CATEGORIES: CategoryOption[] = [
  { id: "clothes", label: "Clothes", bg: "bg-[#F9E4DC]", emoji: "👕" },
  { id: "jewellery", label: "Jewellery", bg: "bg-[#F9EBC4]", emoji: "💍" },
  { id: "home", label: "Home and textiles", bg: "bg-[#D9EAE7]", emoji: "🛋️" },
  { id: "medical", label: "Medical and clinic", bg: "bg-[#F8DFDF]", emoji: "🧰" },
  { id: "beauty", label: "Beauty", bg: "bg-[#F7DFE8]", emoji: "💄" },
  { id: "electronics", label: "Electronics", bg: "bg-[#EAE7E1]", emoji: "🎧" },
  { id: "realestate", label: "Real estate", bg: "bg-[#DBE9E5]", emoji: "🏠" },
  { id: "coaching", label: "Coaching", bg: "bg-[#EFE4CC]", emoji: "🎓" },
  { id: "creator", label: "Creator or founder", bg: "bg-[#E9E0F0]", emoji: "🎤" },
  { id: "other", label: "Other business", bg: "bg-[#F4EAE0]", emoji: "🏪" },
];

export interface UserProfile {
  email: string;
  photoUrl: string;
  firstName: string;
  businessName: string;
  category: string;
  phone: string;
  whatsappNumber: string;
  logoPreview: string;
  credits: number;
  paidCredits: number;
  lastFreeCreditDate: string; // YYYY-MM-DD (local date)
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getNextResetLabel(): string {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
  const diffMs = Math.max(0, midnight.getTime() - now.getTime());
  const hrs = Math.floor(diffMs / (1000 * 60 * 60));
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

export const DEFAULT_PROFILE: UserProfile = {
  email: "",
  photoUrl: "",
  firstName: "",
  businessName: "Your business",
  category: "other",
  phone: "",
  whatsappNumber: "",
  logoPreview: "",
  credits: 1,
  paidCredits: 0,
  lastFreeCreditDate: "",
};

export function getCategoryLabel(categoryId: string): string {
  const match = CATEGORIES.find((c) => c.id === categoryId);
  return match ? match.label : categoryId || "Other business";
}

export function extractLocalDigits(raw: string): string {
  const digits = (raw || "").replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length > 10) {
    return digits.slice(2, 12);
  }
  return digits.slice(0, 10);
}

export function formatIndianPhone(raw: string): string {
  const digits = extractLocalDigits(raw);
  if (!digits) return "";
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return `+91 ${digits}`;
}

export function loadProfile(): UserProfile {
  if (typeof window === "undefined") return { ...DEFAULT_PROFILE };
  const today = getTodayDateKey();
  try {
    const raw = JSON.parse(localStorage.getItem("justdrop_profile") || "{}");
    let credits = typeof raw.credits === "number" ? raw.credits : DEFAULT_PROFILE.credits;
    const paidCredits =
      typeof raw.paidCredits === "number" ? raw.paidCredits : DEFAULT_PROFILE.paidCredits;
    let lastFreeCreditDate =
      typeof raw.lastFreeCreditDate === "string" ? raw.lastFreeCreditDate : "";
    let grantedDailyCredit = false;

    // Grant 1 fresh free credit automatically on each new calendar day
    if (lastFreeCreditDate !== today) {
      credits = Math.max(credits, 1);
      lastFreeCreditDate = today;
      grantedDailyCredit = true;
    }

    const profile: UserProfile = {
      email: typeof raw.email === "string" ? raw.email : DEFAULT_PROFILE.email,
      photoUrl: typeof raw.photoUrl === "string" ? raw.photoUrl : DEFAULT_PROFILE.photoUrl,
      firstName: typeof raw.firstName === "string" ? raw.firstName : DEFAULT_PROFILE.firstName,
      businessName:
        typeof raw.businessName === "string" && raw.businessName.trim()
          ? raw.businessName
          : DEFAULT_PROFILE.businessName,
      category:
        typeof raw.category === "string" && raw.category ? raw.category : DEFAULT_PROFILE.category,
      phone: typeof raw.phone === "string" && raw.phone.trim() ? raw.phone : DEFAULT_PROFILE.phone,
      whatsappNumber:
        typeof raw.whatsappNumber === "string"
          ? raw.whatsappNumber
          : DEFAULT_PROFILE.whatsappNumber,
      logoPreview: typeof raw.logoPreview === "string" ? raw.logoPreview : "",
      credits,
      paidCredits,
      lastFreeCreditDate,
    };

    if (grantedDailyCredit) {
      localStorage.setItem("justdrop_profile", JSON.stringify(profile));
    }

    return profile;
  } catch {
    return { ...DEFAULT_PROFILE, lastFreeCreditDate: today };
  }
}

export function saveProfile(updates: Partial<UserProfile>): UserProfile {
  const current = loadProfile();
  const next: UserProfile = { ...current, ...updates };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("justdrop_profile", JSON.stringify(next));
    } catch {}
  }
  return next;
}

export function consumeOneCredit(): { ok: boolean; profile: UserProfile } {
  const current = loadProfile();
  if (current.credits > 0) {
    return { ok: true, profile: saveProfile({ credits: current.credits - 1 }) };
  }
  if (current.paidCredits > 0) {
    return { ok: true, profile: saveProfile({ paidCredits: current.paidCredits - 1 }) };
  }
  return { ok: false, profile: current };
}
