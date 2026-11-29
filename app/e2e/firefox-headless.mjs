// End-to-end test of the number-row tool shortcuts on a non-QWERTY layout.
//
// Playwright's bundled browsers do not run on NixOS, so this harness drives the
// system Firefox headless instead: it serves `dist/`, loads the editor in a
// same-origin iframe, dispatches AZERTY-shaped key events and asserts on the
// tool that gets selected. Run it with `npm run test:firefox-headless`.
//
// `FIREFOX` overrides the executable (default: `firefox` in PATH).

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = fileURLToPath(new URL("..", import.meta.url));
const firefox = process.env.FIREFOX ?? "firefox";
const timeoutMs = 45_000;
const dist = join(appDir, "dist");
const fixture = join(appDir, "e2e", "firefox-headless.html");

const types = {
  ".css": "text/css",
  ".gif": "image/gif",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

const run = (command, args, options) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", ...options });
    child.on("error", reject);
    child.on("exit", (code, signal) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} exited with ${code ?? signal}`)),
    );
  });

let resolveResult;
const result = new Promise((resolve) => {
  resolveResult = resolve;
});

const server = createServer(async (request, response) => {
  if (request.method === "POST" && request.url === "/__result") {
    let body = "";
    for await (const chunk of request) body += chunk;
    response.writeHead(204);
    response.end();
    resolveResult(JSON.parse(body));
    return;
  }

  if (request.url === "/__firefox_test.html") {
    response.writeHead(200, { "content-type": "text/html" });
    response.end(await readFile(fixture));
    return;
  }

  const pathname = normalize(decodeURIComponent(request.url.split("?")[0]));
  const file = join(dist, pathname === "/" ? "index.html" : pathname);
  if (!file.startsWith(dist + sep)) {
    response.writeHead(403);
    response.end("forbidden");
    return;
  }

  try {
    const body = await readFile(file);
    response.writeHead(200, {
      "content-type": types[extname(file)] ?? "application/octet-stream",
    });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end("not found");
  }
});

const main = async () => {
  console.log("building the site…");
  await run("npm", ["run", "build"], { cwd: appDir });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/__firefox_test.html`;
  const profile = await mkdtemp(join(tmpdir(), "excalidraw-firefox-"));

  console.log(`starting ${firefox} headless…`);
  const browser = spawn(
    firefox,
    ["--headless", "--no-remote", "--profile", profile, url],
    { stdio: "ignore", detached: true },
  );
  browser.unref();

  const timer = setTimeout(
    () => resolveResult({ pass: false, failures: [`no result after ${timeoutMs}ms`] }),
    timeoutMs,
  );

  try {
    const report = await result;
    clearTimeout(timer);
    for (const { name, tool } of report.results ?? []) {
      console.log(`  ${name}: ${tool}`);
    }
    if (report.typedKey !== undefined) {
      console.log(`  typed in input: ${report.typedKey}`);
    }
    if (report.radios) {
      console.log(`  radios: ${report.radios.join(" | ")}`);
    }
    if (!report.pass) {
      for (const failure of report.failures ?? []) {
        console.error(`FAIL ${failure}`);
      }
      throw new Error("number-row shortcuts failed in Firefox");
    }
    console.log("PASS number-row shortcuts work in Firefox");
  } finally {
    try {
      process.kill(-browser.pid, "SIGTERM");
    } catch {
      // already gone
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
    server.close();
  }
};

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
