import { env } from "../config/env";
import type { SocialPlatform } from "../models/SocialConnection";

export interface ExchangedTokens {
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  scopes: string[];
}

export interface VerifiedAccountProfile {
  platformUserId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  accountType: string;
}

export function getCallbackUrl(platform: SocialPlatform): string {
  return `${env.backendPublicUrl}/api/social/${platform}/callback`;
}

export function assertOAuthConfigured(platform: SocialPlatform): void {
  if (platform === "instagram" || platform === "facebook") {
    if (!env.metaAppId || !env.metaAppSecret) {
      throw new Error(
        `Missing Meta OAuth credentials. Configure META_APP_ID and META_APP_SECRET to connect ${platform}.`
      );
    }
    return;
  }
  if (platform === "youtube") {
    if (!env.googleClientId || !env.googleClientSecret) {
      throw new Error(
        "Missing Google OAuth credentials. Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to connect YouTube."
      );
    }
    return;
  }
  if (platform === "tiktok") {
    if (!env.tiktokClientKey || !env.tiktokClientSecret) {
      throw new Error(
        "Missing TikTok OAuth credentials. Configure TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET to connect TikTok."
      );
    }
  }
}

export function buildAuthorizationUrl(
  platform: SocialPlatform,
  state: string,
  codeChallenge?: string
): string {
  assertOAuthConfigured(platform);
  const redirectUri = getCallbackUrl(platform);

  if (platform === "instagram") {
    const scopes = [
      "instagram_basic",
      "instagram_content_publish",
      "pages_show_list",
      "pages_read_engagement",
      "business_management",
    ];
    const params = new URLSearchParams({
      client_id: env.metaAppId,
      redirect_uri: redirectUri,
      state,
      response_type: "code",
      scope: scopes.join(","),
    });
    return `https://www.facebook.com/${env.metaGraphVersion}/dialog/oauth?${params.toString()}`;
  }

  if (platform === "facebook") {
    const scopes = [
      "pages_show_list",
      "pages_read_engagement",
      "pages_manage_posts",
      "publish_video",
    ];
    const params = new URLSearchParams({
      client_id: env.metaAppId,
      redirect_uri: redirectUri,
      state,
      response_type: "code",
      scope: scopes.join(","),
    });
    return `https://www.facebook.com/${env.metaGraphVersion}/dialog/oauth?${params.toString()}`;
  }

  if (platform === "youtube") {
    const scopes = [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly",
    ];
    const params = new URLSearchParams({
      client_id: env.googleClientId,
      redirect_uri: redirectUri,
      response_type: "code",
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
      scope: scopes.join(" "),
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  // TikTok Login Kit v2 with PKCE
  const scopes = ["user.info.basic", "video.publish", "video.upload"];
  const params = new URLSearchParams({
    client_key: env.tiktokClientKey,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes.join(","),
    state,
    ...(codeChallenge
      ? { code_challenge: codeChallenge, code_challenge_method: "S256" }
      : {}),
  });
  return `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`;
}

export async function exchangeCodeForTokens(
  platform: SocialPlatform,
  code: string,
  codeVerifier?: string | null
): Promise<ExchangedTokens> {
  assertOAuthConfigured(platform);
  const redirectUri = getCallbackUrl(platform);

  if (platform === "instagram" || platform === "facebook") {
    const tokenParams = new URLSearchParams({
      client_id: env.metaAppId,
      client_secret: env.metaAppSecret,
      redirect_uri: redirectUri,
      code,
    });
    const res = await fetch(
      `https://graph.facebook.com/${env.metaGraphVersion}/oauth/access_token?${tokenParams.toString()}`
    );
    const data = (await res.json()) as Record<string, any>;
    if (!res.ok || !data.access_token) {
      throw new Error(data?.error?.message || "Failed to exchange Meta OAuth code.");
    }

    // Upgrade short-lived token to long-lived (~60 days)
    const longParams = new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: env.metaAppId,
      client_secret: env.metaAppSecret,
      fb_exchange_token: data.access_token,
    });
    const longRes = await fetch(
      `https://graph.facebook.com/${env.metaGraphVersion}/oauth/access_token?${longParams.toString()}`
    );
    const longData = (await longRes.json()) as Record<string, any>;
    const finalToken = longRes.ok && longData.access_token ? longData.access_token : data.access_token;
    const expiresIn = longData.expires_in || data.expires_in || 60 * 60 * 24 * 60;

    return {
      accessToken: finalToken,
      expiresInSeconds: Number(expiresIn),
      scopes:
        platform === "instagram"
          ? ["instagram_basic", "instagram_content_publish", "pages_show_list"]
          : ["pages_show_list", "pages_manage_posts", "publish_video"],
    };
  }

  if (platform === "youtube") {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.googleClientId,
        client_secret: env.googleClientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    const data = (await res.json()) as Record<string, any>;
    if (!res.ok || !data.access_token) {
      throw new Error(data?.error_description || data?.error || "Failed to exchange Google OAuth code.");
    }
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresInSeconds: Number(data.expires_in || 3600),
      scopes: typeof data.scope === "string" ? data.scope.split(" ") : [],
    };
  }

  // TikTok token exchange
  const res = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: env.tiktokClientKey,
      client_secret: env.tiktokClientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
    }),
  });
  const data = (await res.json()) as Record<string, any>;
  if (!res.ok || !data.access_token) {
    throw new Error(data?.error_description || data?.error || "Failed to exchange TikTok OAuth code.");
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresInSeconds: Number(data.expires_in || 86400),
    scopes: typeof data.scope === "string" ? data.scope.split(",") : [],
  };
}

/**
 * Queries the provider API with the newly exchanged token to cryptographically verify
 * which account/handle the user owns (never trusts client-supplied handles!).
 */
export async function fetchVerifiedAccountProfile(
  platform: SocialPlatform,
  accessToken: string
): Promise<VerifiedAccountProfile> {
  if (platform === "instagram") {
    const pagesRes = await fetch(
      `https://graph.facebook.com/${env.metaGraphVersion}/me/accounts?fields=id,name,instagram_business_account{id,username,name,profile_picture_url}&access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    const pagesData = (await pagesRes.json()) as Record<string, any>;
    if (!pagesRes.ok) {
      throw new Error(pagesData?.error?.message || "Failed to inspect linked Instagram accounts.");
    }

    const pages: Array<Record<string, any>> = Array.isArray(pagesData.data) ? pagesData.data : [];
    const linkedPage = pages.find((p) => p.instagram_business_account?.id);

    if (!linkedPage) {
      throw new Error(
        "No Instagram Business or Creator account found linked to your Facebook Pages. Switch your Instagram to a Professional account and link it to a Facebook Page first."
      );
    }

    const ig = linkedPage.instagram_business_account;
    const username = ig.username || ig.name || ig.id;
    return {
      platformUserId: String(ig.id),
      handle: username.startsWith("@") ? username : `@${username}`,
      displayName: ig.name || username,
      avatarUrl: ig.profile_picture_url || "",
      accountType: "business_creator",
    };
  }

  if (platform === "facebook") {
    const pagesRes = await fetch(
      `https://graph.facebook.com/${env.metaGraphVersion}/me/accounts?fields=id,name,username,picture{url}&access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    const pagesData = (await pagesRes.json()) as Record<string, any>;
    if (!pagesRes.ok) {
      throw new Error(pagesData?.error?.message || "Failed to fetch Facebook Pages.");
    }

    const pages: Array<Record<string, any>> = Array.isArray(pagesData.data) ? pagesData.data : [];
    const page = pages[0];
    if (!page?.id) {
      throw new Error("No managed Facebook Page found on this account.");
    }

    return {
      platformUserId: String(page.id),
      handle: page.username ? `@${page.username}` : page.name,
      displayName: page.name || page.id,
      avatarUrl: page.picture?.data?.url || "",
      accountType: "page",
    };
  }

  if (platform === "youtube") {
    const res = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const data = (await res.json()) as Record<string, any>;
    if (!res.ok) {
      throw new Error(data?.error?.message || "Failed to fetch YouTube channel profile.");
    }

    const channel = Array.isArray(data.items) ? data.items[0] : null;
    if (!channel?.id) {
      throw new Error("No YouTube channel found for this Google account.");
    }

    const snippet = channel.snippet || {};
    const customUrl = snippet.customUrl || snippet.title || channel.id;
    return {
      platformUserId: String(channel.id),
      handle: customUrl.startsWith("@") ? customUrl : `@${customUrl.replace(/\s+/g, "")}`,
      displayName: snippet.title || customUrl,
      avatarUrl: snippet.thumbnails?.default?.url || "",
      accountType: "channel",
    };
  }

  // TikTok user info
  const res = await fetch(
    "https://open.tiktokapis.com/v2/user/info/?fields=open_id,union_id,avatar_url,display_name,username",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = (await res.json()) as Record<string, any>;
  const user = data?.data?.user;
  if (!res.ok || !user?.open_id) {
    throw new Error(data?.error?.message || "Failed to fetch TikTok profile.");
  }

  const username = user.username || user.display_name || user.open_id;
  return {
    platformUserId: String(user.open_id),
    handle: username.startsWith("@") ? username : `@${username}`,
    displayName: user.display_name || username,
    avatarUrl: user.avatar_url || "",
    accountType: "creator",
  };
}
