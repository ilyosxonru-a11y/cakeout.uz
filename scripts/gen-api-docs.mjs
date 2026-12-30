// Writes docs/API.md from the routes in apps/api/src/index.ts, so the list can't drift from the code.
//   node scripts/gen-api-docs.mjs            write          node scripts/gen-api-docs.mjs --check   fail if out of date
import { readFileSync, writeFileSync } from "node:fs";

const src = readFileSync(new URL("../apps/api/src/index.ts", import.meta.url), "utf8");
const file = new URL("../docs/API.md", import.meta.url);
const WHO = [[/requireUser\("admin"\)/, "admin"], [/requireSupplier\(true\)/, "supplier owner"], [/requireSupplier\(\)/, "supplier owner or staff"], [/requireOperator\(\)/, "locker operator (own fridges) or admin"], [/requireUser\(\)/, "signed in"]];
const special = { "/tg/webhook": "Telegram (secret header)", "/auth/dev": "local / staging only", "/locker/scan": "door reader key, operator or admin", "/locker/events": "door reader key, operator or admin", "/locker/commands": "door reader key, operator or admin", "/locker/commands/:id/ack": "door reader key, operator or admin" };
const groups = new Map();
for (const m of src.matchAll(/^app\.(get|post|put|patch|delete)\("([^"]+)"(.*)$/gm)) {
  const path = m[2].replace(/\{[^}]*\}/g, (x) => (x.includes("|") ? ` (${x.slice(1, -1).replaceAll("|", " / ")})` : ""));
  const who = special[m[2]] ?? WHO.find(([re]) => re.test(m[3]))?.[1] ?? "public";
  const g = m[2].split("/")[1];
  groups.set(g, [...(groups.get(g) ?? []), `| ${m[1].toUpperCase()} | \`${path}\` | ${who} |`]);
}
const n = [...groups.values()].flat().length;
const text = `# API reference

Generated from \`apps/api/src/index.ts\` by \`scripts/gen-api-docs.mjs\` — don't edit by hand. ${n} routes.

- Base address: production \`https://cakeout-api.cakeout-api.workers.dev\`, staging \`https://cakeout-api-staging.cakeout-api.workers.dev\`.
- JSON in and out. Signed-in calls send \`Authorization: Bearer <session>\` (from \`/auth/telegram\` or \`/auth/webapp\`).
- Errors: \`{ "error": "<code>" }\` with 400 (bad input), 401 (not signed in), 403 (not allowed), 404, 409 (conflict), 429 (too many tries), 500.
- Money is whole UZS. \`kg\` items are sold in steps of 100 g (\`qty: 3\` = 300 g); fridge stock for \`kg\` is in grams.
- Times are UTC \`YYYY-MM-DD HH:MM:SS\`; report periods (\`from\`, \`to\`) are Tashkent dates.
- \`POST /orders\` accepts an \`Idempotency-Key\` header: repeating the call returns the first order.

${[...groups].map(([g, rows]) => `## /${g}\n\n| Method | Path | Who |\n|---|---|---|\n${rows.join("\n")}`).join("\n\n")}
`;
if (process.argv.includes("--check")) {
  let cur = ""; try { cur = readFileSync(file, "utf8"); } catch {}
  if (cur !== text) { console.error("docs/API.md is out of date — run: node scripts/gen-api-docs.mjs"); process.exit(1); }
  console.log(`docs/API.md matches the code (${n} routes)`);
} else { writeFileSync(file, text); console.log(`docs/API.md: ${n} routes`); }
