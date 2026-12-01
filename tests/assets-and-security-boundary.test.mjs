import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

function walkSrc(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSrc(full, out);
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

test("all indexed Codex Pet directories provide valid pet.json metadata and non-empty spritesheets", () => {
  const indexPath = path.join(ROOT, "public/sprites/codex-pets/index.json");
  const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));
  assert.ok(Array.isArray(index.pets) && index.pets.length >= 30);

  for (const pet of index.pets) {
    const dir = path.join(ROOT, "public/sprites/codex-pets", pet.slug);
    const metaPath = path.join(dir, "pet.json");
    const sheetPath = path.join(dir, "spritesheet.webp");
    assert.ok(fs.existsSync(metaPath), `Missing pet.json for ${pet.slug}`);
    assert.ok(fs.existsSync(sheetPath), `Missing spritesheet.webp for ${pet.slug}`);
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    assert.ok(meta && typeof meta === "object");
    assert.ok(fs.statSync(sheetPath).size > 1024, `Spritesheet unexpectedly small for ${pet.slug}`);
  }
});

test("runtime client source enforces zero dangerous sinks, zero secrets, and zero external network fetches", () => {
  const srcFiles = walkSrc(path.join(ROOT, "src"));
  assert.ok(srcFiles.length >= 25);

  const forbidden = [
    /dangerouslySetInnerHTML/,
    /\beval\s*\(/,
    /new\s+Function\s*\(/,
    /VITE_[A-Z0-9_]*(KEY|SECRET|TOKEN)/,
    /sk_live_|sk_test_|AIzaSy[A-Za-z0-9_-]{20}|ghp_[A-Za-z0-9]{20}/,
    /\bfetch\s*\(/,
    /new\s+XMLHttpRequest\b/,
    /new\s+WebSocket\b/,
  ];

  for (const file of srcFiles) {
    const content = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);
    for (const pat of forbidden) {
      assert.equal(pat.test(content), false, `Forbidden pattern ${pat} detected in ${rel}`);
    }
  }
});

test("SECURITY.md, SECURITY_BOUNDARY_ASSURANCE.md, and vercel.json hardening headers are configured", () => {
  assert.ok(fs.existsSync(path.join(ROOT, "SECURITY.md")));
  assert.ok(fs.existsSync(path.join(ROOT, "docs/SECURITY_BOUNDARY_ASSURANCE.md")));

  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  assert.equal(vercel.git?.deploymentEnabled?.main, false);
  const rootRule = vercel.headers?.find((h) => h.source === "/(.*)");
  assert.ok(rootRule, "vercel.json missing root security header rule");
  const hdrMap = Object.fromEntries(rootRule.headers.map((h) => [h.key, h.value]));
  assert.equal(hdrMap["X-Content-Type-Options"], "nosniff");
  assert.equal(hdrMap["X-Frame-Options"], "DENY");
  assert.equal(hdrMap["Referrer-Policy"], "strict-origin-when-cross-origin");
});
