import {
  MEASUREMENT_BOUNDS,
  TITLE_MAX_LENGTH,
  type Listing,
  type Measurements,
} from "./listing.ts";

/**
 * Field-level validation for a listing the seller has edited by hand.
 *
 * This lives in `shared` on purpose: the review screen uses it to disable Save
 * and to put a message under the offending field, and the PATCH endpoint uses
 * the SAME function to reject the request. One rule set, so the app can never
 * permit something the server refuses — or worse, the reverse.
 *
 * `Listing` (the Zod schema) checks shape. This checks meaning.
 */

export interface FieldIssue {
  /** Dot-path into Listing, so the UI can attach the message to a field. */
  field: string;
  message: string;
}

const DESCRIPTION_MIN = 20;
const MAX_PRICE = 100_000;

/** Empty, or one of the model's stand-ins for "I couldn't read this". */
function isBlank(value: string): boolean {
  const v = value.trim().toLowerCase();
  return v.length === 0 || v === "unknown" || v === "n/a";
}

function checkNumber(
  field: string,
  value: number,
  label: string,
  issues: FieldIssue[],
): boolean {
  if (!Number.isFinite(value)) {
    issues.push({ field, message: `${label} must be a number.` });
    return false;
  }
  return true;
}

export function validateListing(listing: Listing): FieldIssue[] {
  const issues: FieldIssue[] = [];

  /** ------------------------------------------------------------ copy -- */

  if (listing.title.trim().length === 0) {
    issues.push({ field: "title", message: "Every listing needs a title." });
  } else if (listing.title.length > TITLE_MAX_LENGTH) {
    issues.push({
      field: "title",
      message: `${listing.title.length} characters — marketplaces cut titles at ${TITLE_MAX_LENGTH}.`,
    });
  }

  if (listing.description.trim().length === 0) {
    issues.push({
      field: "description",
      message: "Buyers skip listings with no description.",
    });
  } else if (listing.description.trim().length < DESCRIPTION_MIN) {
    issues.push({
      field: "description",
      message: `Too short to be useful — say what it is and how it wears.`,
    });
  }

  /** -------------------------------------------------------- the item -- */

  const required: Array<[string, string, string]> = [
    ["brand.value", listing.brand.value, "Brand"],
    ["garment_type", listing.garment_type, "Type"],
    ["subcategory", listing.subcategory, "Category"],
    ["color_primary", listing.color_primary, "Colour"],
    ["size.as_labelled", listing.size.as_labelled, "Size"],
  ];
  for (const [field, value, label] of required) {
    if (isBlank(value)) {
      issues.push({
        field,
        message: `${label} is needed before this can go anywhere. Check the label photo.`,
      });
    }
  }

  if (listing.condition_notes.trim().length === 0) {
    issues.push({
      field: "condition_notes",
      message: "Say what condition it's actually in — this is what stops returns.",
    });
  }

  /** ------------------------------------------------------ confidence -- */

  const confidences: Array<[string, number]> = [
    ["brand.confidence", listing.brand.confidence],
    ["material.confidence", listing.material.confidence],
    ["size.confidence", listing.size.confidence],
  ];
  for (const [field, value] of confidences) {
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      issues.push({ field, message: "Confidence must be between 0 and 1." });
    }
  }

  /** --------------------------------------------------------- pricing -- */

  const { low, suggested, high } = listing.pricing;
  const priced =
    checkNumber("pricing.suggested", suggested, "Price", issues) &&
    checkNumber("pricing.low", low, "Low price", issues) &&
    checkNumber("pricing.high", high, "High price", issues);

  if (priced) {
    if (suggested <= 0) {
      issues.push({
        field: "pricing.suggested",
        message: "Set a price above £0.",
      });
    } else if (suggested > MAX_PRICE) {
      issues.push({
        field: "pricing.suggested",
        message: `That's over £${MAX_PRICE.toLocaleString()} — check for a stray digit.`,
      });
    }
    if (low < 0 || high < 0) {
      issues.push({
        field: "pricing.low",
        message: "Prices can't be negative.",
      });
    } else if (low > suggested || suggested > high) {
      issues.push({
        field: "pricing.suggested",
        message: `Your price should sit inside the £${low}–£${high} range.`,
      });
    }
  }

  if (listing.pricing.currency.trim().length === 0) {
    issues.push({ field: "pricing.currency", message: "Pick a currency." });
  }

  /** ---------------------------------------------------- measurements -- */

  for (const key of Object.keys(MEASUREMENT_BOUNDS) as Array<keyof Measurements>) {
    const value = listing.measurements[key];
    if (value === null) continue;
    const [min, max] = MEASUREMENT_BOUNDS[key];
    if (!Number.isFinite(value) || value < min || value > max) {
      issues.push({
        field: `measurements.${key}`,
        message: `${key.replace(/_/g, " ")} should be between ${min}cm and ${max}cm, or left blank.`,
      });
    }
  }

  /** ----------------------------------------------------------- lists -- */

  if (listing.defects.some((d) => d.trim().length === 0)) {
    issues.push({ field: "defects", message: "Remove the empty flaw entries." });
  }

  return issues;
}

/** Convenience for the UI: `issuesFor(issues).get("pricing.suggested")`. */
export function issuesByField(issues: FieldIssue[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const issue of issues) {
    if (!map.has(issue.field)) map.set(issue.field, issue.message);
  }
  return map;
}

/**
 * Parses what someone typed into a price field. Returns null for anything that
 * isn't a number, so the UI can say "that isn't a number" instead of silently
 * turning "twenty" into 0 — which would then quietly block publish with a
 * confusing "set a price above £0".
 */
export function parsePrice(text: string): number | null {
  const cleaned = text.trim().replace(/[£$,\s]/g, "");
  if (cleaned.length === 0) return null;
  if (!/^\d*\.?\d*$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}
