import "dotenv/config";

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || "development",
  mongodbUri: process.env.MONGODB_URI || "",
  frontendUrl: (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/+$/, ""),
  backendPublicUrl: (process.env.BACKEND_PUBLIC_URL || "http://localhost:4000").replace(/\/+$/, ""),

  // 32-byte encryption key (64 hex chars OR 44 base64 chars)
  socialTokenEncKey: process.env.SOCIAL_TOKEN_ENC_KEY || "",
  // Optional separate HMAC secret for signing OAuth state (falls back to derived key from SOCIAL_TOKEN_ENC_KEY)
  oauthStateSecret: process.env.OAUTH_STATE_SECRET || "",

  // Firebase Admin
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || "",
  firebaseClientEmail: process.env.FIREBASE_CLIENT_EMAIL || "",
  firebasePrivateKey: (process.env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n"),

  // Zernio unified social media API v2 (https://docs.zernio.com)
  zernioApiKey: process.env.ZERNIO_API_KEY || "",
  zernioApiBaseUrl: (process.env.ZERNIO_API_BASE_URL || "https://api.zernio.com/v2").replace(
    /\/+$/,
    ""
  ),

  // Meta (Instagram Graph API + Facebook Pages)
  metaAppId: process.env.META_APP_ID || "",
  metaAppSecret: process.env.META_APP_SECRET || "",
  metaGraphVersion: process.env.META_GRAPH_VERSION || "v21.0",

  // Google / YouTube Data API v3
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",

  // TikTok Content Posting API
  tiktokClientKey: process.env.TIKTOK_CLIENT_KEY || "",
  tiktokClientSecret: process.env.TIKTOK_CLIENT_SECRET || "",

  // Publishing feature flags
  enableTiktokPublish: process.env.ENABLE_TIKTOK_PUBLISH === "true",
  enableFbPublish: process.env.ENABLE_FB_PUBLISH === "true",
};
