import type { SocialPlatformId } from "@/lib/socials";

export type CaptionStyle = "bold-outline" | "boxed" | "minimal";
export type CaptionPosition = "bottom" | "center";
export type TargetLengthOption = "auto" | "10" | "15" | "30" | "full";
export type ReelLanguage = "auto" | "hindi" | "marathi" | "english";
export type ReelStyle = "shop" | "founder";

export interface ReelSegment {
  startSec: number;
  endSec: number;
  reason?: string;
}

export interface TimedCaption {
  startPct: number; // 0..100
  endPct: number;   // 0..100
  startSec?: number;
  endSec?: number;
  text: string;
  highlightWord: string;
}

export interface ColorGrade {
  saturate: number;   // e.g. 1.15
  contrast: number;   // e.g. 1.08
  brightness: number; // e.g. 1.04
  sepia: number;      // e.g. 0.04
}

export interface GeminiEditPlan {
  editMode: "gemini" | "demo";
  model: string;
  headline: string;
  hookCaption: string;
  captions: TimedCaption[];
  segments?: ReelSegment[];
  captionStyle?: CaptionStyle;
  captionPosition?: CaptionPosition;
  cutSummary?: string;
  transcript?: string;
  userPrompt?: string;
  language?: ReelLanguage;
  reelStyle?: ReelStyle;
  accentColor: string;
  backdropColor: string;
  colorGrade: ColorGrade;
  musicMood: string;
  suggestedCaption: string;
  enhancementNotes: string[];
  statusNote?: string;
}

export interface RenderMeta {
  engine: "ffmpeg";
  resolution: string;
  durationSec: number;
  originalDurationSec?: number;
  segmentsKept?: number;
  cutSummary?: string;
  userPrompt?: string;
  language?: ReelLanguage;
  reelStyle?: ReelStyle;
  captionStyle?: CaptionStyle;
  brollCount: number;
  usedMusicTrack: boolean;
  captionSource?: "gemini-audio" | "gemini-plan" | "demo-plan" | "off";
  captionCount?: number;
  renderedAt: string;
}

export interface DemoReel {
  id: string;
  title: string;
  duration: string;
  status: string;
  thumb: string;
  createdAt: string;
  publishedTo?: SocialPlatformId[];
  hasUploadedVideo?: boolean;
  hasRenderedVideo?: boolean;
  renderMeta?: RenderMeta;
  videoUrl?: string;
  editPlan?: GeminiEditPlan;
}

export function parsePromptStyleHints(userPrompt: string | undefined): {
  accentColor?: string;
  backdropColor?: string;
  captionStyle?: CaptionStyle;
  captionPosition?: CaptionPosition;
  colorGradeDelta?: Partial<ColorGrade>;
} {
  const p = (userPrompt || "").toLowerCase();
  if (!p) return {};

  let accentColor: string | undefined;
  let backdropColor: string | undefined;
  if (/yellow|gold/.test(p)) accentColor = "#FACC15";
  else if (/red|crimson/.test(p)) accentColor = "#F87171";
  else if (/pink|rose/.test(p)) accentColor = "#F472B6";
  else if (/green|emerald|mint/.test(p)) accentColor = "#34D399";
  else if (/blue|cyan|sky/.test(p)) accentColor = "#38BDF8";
  else if (/orange|warm/.test(p)) accentColor = "#FB923C";
  else if (/white|clean/.test(p)) accentColor = "#FFFFFF";

  if (/dark|moody|cinematic|luxury|royal/.test(p)) backdropColor = "#141016";
  else if (/maroon|wine|bridal|saree/.test(p)) backdropColor = "#5B0F1E";

  let captionStyle: CaptionStyle | undefined;
  if (/box|pill|capcut|background|highlight box/.test(p)) captionStyle = "boxed";
  else if (/minimal|subtle|clean caption|simple/.test(p)) captionStyle = "minimal";
  else if (/bold|outline|punchy|pop/.test(p)) captionStyle = "bold-outline";

  let captionPosition: CaptionPosition | undefined;
  if (/center|centre|middle/.test(p)) captionPosition = "center";
  else if (/bottom|lower/.test(p)) captionPosition = "bottom";

  const colorGradeDelta: Partial<ColorGrade> = {};
  if (/vintage|retro|warm|sepia/.test(p)) {
    colorGradeDelta.sepia = 0.12;
    colorGradeDelta.saturate = 1.15;
    colorGradeDelta.contrast = 1.06;
  } else if (/vibrant|vivid|punchy|energetic|pop/.test(p)) {
    colorGradeDelta.saturate = 1.28;
    colorGradeDelta.contrast = 1.14;
    colorGradeDelta.brightness = 1.04;
  } else if (/bright|airy|clean/.test(p)) {
    colorGradeDelta.brightness = 1.09;
    colorGradeDelta.contrast = 1.04;
    colorGradeDelta.saturate = 1.08;
  } else if (/moody|dark|luxury|cinematic/.test(p)) {
    colorGradeDelta.contrast = 1.18;
    colorGradeDelta.brightness = 0.96;
    colorGradeDelta.saturate = 1.12;
  }

  return { accentColor, backdropColor, captionStyle, captionPosition, colorGradeDelta };
}

export function buildFallbackEditPlan(input: {
  title: string;
  businessName?: string;
  category?: string;
  whatsappNumber?: string;
  musicOn?: boolean;
  captionsOn?: boolean;
  userPrompt?: string;
  targetLength?: TargetLengthOption;
  reason?: string;
}): GeminiEditPlan {
  const cleanTitle = (input.title || "Featured product").trim();
  const brand = (input.businessName || "Your brand").trim();
  const words = cleanTitle.toUpperCase().split(/\s+/).filter(Boolean);
  const headline = words.slice(0, 2).join(" ") || "NEW DROP";
  const keyWord = cleanTitle.split(/\s+/).find((w) => w.length > 3) || cleanTitle;

  const isFashion =
    input.category === "clothes" ||
    input.category === "jewellery" ||
    /saree|banarasi|silk|kurta|dress|gold/i.test(cleanTitle);

  const hints = parsePromptStyleHints(input.userPrompt);
  const accentColor = hints.accentColor || (isFashion ? "#F2CF66" : "#F26B3A");
  const backdropColor = hints.backdropColor || (isFashion ? "#5B0F1E" : "#1C1917");
  const captionStyle: CaptionStyle = hints.captionStyle || "bold-outline";
  const captionPosition: CaptionPosition = hints.captionPosition || "bottom";

  const captions: TimedCaption[] =
    input.captionsOn === false
      ? []
      : [
          {
            startPct: 0,
            endPct: 33,
            text: `Look closely at this ${cleanTitle}.`,
            highlightWord: keyWord,
          },
          {
            startPct: 33,
            endPct: 68,
            text: `Handpicked quality by ${brand}.`,
            highlightWord: brand,
          },
          {
            startPct: 68,
            endPct: 100,
            text: input.whatsappNumber
              ? "Message us on WhatsApp to order today!"
              : "Tap to explore more from our collection!",
            highlightWord: input.whatsappNumber ? "WhatsApp" : "collection",
          },
        ];

  const hashtags = isFashion
    ? "#Reels #Handcrafted #IndianFashion #ShopSmall #MadeWithJustDrop"
    : "#Reels #SmallBusiness #ProductShowcase #ShopLocal #MadeWithJustDrop";

  return {
    editMode: "demo",
    model: "demo-fallback",
    headline,
    hookCaption: `Wait till you see this ${cleanTitle}!`,
    captions,
    captionStyle,
    captionPosition,
    userPrompt: input.userPrompt?.trim() || undefined,
    accentColor,
    backdropColor,
    colorGrade: {
      saturate: hints.colorGradeDelta?.saturate ?? (isFashion ? 1.18 : 1.12),
      contrast: hints.colorGradeDelta?.contrast ?? 1.08,
      brightness: hints.colorGradeDelta?.brightness ?? 1.04,
      sepia: hints.colorGradeDelta?.sepia ?? (isFashion ? 0.05 : 0.02),
    },
    musicMood:
      input.musicOn === false
        ? "Voice-only crisp studio mix"
        : isFashion
          ? "Warm acoustic sitar & soft percussion"
          : "Upbeat modern lo-fi groove",
    suggestedCaption: `${cleanTitle} — now available at ${brand}. ${
      input.whatsappNumber ? "DM or WhatsApp us to order! " : "Send us a message to know more! "
    }${hashtags}`,
    enhancementNotes: [
      input.userPrompt?.trim()
        ? `Applied style hints from your prompt ("${input.userPrompt.trim().slice(0, 60)}")`
        : "Balanced color grading for richer highlights and warm skin tones",
      `Styled captions as ${captionStyle} (${captionPosition})`,
      "Added bold headline cover text and smooth pacing",
      input.musicOn === false
        ? "Kept clean voice-focused audio mix (music toggled off)"
        : "Matched background music mood to the product style",
    ],
    statusNote:
      input.reason ||
      "Add GEMINI_API_KEY in .env.local to enable live Gemini AI reel editing.",
  };
}
