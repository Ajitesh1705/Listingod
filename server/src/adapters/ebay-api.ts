import { config } from "../config.ts";

/**
 * The real eBay Sell API client. Sandbox by default.
 *
 * eBay's publish flow is three calls, in this order, and each one fails in a
 * different way:
 *   1. PUT  /sell/inventory/v1/inventory_item/{sku}     — the product itself
 *   2. POST /sell/inventory/v1/offer                    — price, policies, category
 *   3. POST /sell/inventory/v1/offer/{offerId}/publish  — makes it live
 *
 * Auth is OAuth 2. Creating listings acts on behalf of a seller, so it needs a
 * *user* access token (authorization-code grant with the sell.inventory scope),
 * not the client-credentials token that read-only endpoints accept. That is why
 * a refresh token has to be obtained once by hand — see `npm run ebay:auth`.
 */

export const EBAY_HOSTS = {
  sandbox: {
    api: "https://api.sandbox.ebay.com",
    auth: "https://auth.sandbox.ebay.com",
  },
  production: {
    api: "https://api.ebay.com",
    auth: "https://auth.ebay.com",
  },
} as const;

export const EBAY_SCOPES = [
  "https://api.ebay.com/oauth/api_scope/sell.inventory",
  "https://api.ebay.com/oauth/api_scope/sell.account",
];

export function ebayHosts() {
  return EBAY_HOSTS[config.ebay.environment];
}

export function isEbayConfigured(): boolean {
  return Boolean(
    config.ebay.clientId && config.ebay.clientSecret && config.ebay.refreshToken,
  );
}

export class EbayApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = "EbayApiError";
  }
}

/** Access tokens last ~2h; cached in memory and refreshed a minute early. */
let cachedToken: { value: string; expiresAt: number } | null = null;

export async function getUserAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.value;
  }

  const basic = Buffer.from(
    `${config.ebay.clientId}:${config.ebay.clientSecret}`,
  ).toString("base64");

  const response = await fetch(`${ebayHosts().api}/identity/v1/oauth2/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${basic}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: config.ebay.refreshToken,
      scope: EBAY_SCOPES.join(" "),
    }),
  });

  const payload = (await response.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
  } | null;

  if (!response.ok || !payload?.access_token) {
    throw new EbayApiError(
      payload?.error_description ??
        "eBay refused the refresh token. Re-run `npm run ebay:auth --workspace server`.",
      response.status,
      payload,
    );
  }

  cachedToken = {
    value: payload.access_token,
    expiresAt: Date.now() + (payload.expires_in ?? 7200) * 1000 - 60_000,
  };
  return cachedToken.value;
}

export async function ebayFetch<T>(
  path: string,
  init: { method: string; body?: unknown; headers?: Record<string, string> },
): Promise<T> {
  const token = await getUserAccessToken();

  const response = await fetch(`${ebayHosts().api}${path}`, {
    method: init.method,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "accept-language": "en-GB",
      "content-language": "en-GB",
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

  // 204 on success is normal for the inventory_item PUT.
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const payload = text ? safeJson(text) : null;

  if (!response.ok) {
    throw new EbayApiError(describeEbayErrors(payload, response.status), response.status, payload);
  }
  return payload as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * eBay returns an `errors` array with long-winded messages. Surface the useful
 * part so the seller sees "Missing business policies" rather than a status code.
 */
function describeEbayErrors(payload: unknown, status: number): string {
  const errors = (payload as { errors?: Array<{ message?: string; longMessage?: string }> })
    ?.errors;
  if (Array.isArray(errors) && errors.length > 0) {
    return errors
      .map((e) => e.longMessage ?? e.message)
      .filter(Boolean)
      .join(" ");
  }
  return `eBay returned ${status}.`;
}
