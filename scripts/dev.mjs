import "./prepare-dev.mjs";
import { constants, copyFileSync, existsSync } from "node:fs";
import { createServer } from "node:net";
import { parseArgs } from "node:util";
import concurrently from "concurrently";
import { loadEnv } from "vite";

const { values } = parseArgs({ options: {
  port: { type: "string" }, host: { type: "string", default: "127.0.0.1" },
  strictPort: { type: "boolean" },
} });

async function availablePort(host, preferred, strict, exclude) {
  if (!Number.isInteger(preferred) || preferred < 1 || preferred > 65535) throw Error("Invalid port.");
  for (let port = preferred; port <= Math.min(65535, preferred + 30); port++) {
    if (port === exclude) continue;
    const socket = createServer();
    try {
      await new Promise((resolve, reject) => socket.once("error", reject).listen(port, host, resolve));
      await new Promise(resolve => socket.close(resolve));
      return port;
    } catch (error) {
      if (strict || !["EADDRINUSE", "EACCES"].includes(error.code)) break;
    }
  }
  throw Error(`Cannot bind ${host}:${preferred}. Stop the conflicting service or choose a free port.`);
}

async function start() {
  if (!existsSync("server/.env")) copyFileSync("server/.env.example", "server/.env", constants.COPYFILE_EXCL);
  const { loadConfig } = await import("../server/src/config/env.ts");
  const web = loadEnv("development", process.cwd(), "VITE_");
  const config = loadConfig();
  if (config.SUPABASE_URL !== web.VITE_SUPABASE_URL) {
    throw Error("Supabase project mismatch. Check server/.env and the frontend VITE_SUPABASE_URL.");
  }
  if (!["127.0.0.1", "localhost"].includes(values.host)) throw Error("Use a local development host.");
  const webPort = await availablePort(values.host, Number(values.port ?? 5173), values.strictPort);
  const apiPort = await availablePort(config.HOST, config.PORT, false, webPort);
  const origin = `http://${values.host}:${webPort}`;
  const apiHost = config.HOST === "::1" ? "[::1]" : config.HOST;
  const api = `http://${apiHost}:${apiPort}${config.API_PREFIX}`;
  const origins = [...new Set([...config.FRONTEND_ORIGINS, origin])].join(",");
  console.log(`Civic Connect: ${origin} | API: ${api}`);
  if (web.VITE_API_BASE_URL && web.VITE_API_BASE_URL !== api) {
    console.warn("Using the automatically selected local API. Use npm run dev:web for a separate API.");
  }
  const { result } = concurrently([
    { name: "api", command: "npm run dev:server", env: { PORT: String(apiPort), FRONTEND_ORIGINS: origins } },
    { name: "web", command: `vite --host ${values.host} --port ${webPort} --strictPort`, env: { VITE_API_BASE_URL: api } },
  ], { killOthersOn: ["success", "failure"] });
  await result;
}

start().catch(error => {
  if (error instanceof Error) console.error(error.message);
  process.exitCode = 1;
});
