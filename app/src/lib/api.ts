import type {
  ActivationStats,
  ItemDetail,
  ItemSummary,
  JobView,
  Listing,
  MappedListing,
  MarketplaceKey,
  ValidationResult,
} from "@listingflow/shared";
import { Platform } from "react-native";
import { getToken } from "./session";

/**
 * The only place the app talks to the backend. No secret ever reaches this
 * client — the OpenAI key lives on the server and the app holds a bearer token
 * and nothing else.
 *
 * On a simulator localhost works. On a real device set EXPO_PUBLIC_API_URL to
 * your machine's LAN IP, because the phone's localhost is the phone.
 */
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000";

/** Carries the server's own message so screens can render it verbatim. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  { auth = true }: { auth?: boolean } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (auth) {
    const token = await getToken();
    if (token) headers.set("authorization", `Bearer ${token}`);
  }
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("content-type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    // The single most common failure in dev, so it says the actual fix.
    throw new ApiError(
      `Can't reach the server at ${API_URL}. Check it's running, and that EXPO_PUBLIC_API_URL points at this machine if you're on a real device.`,
      0,
    );
  }

  if (response.status === 204) return undefined as T;

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      (payload as { error?: string } | null)?.error ??
      `Request failed (${response.status}).`;
    throw new ApiError(message, response.status, payload);
  }
  return payload as T;
}

/** ------------------------------------------------------------- auth --- */

export function signup(email: string) {
  return request<{ token: string; email: string }>(
    "/auth/signup",
    { method: "POST", body: JSON.stringify({ email }) },
    { auth: false },
  );
}

export function fetchMe() {
  return request<{ email: string; stats: ActivationStats }>("/auth/me");
}

/** ------------------------------------------------------------ items --- */

export interface UploadPhoto {
  uri: string;
  name: string;
  type: string;
}

/**
 * React Native extends FormData to accept `{ uri, name, type }` and streams the
 * file off disk. The browser's FormData has no such extension — it stringifies
 * any non-Blob value, so the same code posts the literal text "[object Object]"
 * and the server sees zero files. On web the bytes have to be fetched into a
 * real File first.
 */
async function toFormValue(photo: UploadPhoto): Promise<Blob> {
  if (Platform.OS !== "web") {
    return photo as unknown as Blob;
  }
  const response = await fetch(photo.uri);
  const blob = await response.blob();
  return new File([blob], photo.name, { type: photo.type });
}

export async function createItem(photos: UploadPhoto[]) {
  const form = new FormData();
  for (const photo of photos) {
    form.append("photos", await toFormValue(photo), photo.name);
  }
  return request<{ itemId: string; item: ItemDetail }>("/items", {
    method: "POST",
    body: form,
  });
}

export async function fetchItems(): Promise<ItemSummary[]> {
  const { items } = await request<{ items: ItemSummary[] }>("/items");
  return items;
}

export async function fetchItem(id: string): Promise<ItemDetail> {
  const { item } = await request<{ item: ItemDetail }>(`/items/${id}`);
  return item;
}

export async function saveListing(
  id: string,
  listing: Listing,
): Promise<ItemDetail> {
  const { item } = await request<{ item: ItemDetail }>(`/items/${id}/listing`, {
    method: "PATCH",
    body: JSON.stringify({ listing }),
  });
  return item;
}

export function deleteItem(id: string) {
  return request<void>(`/items/${id}`, { method: "DELETE" });
}

/** ------------------------------------------- validation and publish --- */

export function validateItem(id: string, marketplaces: MarketplaceKey[]) {
  return request<{ results: ValidationResult[]; mapped: MappedListing[] }>(
    `/items/${id}/validate`,
    { method: "POST", body: JSON.stringify({ marketplaces }) },
  );
}

export function publishItem(id: string, marketplaces: MarketplaceKey[]) {
  return request<{ jobs: JobView[] }>(`/items/${id}/publish`, {
    method: "POST",
    body: JSON.stringify({ marketplaces }),
  });
}

export async function fetchJobs(id: string): Promise<JobView[]> {
  const { jobs } = await request<{ jobs: JobView[] }>(`/items/${id}/jobs`);
  return jobs;
}
