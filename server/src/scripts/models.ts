/**
 * Lists the models this OpenAI key can actually reach, newest first, so the
 * dated snapshot pinned in server/.env is chosen from ground truth rather than
 * from whatever model name was current when this was written.
 *
 *   npm run models --workspace server
 */
import OpenAI from "openai";
import { config } from "../config.ts";

const client = new OpenAI({ apiKey: config.openai.apiKey });

const models = await client.models.list();
const rows = models.data
  .map((m) => ({ id: m.id, created: m.created }))
  .sort((a, b) => b.created - a.created);

/** Dated snapshots look like `gpt-5.5-2026-01-30`; floating aliases don't. */
const isSnapshot = (id: string) => /-\d{4}-\d{2}-\d{2}$/.test(id);
const chatty = rows.filter((r) => /^(gpt|o\d|chatgpt)/.test(r.id));

console.log(`\n${rows.length} models available to this key.\n`);
console.log("Vision-capable candidates (pin a dated snapshot):\n");
for (const row of chatty.slice(0, 40)) {
  const date = new Date(row.created * 1000).toISOString().slice(0, 10);
  console.log(
    `  ${isSnapshot(row.id) ? "*" : " "} ${row.id.padEnd(40)} ${date}`,
  );
}
console.log("\n  * = dated snapshot, prefer these\n");
console.log("Set the chosen id as OPENAI_MODEL in server/.env\n");
