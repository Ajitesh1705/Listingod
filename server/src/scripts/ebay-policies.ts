/**
 * eBay rejects any offer that doesn't carry a fulfillment, payment and return
 * policy ID. They're per-seller and per-marketplace, so they can't be hard-coded.
 * This reads whatever the authenticated account has and prints the .env lines.
 *
 *   npm run ebay:policies --workspace server
 */
import { config } from "../config.ts";
import { ebayFetch, isEbayConfigured } from "../adapters/ebay-api.ts";

if (!isEbayConfigured()) {
  console.error(
    "Set EBAY_CLIENT_ID, EBAY_CLIENT_SECRET and EBAY_REFRESH_TOKEN in server/.env first.\nRun `npm run ebay:auth --workspace server` to get the refresh token.",
  );
  process.exit(1);
}

const MARKETPLACE = "EBAY_GB";

interface PolicyList {
  fulfillmentPolicies?: Array<{ fulfillmentPolicyId: string; name: string }>;
  paymentPolicies?: Array<{ paymentPolicyId: string; name: string }>;
  returnPolicies?: Array<{ returnPolicyId: string; name: string }>;
}

async function read(kind: string): Promise<PolicyList> {
  return ebayFetch<PolicyList>(
    `/sell/account/v1/${kind}?marketplace_id=${MARKETPLACE}`,
    { method: "GET" },
  );
}

const [fulfillment, payment, ret] = await Promise.all([
  read("fulfillment_policy"),
  read("payment_policy"),
  read("return_policy"),
]);

const f = fulfillment.fulfillmentPolicies?.[0];
const p = payment.paymentPolicies?.[0];
const r = ret.returnPolicies?.[0];

console.log(`\nBusiness policies on this account (${config.ebay.environment}, ${MARKETPLACE}):\n`);
console.log(`  fulfillment: ${f ? `${f.name} (${f.fulfillmentPolicyId})` : "NONE"}`);
console.log(`  payment:     ${p ? `${p.name} (${p.paymentPolicyId})` : "NONE"}`);
console.log(`  return:      ${r ? `${r.name} (${r.returnPolicyId})` : "NONE"}`);

if (!f || !p || !r) {
  console.log(
    `\nMissing at least one. Create them in eBay Seller Hub under
Account > Business policies (opt in first if prompted), then re-run this.\n`,
  );
  process.exit(1);
}

console.log(`\nAdd to server/.env:\n`);
console.log(`EBAY_FULFILLMENT_POLICY_ID=${f.fulfillmentPolicyId}`);
console.log(`EBAY_PAYMENT_POLICY_ID=${p.paymentPolicyId}`);
console.log(`EBAY_RETURN_POLICY_ID=${r.returnPolicyId}\n`);
