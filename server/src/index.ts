import express from "express";
import cors from "cors";
import multer from "multer";
import { config } from "./config.ts";
import { authRouter } from "./routes/auth.ts";
import { itemsRouter } from "./routes/items.ts";
import { startJobRunner } from "./jobs/runner.ts";
import { recoverStrandedItems } from "./engine/pipeline.ts";

const app = express();

// The app is a native client on unpredictable origins, and this server holds no
// cookies — a bearer token is the only credential. PROD: pin to known origins.
app.use(cors());
app.use(express.json({ limit: "1mb" }));

// PROD: S3 + CDN. Locally the phone loads photos straight off this server.
app.use("/uploads", express.static(config.uploadDir, { maxAge: "1h" }));

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    model: config.openai.model || null,
    modelConfigured: Boolean(config.openai.model),
  });
});

app.use("/auth", authRouter);
app.use("/items", itemsRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "No such endpoint." });
});

/**
 * Every failure the app can see comes through here, so it always gets JSON with
 * an `error` string it can render — never an HTML stack trace.
 */
app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (error instanceof multer.MulterError) {
      const message =
        error.code === "LIMIT_FILE_SIZE"
          ? "That photo is too large. The app should have compressed it first."
          : error.code === "LIMIT_FILE_COUNT"
            ? `Attach at most ${config.maxPhotosPerItem} photos per item.`
            : error.message;
      res.status(400).json({ error: message });
      return;
    }

    console.error("[server] unhandled:", error);
    const message =
      error instanceof Error ? error.message : "Something went wrong.";
    res.status(500).json({ error: message });
  },
);

app.listen(config.port, () => {
  console.log(`[server] listening on http://localhost:${config.port}`);
  console.log(
    `[server] model: ${config.openai.model || "NOT SET — run `npm run models --workspace server`"}`,
  );
  startJobRunner();
  void recoverStrandedItems();
});
