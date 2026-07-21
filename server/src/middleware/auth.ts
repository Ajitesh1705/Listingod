import type { NextFunction, Request, Response } from "express";
import { prisma } from "../db.ts";

/**
 * PROD: replace wholesale with real auth — magic-link or OAuth issuing a signed,
 * expiring JWT, verified here without a database round trip. The token below is
 * an opaque random string with no expiry and no proof of email ownership. It is
 * deliberately shaped like a bearer token so the swap touches only this file and
 * the signup route.
 */

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export async function requireUser(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";

  if (!token) {
    res.status(401).json({ error: "Missing bearer token. Sign in again." });
    return;
  }

  const user = await prisma.user.findUnique({ where: { token } });
  if (!user) {
    res.status(401).json({ error: "That session is no longer valid. Sign in again." });
    return;
  }

  req.userId = user.id;
  next();
}
