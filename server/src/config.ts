import "dotenv/config";
import path from "node:path";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing ${name}. Copy server/.env.example to server/.env and fill it in.`,
    );
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? "http://localhost:4000",
  uploadDir: path.resolve(process.env.UPLOAD_DIR ?? "./uploads"),

  openai: {
    get apiKey(): string {
      return required("OPENAI_API_KEY");
    },
    /**
     * Pinned dated snapshot. A floating alias would let a model rollout change
     * listing quality underneath us with no diff to point at.
     */
    model: process.env.OPENAI_MODEL ?? "",
    /**
     * Hard ceiling on one extraction. Without it a stalled request leaves the
     * item in `extracting` forever and the app polls a status that will never
     * change. A slow answer the seller can retry beats a screen that never moves.
     */
    timeoutMs: Number(process.env.OPENAI_TIMEOUT_MS ?? 120_000),
    /** Transient 429/5xx are worth one retry; a refusal or a bad schema is not. */
    maxRetries: 1,
  },

  /**
   * eBay is the only one of the three marketplaces with a public listing API.
   * Leave these unset and the adapter simulates publishing; set them and it
   * makes real calls against the sandbox. Nothing else in the app changes.
   */
  ebay: {
    environment: (process.env.EBAY_ENV === "production"
      ? "production"
      : "sandbox") as "sandbox" | "production",
    clientId: process.env.EBAY_CLIENT_ID ?? "",
    clientSecret: process.env.EBAY_CLIENT_SECRET ?? "",
    redirectUri: process.env.EBAY_REDIRECT_URI ?? "",
    /** Obtained once via `npm run ebay:auth --workspace server`. */
    refreshToken: process.env.EBAY_REFRESH_TOKEN ?? "",
    /** Business policy IDs — eBay rejects an offer without all three. */
    fulfillmentPolicyId: process.env.EBAY_FULFILLMENT_POLICY_ID ?? "",
    paymentPolicyId: process.env.EBAY_PAYMENT_POLICY_ID ?? "",
    returnPolicyId: process.env.EBAY_RETURN_POLICY_ID ?? "",
    merchantLocationKey: process.env.EBAY_LOCATION_KEY ?? "listingflow-default",
  },

  /** How often the in-process publish queue looks for work. */
  jobPollIntervalMs: 750,

  /** Upload guardrails. The app already downscales to ~1280px / JPEG 0.8. */
  maxPhotosPerItem: 8,
  maxPhotoBytes: 8 * 1024 * 1024,
} as const;
