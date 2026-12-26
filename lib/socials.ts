export type SocialPlatformId =
  | "instagram"
  | "youtube"
  | "tiktok"
  | "facebook"
  | "linkedin"
  | "threads"
  | "pinterest"
  | "bluesky"
  | "telegram"
  | "discord";

export interface SocialPlatformDef {
  id: SocialPlatformId;
  name: string;
  formatLabel: string;
  placeholder: string;
  badgeBg: string;
  badgeText: string;
  shortCode: string;
}

export const SOCIAL_PLATFORMS: SocialPlatformDef[] = [
  {
    id: "instagram",
    name: "Instagram",
    formatLabel: "Reels",
    placeholder: "@yourbrand",
    badgeBg: "bg-[#FCE7F3]",
    badgeText: "text-[#9D174D]",
    shortCode: "IG",
  },
  {
    id: "youtube",
    name: "YouTube",
    formatLabel: "Shorts",
    placeholder: "@yourchannel",
    badgeBg: "bg-[#FEE2E2]",
    badgeText: "text-[#B91C1C]",
    shortCode: "YT",
  },
  {
    id: "tiktok",
    name: "TikTok",
    formatLabel: "Video",
    placeholder: "@yourhandle",
    badgeBg: "bg-[#EAE7E1]",
    badgeText: "text-[#111111]",
    shortCode: "TT",
  },
  {
    id: "facebook",
    name: "Facebook",
    formatLabel: "Reels",
    placeholder: "fb.com/yourpage",
    badgeBg: "bg-[#DBEAFE]",
    badgeText: "text-[#1D4ED8]",
    shortCode: "FB",
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    formatLabel: "Video",
    placeholder: "in/yourbrand",
    badgeBg: "bg-[#E0F2FE]",
    badgeText: "text-[#0369A1]",
    shortCode: "IN",
  },
  {
    id: "threads",
    name: "Threads",
    formatLabel: "Video",
    placeholder: "@yourhandle",
    badgeBg: "bg-[#F3F4F6]",
    badgeText: "text-[#111827]",
    shortCode: "TH",
  },
  {
    id: "pinterest",
    name: "Pinterest",
    formatLabel: "Video Pin",
    placeholder: "@yourbrand",
    badgeBg: "bg-[#FEE2E2]",
    badgeText: "text-[#991B1B]",
    shortCode: "PI",
  },
  {
    id: "bluesky",
    name: "Bluesky",
    formatLabel: "Video",
    placeholder: "you.bsky.social",
    badgeBg: "bg-[#E0F2FE]",
    badgeText: "text-[#0284C7]",
    shortCode: "BS",
  },
  {
    id: "telegram",
    name: "Telegram",
    formatLabel: "Video",
    placeholder: "@yourchannel",
    badgeBg: "bg-[#DBEAFE]",
    badgeText: "text-[#0369A1]",
    shortCode: "TG",
  },
  {
    id: "discord",
    name: "Discord",
    formatLabel: "Video",
    placeholder: "your-server",
    badgeBg: "bg-[#E0E7FF]",
    badgeText: "text-[#3730A3]",
    shortCode: "DC",
  },
];

export interface ConnectedSocial {
  id: SocialPlatformId;
  connected: boolean;
  handle: string;
}

export type SocialAccountsMap = Record<SocialPlatformId, ConnectedSocial>;

export function defaultSocialAccounts(): SocialAccountsMap {
  return {
    instagram: { id: "instagram", connected: false, handle: "" },
    youtube: { id: "youtube", connected: false, handle: "" },
    tiktok: { id: "tiktok", connected: false, handle: "" },
    facebook: { id: "facebook", connected: false, handle: "" },
    linkedin: { id: "linkedin", connected: false, handle: "" },
    threads: { id: "threads", connected: false, handle: "" },
    pinterest: { id: "pinterest", connected: false, handle: "" },
    bluesky: { id: "bluesky", connected: false, handle: "" },
    telegram: { id: "telegram", connected: false, handle: "" },
    discord: { id: "discord", connected: false, handle: "" },
  };
}

export function loadSocialAccounts(): SocialAccountsMap {
  const defaults = defaultSocialAccounts();
  if (typeof window === "undefined") return defaults;
  try {
    const saved = JSON.parse(localStorage.getItem("justdrop_socials") || "{}");
    const next = { ...defaults };
    for (const p of SOCIAL_PLATFORMS) {
      const entry = saved[p.id];
      if (entry && typeof entry === "object") {
        next[p.id] = {
          id: p.id,
          connected: Boolean(entry.connected && entry.handle),
          handle: typeof entry.handle === "string" ? entry.handle : "",
        };
      }
    }
    return next;
  } catch {
    return defaults;
  }
}

export function saveSocialAccounts(accounts: SocialAccountsMap): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem("justdrop_socials", JSON.stringify(accounts));
  } catch {}
}

export function getPlatformName(id: string): string {
  const found = SOCIAL_PLATFORMS.find((p) => p.id === id);
  if (found) return found.name;
  if (id === "x" || id === "twitter") return "X";
  return id;
}
