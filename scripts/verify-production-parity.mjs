import assert from "node:assert/strict";

const BASE_URL = "https://agent-office-world.vercel.app";

async function main() {
  const rootRes = await fetch(`${BASE_URL}/`);
  assert.equal(rootRes.status, 200, `Expected 200 on ${BASE_URL}/`);
  const html = await rootRes.text();
  assert.ok(html.includes("<title>Agent Office World</title>"), "Expected app title in live HTML");

  const jsMatch = html.match(/src="(\/assets\/[^"]+\.js)"/);
  const cssMatch = html.match(/href="(\/assets\/[^"]+\.css)"/);
  assert.ok(jsMatch && cssMatch, "Expected JS & CSS bundle references on live HTML");

  const [jsRes, cssRes, idxRes] = await Promise.all([
    fetch(`${BASE_URL}${jsMatch[1]}`, { method: "HEAD" }),
    fetch(`${BASE_URL}${cssMatch[1]}`, { method: "HEAD" }),
    fetch(`${BASE_URL}/sprites/codex-pets/index.json`),
  ]);
  assert.equal(jsRes.status, 200, "Live JS bundle must return 200");
  assert.equal(cssRes.status, 200, "Live CSS bundle must return 200");
  assert.equal(idxRes.status, 200, "Live pets index must return 200");

  const idx = await idxRes.json();
  assert.ok(Array.isArray(idx.pets) && idx.pets.length >= 30);

  let verifiedPets = 0;
  for (const pet of idx.pets) {
    const res = await fetch(`${BASE_URL}/sprites/codex-pets/${pet.slug}/spritesheet.webp`, {
      method: "HEAD",
    });
    assert.equal(res.status, 200, `Live spritesheet missing for ${pet.slug}`);
    verifiedPets += 1;
  }

  console.log(
    JSON.stringify(
      {
        url: BASE_URL,
        status: "PASS",
        html_status: 200,
        js_bundle: jsMatch[1],
        css_bundle: cssMatch[1],
        verified_pets: verifiedPets,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
