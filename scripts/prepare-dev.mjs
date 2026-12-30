import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const [major, minor] = process.versions.node.split(".").map(Number);
if (major !== 24 || minor < 11) {
  console.error("Civic Connect requires Node.js 24.11 or later in the 24.x line. Run npm install after switching versions.");
  process.exit(1);
}

// Vercel builds the frontend only. Render installs the API from its own lockfile.
if (process.env.VERCEL === "1") process.exit(0);

const marker = "server/node_modules/.civic-install";
const fingerprint = createHash("sha256")
  .update(readFileSync("server/package-lock.json"))
  .update(readFileSync("server/package.json"))
  .update(process.platform + process.arch + process.versions.modules)
  .digest("hex");
if (!existsSync(marker) || readFileSync(marker, "utf8") !== fingerprint ||
    !existsSync("server/node_modules/express/package.json")) {
  console.log("Installing backend dependencies from server/package-lock.json…");
  const install = spawnSync(process.execPath, [process.env.npm_execpath, "--prefix", "server", "ci"], { stdio: "inherit" });
  if (install.status !== 0) process.exit(install.status ?? 1);
  writeFileSync(marker, fingerprint);
}
