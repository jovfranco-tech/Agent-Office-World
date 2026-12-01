import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import net from "node:net";

const ROOT = path.resolve(import.meta.dirname, "..");

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

test("production dist/ artifacts exist and serve cleanly via local vite preview", async () => {
  const distIndex = path.join(ROOT, "dist/index.html");
  assert.ok(fs.existsSync(distIndex), "dist/index.html missing — run npm run build first");
  const html = fs.readFileSync(distIndex, "utf8");
  const jsMatch = html.match(/src="(\/assets\/[^"]+\.js)"/);
  const cssMatch = html.match(/href="(\/assets\/[^"]+\.css)"/);
  assert.ok(jsMatch, "dist/index.html missing built JS entry");
  assert.ok(cssMatch, "dist/index.html missing built CSS entry");

  const port = await getFreePort();
  const viteBin = path.join(ROOT, "node_modules/vite/bin/vite.js");
  const child = spawn(
    process.execPath,
    [viteBin, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    { cwd: ROOT, stdio: "ignore" }
  );

  try {
    const base = `http://127.0.0.1:${port}`;
    const rootRes = await waitForServer(base + "/");
    assert.equal(rootRes.status, 200);
    const body = await rootRes.text();
    assert.ok(body.includes("Agent Office World"));

    const jsRes = await fetch(base + jsMatch[1]);
    assert.equal(jsRes.status, 200);
    const cssRes = await fetch(base + cssMatch[1]);
    assert.equal(cssRes.status, 200);

    const petsIndexRes = await fetch(base + "/sprites/codex-pets/index.json");
    assert.equal(petsIndexRes.status, 200);
    const petsIndex = await petsIndexRes.json();
    for (const pet of petsIndex.pets) {
      const sheetRes = await fetch(`${base}/sprites/codex-pets/${pet.slug}/spritesheet.webp`, {
        method: "HEAD",
      });
      assert.equal(sheetRes.status, 200, `Spritesheet 200 failed for ${pet.slug}`);
    }
  } finally {
    child.kill("SIGTERM");
  }
});
