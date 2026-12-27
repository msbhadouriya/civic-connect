import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { parseEnv } from "node:util";

const [major, minor] = process.versions.node.split(".").map(Number);
if (major !== 24 || minor < 11) {
  console.error("Civic Connect requires Node.js 24.11 or later in the 24.x line. Run npm ci after switching versions.");
  process.exit(1);
}

if (!existsSync("server/node_modules/express/package.json")) {
  console.log("Installing backend dependencies from server/package-lock.json…");
  const install = spawnSync(process.execPath, [process.env.npm_execpath, "--prefix", "server", "ci"], { stdio: "inherit" });
  if (install.status !== 0) process.exit(install.status ?? 1);
}

const local = existsSync("server/.env") ? parseEnv(readFileSync("server/.env", "utf8")) : {};
const settings = { ...local, ...process.env };
if (local.EVIDENCE_STORAGE_ENABLED !== "true" || !local.SUPABASE_EVIDENCE_SECRET_KEY?.trim()) {
  console.warn("Private uploads unavailable. Set EVIDENCE_STORAGE_ENABLED=true and SUPABASE_EVIDENCE_SECRET_KEY in server/.env.");
}
if (!settings.GEMINI_API_KEY?.trim() || !settings.GEMINI_MODEL?.trim() ||
    ["AI_ENABLED", "AI_DATA_HANDLING_APPROVED", "AI_LOCAL_AUTOMATIC_ANALYSIS"].some(key => settings[key] !== "true")) {
  console.warn("Automatic photo analysis unavailable. See docs/LOCAL_SETUP_GUIDE.md for Gemini settings and approval requirements.");
}
