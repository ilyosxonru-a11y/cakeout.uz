// First-time local setup: create apps/api/.dev.vars from the example (fake local values) if it's missing.
import { copyFileSync, existsSync } from "node:fs";

const vars = new URL("../apps/api/.dev.vars", import.meta.url);
if (existsSync(vars)) console.log("apps/api/.dev.vars already exists — left as is");
else {
  copyFileSync(new URL("../apps/api/.dev.vars.example", import.meta.url), vars);
  console.log("created apps/api/.dev.vars from the example (local test values only)");
}
