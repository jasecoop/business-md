// Open a company in Control Station on this computer, starting the app if
// it isn't running. The app is started fully detached, so it keeps running
// after the AI session (or terminal) that started it ends.
//
//   npm run -s onboard:open -- <company-id> [page]   # start if needed, open the browser
//   npm run -s onboard:stop                   # stop an app started this way
//
// CONTROL_STATION_PORT changes the port (default 5181). The app's log and
// process ID are kept in .local-tools/ (ignored by Git).
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const app = resolve(fileURLToPath(new URL("..", import.meta.url)));
const state = join(app, ".local-tools");
const pidFile = join(state, "app.pid");
const port = Number(process.env.CONTROL_STATION_PORT) || 5181;
const origin = `http://127.0.0.1:${port}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// What's on the port: nothing, Control Station knowing this company,
// Control Station that doesn't know it yet (started before it was added),
// or something else.
export async function probe(company, base = origin) {
  try {
    const r = await fetch(`${base}/api/business-mapper?company=${encodeURIComponent(company)}&operation=get`, {
      signal: AbortSignal.timeout(3000),
    });
    const data = await r.json().catch(() => null);
    if (r.ok && data?.company === company) return "ready";
    if (data && typeof data.error === "string") return "unknown-company";
    return "other";
  } catch {
    return "down";
  }
}

const ownPid = () => {
  try {
    const pid = Number(readFileSync(pidFile, "utf8"));
    process.kill(pid, 0);
    return pid;
  } catch {
    return null;
  }
};

export function stopApp() {
  const pid = ownPid();
  if (pid) {
    try {
      process.kill(-pid); // its whole process group
    } catch {
      process.kill(pid);
    }
  }
  rmSync(pidFile, { force: true });
  return !!pid;
}

function startApp() {
  mkdirSync(state, { recursive: true });
  const log = openSync(join(state, "app.log"), "a");
  const child = spawn(
    process.execPath,
    [join(app, "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    { cwd: app, detached: true, stdio: ["ignore", log, log], env: process.env },
  );
  child.unref();
  closeSync(log);
  writeFileSync(pidFile, String(child.pid));
}

function openBrowser(url) {
  const [command, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  try {
    spawn(command, args, { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
  } catch {
    // No browser here (for example a remote machine); the URL is printed.
  }
}

// `page` is the app route to open, without the leading "#/" (default
// "processes"; onboarding uses "onboarding").
export async function openCompany(company, { browser = true, page = "processes" } = {}) {
  if (!/^[a-z0-9/-]{1,80}$/.test(page)) throw Error("Choose a page such as processes or onboarding.");
  // Read the registry fresh: the company may have been added moments ago.
  const registry = JSON.parse(readFileSync(join(app, "config/companies.json"), "utf8"));
  if (!Object.hasOwn(registry.companies ?? {}, company))
    throw Error(`No company called "${company}" here. Create it with npm run onboard:setup.`);
  let status = await probe(company);
  if (status === "unknown-company" && ownPid()) {
    stopApp(); // started before this company was added; restart to pick it up
    await sleep(1000);
    status = "down";
  }
  if (status === "unknown-company" || status === "other")
    throw Error(
      `Port ${port} is used by another app${status === "unknown-company" ? " (a Control Station started elsewhere)" : ""}. Stop it, or set CONTROL_STATION_PORT.`,
    );
  if (status === "down") {
    if (!existsSync(join(app, "node_modules/vite/bin/vite.js"))) throw Error("Run npm ci first.");
    startApp();
    for (let i = 0; i < 120 && status !== "ready"; i++) {
      await sleep(500);
      status = await probe(company);
    }
    if (status !== "ready")
      throw Error(`Control Station didn't start. See ${join(state, "app.log")}.`);
  }
  const url = `${origin}/?company=${encodeURIComponent(company)}#/${page}`;
  if (browser) openBrowser(url);
  return url;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [command, company, page] = process.argv.slice(2);
  try {
    if (command === "stop") console.log(stopApp() ? "Stopped." : "Not running.");
    else if (command === "open" && company)
      console.log(await openCompany(company, { browser: !process.env.CONTROL_STATION_NO_BROWSER, page: page || undefined }));
    else throw Error("Usage: onboarding-open.mjs open <company-id> [page] | stop");
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
