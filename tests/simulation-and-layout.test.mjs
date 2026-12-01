import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const esbuild = require("../node_modules/esbuild");

const ROOT = path.resolve(import.meta.dirname, "..");
const TMP_DIR = path.join(ROOT, ".tmp-test");

/**
 * Bundles TypeScript source modules cleanly via the workspace esbuild binary
 * so Node test runner verifies real application logic with zero extra deps.
 */
function buildTestBundle() {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  esbuild.buildSync({
    entryPoints: [
      path.join(ROOT, "src/lib/simulation.ts"),
      path.join(ROOT, "src/lib/isometric.ts"),
      path.join(ROOT, "src/lib/agentMovement.ts"),
      path.join(ROOT, "src/lib/agentStateAnimation.ts"),
      path.join(ROOT, "src/lib/codexPetSprites.ts"),
      path.join(ROOT, "src/data/agents.ts"),
      path.join(ROOT, "src/data/officeZones.ts"),
      path.join(ROOT, "src/data/officeSceneV2Layout.ts"),
      path.join(ROOT, "src/data/officeSceneV2Anchors.ts"),
    ],
    outdir: TMP_DIR,
    outbase: path.join(ROOT, "src"),
    bundle: true,
    format: "esm",
    platform: "node",
    logLevel: "silent",
  });
}

async function loadMod(relJsPath) {
  return import(pathToFileURL(path.join(TMP_DIR, relJsPath)).href);
}

buildTestBundle();

test.after(() => {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
});

test("agents catalog has 21 unique agents across valid V2 zones and available pet slugs", async () => {
  const { buildAgents, INITIAL_AGENTS } = await loadMod("data/agents.js");
  const { V2_ZONES } = await loadMod("data/officeSceneV2Layout.js");
  const { isPetAvailable } = await loadMod("lib/codexPetSprites.js");

  const agents = buildAgents();
  assert.equal(agents.length, 21);
  assert.equal(INITIAL_AGENTS.length, 21);
  assert.equal(new Set(agents.map((a) => a.id)).size, 21);

  const zoneIds = new Set(V2_ZONES.map((z) => z.id));
  for (const agent of agents) {
    assert.ok(zoneIds.has(agent.zone), `Invalid zone ${agent.zone} for ${agent.id}`);
    assert.ok(agent.energy >= 15 && agent.energy <= 100, `Out-of-bounds energy on ${agent.id}`);
    assert.ok(isPetAvailable(agent.petSlug), `Pet slug ${agent.petSlug} missing for ${agent.id}`);
  }
});

test("simulation tick, simulateHour, and resetDay preserve agent count, bounds, and timeline cap", async () => {
  const { initialSnapshot, tick, simulateHour, resetDay, agentsInZone, zoneNameOf } =
    await loadMod("lib/simulation.js");

  const start = initialSnapshot();
  assert.equal(start.agents.length, 21);
  assert.equal(start.events.length, 0);

  let afterTicks = start;
  for (let i = 0; i < 12; i += 1) {
    afterTicks = tick(afterTicks, 5);
  }
  assert.equal(afterTicks.agents.length, 21);
  assert.ok(afterTicks.events.length <= 40);
  for (const a of afterTicks.agents) {
    assert.ok(a.energy >= 15 && a.energy <= 100, `Energy out of range after ticks: ${a.energy}`);
  }

  const afterHour = simulateHour(afterTicks);
  assert.equal(afterHour.agents.length, 21);
  assert.ok(afterHour.events.length <= 40);

  const reset = resetDay();
  assert.equal(reset.agents.length, 21);
  assert.equal(reset.events.length, 0);
  assert.ok(agentsInZone(reset.agents, "engineering-pods").length >= 1);
  assert.ok(zoneNameOf("engineering-pods").length > 0);
});

test("isometric projections, diamond clip-paths, and depth ordering behave deterministically", async () => {
  const { DEFAULT_TILE, gridToScreen, gridCenterToScreen, rectToCssBox, depthKey } =
    await loadMod("lib/isometric.js");

  const origin = gridToScreen(0, 0, DEFAULT_TILE);
  assert.deepEqual(origin, { x: 0, y: 0 });
  assert.deepEqual(gridCenterToScreen(0, 0, DEFAULT_TILE), { x: 0, y: DEFAULT_TILE.h / 2 });

  const box = rectToCssBox({ x: 1, y: 1, w: 6, h: 5 }, DEFAULT_TILE);
  assert.ok(box.width > 0 && box.height > 0);
  assert.ok(box.clipPath.startsWith("polygon("));
  assert.ok(depthKey(5, 5) > depthKey(1, 2));
});

test("V2 layout zones, anchors, furniture links, and movement store invariants hold", async () => {
  const { V2_GRID, V2_ZONES, V2_FURNITURE, v2Metrics } =
    await loadMod("data/officeSceneV2Layout.js");
  const { V2_ANCHORS, validateV2Anchors } = await loadMod("data/officeSceneV2Anchors.js");
  const { buildAgents } = await loadMod("data/agents.js");
  const { AgentMotionStore, easeInOutCubic, activityForState, homeZoneForRole } =
    await loadMod("lib/agentMovement.js");
  const { animationForState, isWalkingState } =
    await loadMod("lib/agentStateAnimation.js");

  assert.deepEqual(V2_GRID, { w: 32, h: 26 });
  assert.equal(V2_ZONES.length, 8);
  assert.ok(V2_FURNITURE.length >= 40);
  assert.equal(v2Metrics().total, V2_FURNITURE.length);

  const anchorCheck = validateV2Anchors();
  assert.deepEqual(anchorCheck, { ok: true, missing: [] });
  assert.ok(V2_ANCHORS.length >= 20);

  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  assert.equal(activityForState("In Meeting"), "meeting");
  assert.equal(homeZoneForRole("Security"), "command-center");
  assert.equal(animationForState("Blocked"), "failed");
  assert.equal(isWalkingState("Shipping"), true);
  assert.equal(isWalkingState("Idle"), false);

  const store = new AgentMotionStore();
  const initialAgents = buildAgents();
  store.sync(initialAgents, 1000);
  const moved = initialAgents.map((a, idx) =>
    idx === 0 ? { ...a, gridX: a.gridX + 2, gridY: a.gridY + 1 } : a
  );
  store.sync(moved, 1010);
  const motion = store.get(moved[0].id);
  assert.ok(motion, "Motion state missing after sync");
  assert.equal(motion.targetX, moved[0].gridX);
  assert.equal(motion.isMoving, true);
});
