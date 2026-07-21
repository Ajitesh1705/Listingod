import { create } from "zustand";
import type { MarketplaceKey } from "@listingflow/shared";
import { clearSession, getEmail, getToken, saveSession } from "./session";

/**
 * Local UI state only. Anything the server owns — items, listings, jobs — is
 * TanStack Query's job, so there is exactly one copy of it and no sync code.
 */

interface SessionState {
  token: string | null;
  email: string | null;
  /** False until the keychain has been read, so we don't flash the signup screen. */
  ready: boolean;
  restore: () => Promise<void>;
  signIn: (token: string, email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const useSession = create<SessionState>((set) => ({
  token: null,
  email: null,
  ready: false,
  restore: async () => {
    const [token, email] = await Promise.all([getToken(), getEmail()]);
    set({ token, email, ready: true });
  },
  signIn: async (token, email) => {
    await saveSession(token, email);
    set({ token, email });
  },
  signOut: async () => {
    await clearSession();
    set({ token: null, email: null });
  },
}));

interface CaptureState {
  /** Local file URIs for the item being composed, before upload. */
  photos: string[];
  addPhotos: (uris: string[]) => void;
  removePhoto: (uri: string) => void;
  reset: () => void;
}

export const useCapture = create<CaptureState>((set) => ({
  photos: [],
  addPhotos: (uris) =>
    set((state) => ({ photos: [...state.photos, ...uris] })),
  removePhoto: (uri) =>
    set((state) => ({ photos: state.photos.filter((p) => p !== uri) })),
  reset: () => set({ photos: [] }),
}));

interface ReviewState {
  /** Which marketplaces the seller has toggled on, per item. */
  selection: Record<string, MarketplaceKey[]>;
  toggle: (itemId: string, marketplace: MarketplaceKey) => void;
  selectionFor: (itemId: string) => MarketplaceKey[];
}

/** eBay is on by default — it's the one with a real API and the widest reach. */
const DEFAULT_SELECTION: MarketplaceKey[] = ["ebay"];

export const useReview = create<ReviewState>((set, get) => ({
  selection: {},
  toggle: (itemId, marketplace) =>
    set((state) => {
      const current = state.selection[itemId] ?? DEFAULT_SELECTION;
      const next = current.includes(marketplace)
        ? current.filter((m) => m !== marketplace)
        : [...current, marketplace];
      return { selection: { ...state.selection, [itemId]: next } };
    }),
  selectionFor: (itemId) => get().selection[itemId] ?? DEFAULT_SELECTION,
}));
