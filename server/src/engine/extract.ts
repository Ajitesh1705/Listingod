import fs from "node:fs/promises";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import {
  Listing,
  assertListingInvariants,
  normalizeListing,
} from "@listingflow/shared";
import { config } from "../config.ts";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt.ts";

export interface PhotoInput {
  absolutePath: string;
  mimeType: string;
}

export type ExtractionOutcome =
  | { ok: true; listing: Listing }
  | { ok: false; reason: string; kind: ExtractionFailureKind };

/**
 * Distinguished so the UI can say something useful. A refusal and a timeout are
 * both "it didn't work", but only one of them is worth retrying.
 */
export type ExtractionFailureKind =
  | "refusal"
  | "incomplete"
  | "invalid_output"
  | "api_error"
  | "no_photos";

let client: OpenAI | null = null;
function getClient(): OpenAI {
  client ??= new OpenAI({
    apiKey: config.openai.apiKey,
    timeout: config.openai.timeoutMs,
    maxRetries: config.openai.maxRetries,
  });
  return client;
}

async function toDataUrl(photo: PhotoInput): Promise<string> {
  const bytes = await fs.readFile(photo.absolutePath);
  return `data:${photo.mimeType};base64,${bytes.toString("base64")}`;
}

/**
 * One call per item with every photo attached. Structured Outputs in strict mode
 * guarantees the shape, so the only failure modes left are the ones handled
 * explicitly below — never a JSON parse error.
 */
export async function extractListing(
  photos: PhotoInput[],
): Promise<ExtractionOutcome> {
  if (photos.length === 0) {
    return {
      ok: false,
      kind: "no_photos",
      reason: "No photos were uploaded for this item.",
    };
  }
  if (!config.openai.model) {
    return {
      ok: false,
      kind: "api_error",
      reason:
        "No OPENAI_MODEL is configured. Run `npm run models --workspace server` and pin one in server/.env.",
    };
  }

  const imageParts = await Promise.all(
    photos.map(async (photo) => ({
      type: "input_image" as const,
      // "high" costs more tokens but care labels are small print — at "low" the
      // composition and size are unreadable, which defeats the whole feature.
      detail: "high" as const,
      image_url: await toDataUrl(photo),
    })),
  );

  console.log(
    `[extract] calling ${config.openai.model} with ${photos.length} photo(s)`,
  );

  let response;
  try {
    response = await getClient().responses.parse({
      model: config.openai.model,
      input: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "input_text", text: buildUserPrompt(photos.length) },
            ...imageParts,
          ],
        },
      ],
      text: { format: zodTextFormat(Listing, "listing") },
    });
  } catch (error) {
    return {
      ok: false,
      kind: "api_error",
      reason: describeApiError(error),
    };
  }

  // The model ran out of room mid-object. Strict mode means we got nothing
  // usable, not a truncated listing.
  if (response.status === "incomplete") {
    const why = response.incomplete_details?.reason ?? "unknown reason";
    return {
      ok: false,
      kind: "incomplete",
      reason: `The model stopped before finishing the listing (${why}). Try again with fewer photos.`,
    };
  }

  // Refusals are a first-class path: the model returns a refusal item in place
  // of the JSON, and treating that as a parse failure would hide the real reason.
  for (const output of response.output) {
    if (output.type !== "message") continue;
    for (const item of output.content) {
      if (item.type === "refusal") {
        return {
          ok: false,
          kind: "refusal",
          reason: `The model declined to catalogue these photos: ${item.refusal}`,
        };
      }
    }
  }

  const parsed = response.output_parsed;
  if (!parsed) {
    return {
      ok: false,
      kind: "invalid_output",
      reason: "The model returned no structured listing.",
    };
  }

  const listing = normalizeListing(parsed);
  const problems = assertListingInvariants(listing);
  if (problems.length > 0) {
    return {
      ok: false,
      kind: "invalid_output",
      reason: `The listing failed validation: ${problems.join("; ")}.`,
    };
  }

  return { ok: true, listing };
}

function describeApiError(error: unknown): string {
  if (error instanceof OpenAI.APIConnectionTimeoutError) {
    return `The model took longer than ${Math.round(config.openai.timeoutMs / 1000)}s to answer. Try again, or with fewer photos.`;
  }
  if (error instanceof OpenAI.APIError) {
    if (error.status === 401) {
      return "The OpenAI key was rejected. Check OPENAI_API_KEY in server/.env.";
    }
    if (error.status === 404) {
      return `The model "${config.openai.model}" is not available to this account. Run \`npm run models --workspace server\` to see what is.`;
    }
    if (error.status === 429) {
      return "OpenAI is rate limiting this key. Wait a moment and try again.";
    }
    return `OpenAI returned ${error.status ?? "an error"}: ${error.message}`;
  }
  return error instanceof Error ? error.message : "Unknown extraction error.";
}
