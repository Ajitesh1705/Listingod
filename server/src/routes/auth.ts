import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { requireUser } from "../middleware/auth.ts";
import type { ActivationStats } from "@listingflow/shared";

export const authRouter = Router();

const SignupBody = z.object({
  email: z.string().trim().min(3).email(),
});

/**
 * PROD: send a magic link and only issue a token once the address is confirmed.
 * Here, signing up with an existing email just returns that account's token —
 * there is no password and no verification, which is the whole stub.
 */
authRouter.post("/signup", async (req, res) => {
  const parsed = SignupBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid email address." });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    res.json({ token: existing.token, email: existing.email });
    return;
  }

  const user = await prisma.user.create({
    data: { email, token: crypto.randomBytes(24).toString("base64url") },
  });
  res.status(201).json({ token: user.token, email: user.email });
});

/**
 * Powers the dashboard header. Time-to-first-published-listing is the metric
 * this whole product is optimised for, so the backend computes it rather than
 * leaving the app to derive it from timestamps.
 */
authRouter.get("/me", requireUser, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.userId },
  });

  const [itemCount, liveJobs] = await Promise.all([
    prisma.item.count({ where: { userId: user.id } }),
    prisma.publishJob.findMany({
      where: { status: "live", item: { userId: user.id } },
      orderBy: { updatedAt: "asc" },
      select: { updatedAt: true },
    }),
  ]);

  const firstLive = liveJobs[0]?.updatedAt ?? null;
  const stats: ActivationStats = {
    signupAt: user.createdAt.toISOString(),
    firstLiveAt: firstLive?.toISOString() ?? null,
    timeToFirstLiveSeconds: firstLive
      ? Math.max(
          0,
          Math.round((firstLive.getTime() - user.createdAt.getTime()) / 1000),
        )
      : null,
    liveListingCount: liveJobs.length,
    itemCount,
  };

  res.json({ email: user.email, stats });
});
