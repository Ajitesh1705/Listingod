import type { MarketplaceKey } from "@listingflow/shared";
import { MARKETPLACES } from "@listingflow/shared";
import type { MarketplaceAdapter } from "./types.ts";
import { ebayAdapter } from "./ebay.ts";
import { vintedAdapter } from "./vinted.ts";
import { depopAdapter } from "./depop.ts";

export const adapters: Record<MarketplaceKey, MarketplaceAdapter> = {
  ebay: ebayAdapter,
  vinted: vintedAdapter,
  depop: depopAdapter,
};

export function getAdapter(key: MarketplaceKey): MarketplaceAdapter {
  return adapters[key];
}

export function allAdapters(): MarketplaceAdapter[] {
  return MARKETPLACES.map((key) => adapters[key]);
}

export * from "./types.ts";
