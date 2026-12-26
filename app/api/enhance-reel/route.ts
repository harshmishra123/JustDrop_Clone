import { NextResponse } from "next/server";
import { buildFallbackEditPlan, type GeminiEditPlan } from "@/lib/reelTypes";

const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
const FALLBACK_GEMINI_MODELS = ["gemini-3.5-flash", "gemini-3.1-flash-lite"];

interface EnhanceRequestBody {
  title?: string;
  duration?: string;
  businessName?: string;
  category?: string;
  whatsappNumber?: string;
  musicOn?: boolean;
  captionsOn?: boolean;
  photoCount?: number;
  clipCount?: number;
  userPrompt?: string;
  targetLength?: "auto" | "10" | "15" | "30" | "full";
  language?: "auto" | "hindi" | "marathi" | "english";
  reelStyle?: "shop" | "founder";
  frameDataUrl?: string;
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function isValidHex(val: unknown): val is string {
  return typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

export async function POST(req: Request) {
  let body: EnhanceRequestBody = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const title = (body.title || "Product showcase").trim();
  const duration = body.duration || "0:30";
  const businessName = (body.businessName || "Your brand").trim();
  const category = body.category || "other";
  const whatsappNumber = body.whatsappNumber || "";
  const musicOn = body.musicOn !== false;
  const captionsOn = body.captionsOn !== false;
  const photoCount = Math.max(0, Math.min(6, Number(body.photoCount) || 0));
  const clipCount = Math.max(0, Math.min(3, Number(body.clipCount) || 0));
  const userPrompt = (body.userPrompt || "").trim().slice(0, 600);
  const targetLength = body.targetLength || "auto";
  const language = body.language || "auto";
  const reelStyle = body.reelStyle || "shop";

  const apiKey = (process.env.GEMINI_API_KEY || "").trim().replace(/^["']|["']$/g, "");
  if (!apiKey || apiKey === "your_gemini_api_key") {
    const plan = buildFallbackEditPlan({
      title,
      businessName,
      category,
      whatsappNumber,
      musicOn,
      captionsOn,
      userPrompt,
      targetLength,
      reason: "GEMINI_API_KEY is not set — showing smart demo edit plan.",
    });
    return NextResponse.json({ success: true, editPlan: plan });
  }

  try {
    const promptText = `You are an expert short-form vertical reel editor for small businesses.
Analyze the attached video frame (if provided) and create a studio-grade enhancement and editing plan for this reel.

Details:
- Video title: "${title}"
- Duration: ${duration}
- Business name: "${businessName}"
- Category: "${category}"
- WhatsApp CTA available: ${whatsappNumber ? "yes" : "no"}
- Background music enabled: ${musicOn ? "yes" : "no"}
- Auto-captions enabled: ${captionsOn ? "yes" : "no"}
- Extra product photos to weave in as B-roll: ${photoCount}
- Extra video clips to weave in as B-roll: ${clipCount}
- Target reel length: ${targetLength}
- Language: ${language === "auto" ? "auto-detect" : language}
- Reel style: ${reelStyle === "founder" ? "Founder (focus on speaker talking)" : "Shop (focus on products and prices)"}
${userPrompt ? `- User's custom reel prompt: "${userPrompt}"` : ""}

Return strictly valid JSON with these keys:
- "headline": punchy 2-word uppercase cover headline (e.g. "PURE SILK")
- "hookCaption": short 1-sentence opening hook caption
- "captions": array of 3 timed captions covering 0..100 of the reel duration, each { "startPct": number, "endPct": number, "text": string, "highlightWord": string } (return [] if auto-captions disabled)
- "accentColor": 6-digit hex color matching the visual tone (e.g. "#F2CF66")
- "backdropColor": rich dark complementary 6-digit hex color (e.g. "#5B0F1E")
- "colorGrade": { "saturate": 0.95..1.35, "contrast": 0.95..1.25, "brightness": 0.95..1.15, "sepia": 0..0.15 }
- "musicMood": short description of the ideal background music mood (or voice-only mix if music disabled)
- "suggestedCaption": ready-to-post social media caption with 4-5 relevant hashtags
- "enhancementNotes": array of 4 concise bullet strings explaining the edits made (color grading, pacing, captions, CTA)`;

    const parts: Array<Record<string, unknown>> = [{ text: promptText }];

    // Attach real base64 JPEG keyframe when provided so Gemini sees the video!
    if (typeof body.frameDataUrl === "string" && body.frameDataUrl.startsWith("data:image/")) {
      const match = body.frameDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (match) {
        parts.push({
          inline_data: {
            mime_type: match[1],
            data: match[2],
          },
        });
      }
    }

    const candidateModels = Array.from(
      new Set([DEFAULT_GEMINI_MODEL, "gemini-3.5-flash-lite", ...FALLBACK_GEMINI_MODELS])
    );

    let data: {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      }>;
    } | null = null;
    let activeModel = DEFAULT_GEMINI_MODEL;
    let lastStatus = 0;

    for (const tryModel of candidateModels) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        tryModel
      )}:generateContent`;

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.7,
          },
        }),
      });

      if (response.ok) {
        data = await response.json();
        activeModel = tryModel;
        break;
      }

      lastStatus = response.status;
      if (response.status !== 404 && response.status !== 429 && response.status !== 503) {
        break;
      }
    }

    if (!data) {
      const plan = buildFallbackEditPlan({
        title,
        businessName,
        category,
        whatsappNumber,
        musicOn,
        captionsOn,
        userPrompt,
        targetLength,
        reason: `Gemini API returned HTTP ${lastStatus} — used demo fallback. Check GEMINI_API_KEY / GEMINI_MODEL.`,
      });
      return NextResponse.json({ success: true, editPlan: plan });
    }

    const resParts = data?.candidates?.[0]?.content?.parts || [];
    const rawJsonText =
      resParts.find((p) => !p.thought && typeof p.text === "string")?.text ||
      resParts.find((p) => typeof p.text === "string")?.text ||
      "";

    const parsed = JSON.parse(rawJsonText);
    const fallback = buildFallbackEditPlan({
      title,
      businessName,
      category,
      whatsappNumber,
      musicOn,
      captionsOn,
      userPrompt,
      targetLength,
    });

    const editPlan: GeminiEditPlan = {
      editMode: "gemini",
      model: activeModel,
      headline:
        typeof parsed.headline === "string" && parsed.headline.trim()
          ? parsed.headline.trim().toUpperCase().slice(0, 24)
          : fallback.headline,
      hookCaption:
        typeof parsed.hookCaption === "string" && parsed.hookCaption.trim()
          ? parsed.hookCaption.trim()
          : fallback.hookCaption,
      captions:
        !captionsOn
          ? []
          : Array.isArray(parsed.captions) && parsed.captions.length > 0
            ? parsed.captions.slice(0, 5).map((c: Record<string, unknown>, idx: number, arr: unknown[]) => ({
                startPct: clampNumber(c.startPct, 0, 100, Math.round((idx / arr.length) * 100)),
                endPct: clampNumber(c.endPct, 0, 100, Math.round(((idx + 1) / arr.length) * 100)),
                text: typeof c.text === "string" ? c.text.trim() : "",
                highlightWord: typeof c.highlightWord === "string" ? c.highlightWord.trim() : "",
              }))
            : fallback.captions,
      accentColor: isValidHex(parsed.accentColor) ? parsed.accentColor : fallback.accentColor,
      backdropColor: isValidHex(parsed.backdropColor) ? parsed.backdropColor : fallback.backdropColor,
      colorGrade: {
        saturate: clampNumber(parsed?.colorGrade?.saturate, 0.9, 1.4, fallback.colorGrade.saturate),
        contrast: clampNumber(parsed?.colorGrade?.contrast, 0.9, 1.3, fallback.colorGrade.contrast),
        brightness: clampNumber(parsed?.colorGrade?.brightness, 0.9, 1.2, fallback.colorGrade.brightness),
        sepia: clampNumber(parsed?.colorGrade?.sepia, 0, 0.2, fallback.colorGrade.sepia),
      },
      musicMood:
        typeof parsed.musicMood === "string" && parsed.musicMood.trim()
          ? parsed.musicMood.trim()
          : fallback.musicMood,
      suggestedCaption:
        typeof parsed.suggestedCaption === "string" && parsed.suggestedCaption.trim()
          ? parsed.suggestedCaption.trim()
          : fallback.suggestedCaption,
      enhancementNotes:
        Array.isArray(parsed.enhancementNotes) && parsed.enhancementNotes.length > 0
          ? parsed.enhancementNotes
              .filter((n: unknown): n is string => typeof n === "string" && n.trim().length > 0)
              .slice(0, 5)
          : fallback.enhancementNotes,
      statusNote: `Enhanced live with ${activeModel}`,
    };

    return NextResponse.json({ success: true, editPlan });
  } catch {
    const plan = buildFallbackEditPlan({
      title,
      businessName,
      category,
      whatsappNumber,
      musicOn,
      captionsOn,
      reason: "Gemini request failed — used demo edit plan. Check server logs for details.",
    });
    return NextResponse.json({ success: true, editPlan: plan });
  }
}
