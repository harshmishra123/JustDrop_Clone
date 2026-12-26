import type { Request, Response, NextFunction } from "express";
import admin from "firebase-admin";
import { env } from "../config/env";

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  phoneNumber?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

let firebaseInitialized = false;

function ensureFirebaseAdmin(): boolean {
  if (firebaseInitialized || admin.apps.length > 0) {
    firebaseInitialized = true;
    return true;
  }

  if (!env.firebaseProjectId || !env.firebaseClientEmail || !env.firebasePrivateKey) {
    return false;
  }

  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: env.firebaseProjectId,
      clientEmail: env.firebaseClientEmail,
      privateKey: env.firebasePrivateKey,
    }),
  });
  firebaseInitialized = true;
  return true;
}

export async function requireFirebaseAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    res.status(401).json({
      error: "Missing or invalid Authorization header. Expected Bearer <Firebase ID token>.",
    });
    return;
  }

  const idToken = header.slice("Bearer ".length).trim();
  if (!idToken) {
    res.status(401).json({ error: "Empty Firebase ID token." });
    return;
  }

  if (!ensureFirebaseAdmin()) {
    res.status(503).json({
      error:
        "Firebase Admin is not configured on the backend. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.",
    });
    return;
  }

  try {
    const decoded = await admin.auth().verifyIdToken(idToken, true);
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      phoneNumber: decoded.phone_number,
    };
    next();
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    res.status(401).json({
      error:
        code === "auth/id-token-revoked" || code === "auth/id-token-expired"
          ? "Your session expired. Please sign in again."
          : "Invalid Firebase ID token.",
      code: code || "auth/invalid-id-token",
    });
  }
}
