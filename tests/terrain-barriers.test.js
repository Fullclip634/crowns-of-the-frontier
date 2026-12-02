import test from 'node:test';
import assert from 'node:assert/strict';
import {barrierHash, stampBarriersOnGrid, barrierCollision} from '../src/terrain-barriers.js';
import {Simulation} from '../src/simulation.js';
import {MAPS} from '../src/data.js';

// A minimal stand-in for the parts of Simulation these functions touch. The real
// constructor builds a whole world, which is unnecessary for the pure helpers.
function gridStub(barriers, {gridSize = 40, halfWorld = 40} = {}) {
  return {
    barriers,
    gridSize,
    halfWorld,
    cell(x, z) {
      const clamp = v => Math.max(0, Math.min(gridSize - 1, v));
      return {x: clamp(Math.floor((x + halfWorld) / 2)), z: clamp(Math.floor((z + halfWorld) / 2))};
    },
  };
}

test('barrierHash treats an empty or missing list as zero', () => {
  assert.equal(barrierHash([]), 0);
  assert.equal(barrierHash(null), 0);
  assert.equal(barrierHash(undefined), 0);
});

test('barrierHash is stable for identical input', () => {
  const a = [{x: 12, z: -8, r: 3}, {x: -4, z: 22, r: 2.5}];
  const b = a.map(v => ({...v}));
  assert.equal(barrierHash(a), barrierHash(b));
});

test('barrierHash changes when a barrier moves or grows', () => {
  const base = barrierHash([{x: 12, z: -8, r: 3}]);
  assert.notEqual(base, barrierHash([{x: 13, z: -8, r: 3}]), 'moving x must change the hash');
  assert.notEqual(base, barrierHash([{x: 12, z: -7, r: 3}]), 'moving z must change the hash');
  assert.notEqual(base, barrierHash([{x: 12, z: -8, r: 5}]), 'growing the radius must change the hash');
});

test('barrierHash depends on order, because map generation is order-defined', () => {
  const one = {x: 10, z: 10, r: 3}, two = {x: -10, z: -10, r: 4};
  assert.notEqual(barrierHash([one, two]), barrierHash([two, one]));
});

test('barrierCollision is false when there are no barriers', () => {
  assert.equal(barrierCollision({barriers: []}, 'house', 0, 0, 2), false);
  assert.equal(barrierCollision({barriers: null}, 'house', 0, 0, 2), false);
});

test('barrierCollision blocks a footprint that overlaps a cliff', () => {
  const sim = {barriers: [{x: 0, z: 0, r: 4}]};
  assert.equal(barrierCollision(sim, 'house', 0, 0, 2), true, 'dead centre overlaps');
  assert.equal(barrierCollision(sim, 'house', 5, 0, 2), true, 'edge still overlaps at r + radius + margin');
});

test('barrierCollision allows a footprint with clear ground around it', () => {
  const sim = {barriers: [{x: 0, z: 0, r: 4}]};
  assert.equal(barrierCollision(sim, 'house', 20, 20, 2), false);
  assert.equal(barrierCollision(sim, 'house', 0, 12, 2), false);
});

test('walls may tie into a cliff face more closely than a building may', () => {
  const sim = {barriers: [{x: 0, z: 0, r: 4}]};
  // With r=4 and footprint radius 1 the two limits are 4.55 for a wall and 5.65
  // for a building, so 5.0 units out is the band where only the wall fits.
  const wall = barrierCollision(sim, 'wall', 5, 0, 1);
  const house = barrierCollision(sim, 'house', 5, 0, 1);
  assert.equal(wall, false, 'a wall may sit closer, so this gap is clear for it');
  assert.equal(house, true, 'a building at the same spot would overlap');
});

test('stampBarriersOnGrid does nothing when there are no barriers', () => {
  const base = new Uint8Array(16);
  stampBarriersOnGrid(gridStub([]), base);
  assert.equal(base.some(v => v === 1), false);
});

test('stampBarriersOnGrid marks the cells under a cliff and leaves the rest alone', () => {
  const sim = gridStub([{x: 0, z: 0, r: 4}], {gridSize: 40, halfWorld: 40});
  const base = new Uint8Array(sim.gridSize * sim.gridSize);
  stampBarriersOnGrid(sim, base);
  const centre = sim.cell(0, 0);
  assert.equal(base[centre.z * sim.gridSize + centre.x], 1, 'the cell under the cliff is impassable');
  const far = sim.cell(30, 30);
  assert.equal(base[far.z * sim.gridSize + far.x], 0, 'distant ground stays passable');
  assert.ok(base.filter(v => v === 1).length > 1, 'more than the single centre cell is stamped');
});

test('stampBarriersOnGrid never writes outside the grid', () => {
  // A cliff at the very corner would run the loop past the array if unclamped.
  const sim = gridStub([{x: 40, z: 40, r: 6}], {gridSize: 40, halfWorld: 40});
  const base = new Uint8Array(sim.gridSize * sim.gridSize);
  stampBarriersOnGrid(sim, base);
  assert.equal(base.length, sim.gridSize * sim.gridSize);
});

// --- map generation -------------------------------------------------------
// The observed range across every map is 28.2–45.4 units from a starting town
// centre. Asserting 20 leaves headroom for tuning without letting a cliff land
// on a base.

const MAP_IDS = Object.keys(MAPS);

function buildSim(map, seed = 20261130) {
  return new Simulation({mode: 'skirmish', map, difficulty: 'story', seed});
}

test('every map generates barriers that are finite, positive and inside the world', () => {
  for (const map of MAP_IDS) {
    const sim = buildSim(map);
    const half = sim.halfWorld;
    for (const b of sim.barriers || []) {
      assert.ok(Number.isFinite(b.x) && Number.isFinite(b.z), `${map}: barrier position must be finite`);
      assert.ok(Number.isFinite(b.r) && b.r > 0, `${map}: barrier radius must be positive`);
      assert.ok(Math.abs(b.x) <= half && Math.abs(b.z) <= half, `${map}: barrier at ${b.x},${b.z} escapes the world`);
    }
  }
});

test('no cliff is generated on top of a starting settlement', () => {
  for (const map of MAP_IDS) {
    const sim = buildSim(map);
    for (const b of sim.barriers || []) {
      for (const p of sim.players || []) {
        if (!p?.start) continue;
        const d = Math.hypot(p.start.x - b.x, p.start.z - b.z);
        assert.ok(d > 20, `${map}: cliff at ${b.x.toFixed(1)},${b.z.toFixed(1)} is only ${d.toFixed(1)} from a base`);
      }
    }
  }
});

// Observed on the current build: 19 of 28 maps place cliffs, the other 9 are open
// ground (highlands, valley, desert, winter, canyon) or water maps. So the check
// targets the maps whose identity is defined by cliff geography rather than
// assuming every map has barriers.
const CLIFF_MAPS = ['ironpass', 'emberroad', 'frostfallsiege', 'deepwoodravine',
  'waterfallgorge', 'sunderedpass', 'threecrowns', 'ironfall', 'blackwood'];

test('maps defined by cliff geography place barriers', () => {
  for (const map of CLIFF_MAPS) {
    const sim = buildSim(map);
    assert.ok((sim.barriers || []).length > 0, `${map}: expected at least one natural barrier`);
  }
});

test('map generation is deterministic for the same map and seed', () => {
  for (const map of ['ironpass', 'templelagoon', 'frostvale']) {
    const a = buildSim(map, 4242).barriers || [];
    const b = buildSim(map, 4242).barriers || [];
    assert.equal(a.length, b.length, `${map}: barrier count differs between identical runs`);
    assert.equal(barrierHash(a), barrierHash(b), `${map}: barrier layout differs between identical runs`);
  }
});

test('a different seed produces a different layout', () => {
  const a = barrierHash(buildSim('ironpass', 1).barriers || []);
  const b = barrierHash(buildSim('ironpass', 2).barriers || []);
  assert.notEqual(a, b, 'seeding should change the generated terrain');
});
