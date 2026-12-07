import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.resolve(here, "..");
const publicPort = String(process.env.LOCAL_REVIEW_PUBLIC_PORT || "3129");
const publicHost = process.env.DALPHA_BIND_HOST || "127.0.0.1";
const gatewayPort = String(process.env.LOCAL_REVIEW_GATEWAY_PORT || "4129");
const nextBin = fileURLToPath(import.meta.resolve("next/dist/bin/next"));

const children = [
  spawn(process.execPath, [path.join(here, "gateway.mjs")], {
    cwd: publicRoot,
    env: { ...process.env, PLAYWRIGHT_GATEWAY_PORT: gatewayPort, LOCAL_REVIEW_PUBLIC_PORT: publicPort },
    stdio: "inherit",
  }),
  spawn(process.execPath, [nextBin, "dev", publicRoot, "--hostname", publicHost, "--port", publicPort], {
    // api.ts resolves saved snapshots relative to cwd. Keep this fixture review
    // separate from the preserved .visual-snapshots in the app directory.
    cwd: here,
    env: {
      ...process.env,
      PUBLIC_ACCESS_MODE: "public",
      PUBLIC_SITE_URL: `http://127.0.0.1:${publicPort}`,
      PUBLIC_TOKEN_BOARD_API_ENABLED: "true",
      ROBINHOOD_TOKEN_BOARD_PUBLIC_ENABLED: "false",
      PUBLIC_TOKEN_CHART_API_ENABLED: "false",
      PUBLIC_GATEWAY_BASE_URL: `http://127.0.0.1:${gatewayPort}`,
      PUBLIC_GATEWAY_SERVICE_TOKEN: "local-review-fixture",
      PUBLIC_TOKEN_BOARD_LAUNCH_MODE: "live",
      PLAYWRIGHT_NEXT_DIST_DIR: `.next-dalpha-${publicPort}`,
    },
    stdio: "inherit",
  }),
];

let closing = false;
function close(exitCode = 0) {
  if (closing) return;
  closing = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  setTimeout(() => process.exit(exitCode), 250).unref();
}

for (const child of children) {
  child.on("exit", (code, signal) => {
    if (!closing) {
      console.error(`Local review child stopped (${signal || code}).`);
      close(code || 1);
    }
  });
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => close(0));
}

console.log(`DALPHA web (sample data): http://127.0.0.1:${publicPort}`);
