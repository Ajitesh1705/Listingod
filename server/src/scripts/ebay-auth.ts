/**
 * One-time eBay OAuth. Creating listings acts on behalf of a seller, so it needs
 * a user token from the authorization-code grant — a client-credentials token
 * won't do it. This walks that grant once and prints the refresh token, which
 * then lives in server/.env and lasts ~18 months.
 *
 *   npm run ebay:auth --workspace server
 *
 * Requires EBAY_CLIENT_ID, EBAY_CLIENT_SECRET and EBAY_REDIRECT_URI (your app's
 * RuName) in server/.env first.
 */
import http from "node:http";
import { config } from "../config.ts";
import { EBAY_SCOPES, ebayHosts } from "../adapters/ebay-api.ts";

const { clientId, clientSecret, redirectUri, environment } = config.ebay;

if (!clientId || !clientSecret || !redirectUri) {
  console.error(
    `Set these in server/.env first, from developer.ebay.com > My Account > Application Keys:

  EBAY_CLIENT_ID=        your App ID (Client ID)
  EBAY_CLIENT_SECRET=    your Cert ID (Client Secret)
  EBAY_REDIRECT_URI=     your RuName (NOT a URL — eBay calls it "RuName")
  EBAY_ENV=sandbox

Create the RuName under "User Tokens" > "Get a Token from eBay via Your Application",
and set its "Your auth accepted URL" to http://localhost:4001/callback`,
  );
  process.exit(1);
}

const consentUrl =
  `${ebayHosts().auth}/oauth2/authorize?` +
  new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: EBAY_SCOPES.join(" "),
  });

console.log(`\neBay OAuth (${environment})\n`);
console.log("1. Open this URL and sign in as the SELLER account you want to list from:\n");
console.log(`   ${consentUrl}\n`);
console.log("2. Approve. eBay redirects to localhost:4001 and this script catches the code.\n");
console.log("Waiting for the redirect...\n");

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost:4001");
  const code = url.searchParams.get("code");

  if (!code) {
    res.writeHead(400).end("No authorization code in that redirect.");
    return;
  }

  res.writeHead(200, { "content-type": "text/html" }).end(
    "<h2>Done.</h2><p>Back to your terminal.</p>",
  );

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await fetch(`${ebayHosts().api}/identity/v1/oauth2/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${basic}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: decodeURIComponent(code),
      redirect_uri: redirectUri,
    }),
  });

  const payload = (await response.json()) as {
    refresh_token?: string;
    refresh_token_expires_in?: number;
    error_description?: string;
  };

  if (!payload.refresh_token) {
    console.error("\neBay refused the exchange:", payload.error_description ?? payload);
    process.exit(1);
  }

  const days = Math.round((payload.refresh_token_expires_in ?? 0) / 86400);
  console.log("Success. Add this to server/.env:\n");
  console.log(`EBAY_REFRESH_TOKEN=${payload.refresh_token}\n`);
  console.log(`(valid for about ${days} days)\n`);
  console.log(
    "Then get your three business policy IDs:\n  npm run ebay:policies --workspace server\n",
  );
  server.close();
  process.exit(0);
});

server.listen(4001);
