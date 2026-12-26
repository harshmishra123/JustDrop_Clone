import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import mongoose from "mongoose";
import { env } from "./config/env";
import { socialRouter } from "./routes/social";
import { reelsRouter } from "./routes/reels";
import { isZernioConfigured } from "./services/zernio";

const app = express();

app.use(
  cors({
    origin: [env.frontendUrl, "http://localhost:3000"],
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: "justdrop-backend",
    dbState: mongoose.connection.readyState,
    socialProvider: isZernioConfigured() ? "zernio" : "unconfigured",
  });
});

app.use("/api/social", socialRouter);
app.use("/api/reels", reelsRouter);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[justdrop-backend] Unhandled error:", err);
  res.status(500).json({
    error: env.nodeEnv === "production" ? "Internal server error" : err.message || "Internal server error",
  });
});

async function start(): Promise<void> {
  if (!env.mongodbUri) {
    console.warn("[justdrop-backend] MONGODB_URI not set — database routes will fail until configured.");
  } else {
    await mongoose.connect(env.mongodbUri);
    console.log("[justdrop-backend] Connected to MongoDB");
  }

  app.listen(env.port, () => {
    console.log(`[justdrop-backend] Listening on http://localhost:${env.port}`);
  });
}

start().catch((err) => {
  console.error("[justdrop-backend] Failed to start:", err);
  process.exit(1);
});

export default app;
