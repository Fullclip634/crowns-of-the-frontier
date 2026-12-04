import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {GATE_ARCH_HALF_WIDTH, shouldGateOpen} from '../src/gate-behavior.js';
import {WIDE_CITADEL_RULES_VERSION} from '../src/replay.js';

function cleanSim() {
  const sim = new Simulation({mode: 'sandbox', map: 'highlands', seed: 512});
  for (const e of sim.entities) {
    if (e.kind === 'resource' || e.kind === 'building') e.hp = 0;
  }
  sim.revision++;
  sim.visible.fill(1);
  sim.players[0].age = 3;
  return sim;
}

test('gate portcullis stays closed for distant, idle, flanking, parallel, wildlife, and unfinished cases', () => {
  const sim = cleanSim();
  const gate = sim.addBuilding('gate', 0, 0, 20, true, {angle: 0});

  // 1. Friendly soldier standing idle 4.0m behind gate (previously opened at 5.5m!)
  const distant = sim.addUnit('swordsman', 0, 0, 16);
  distant.moving = false;
  assert.equal(shouldGateOpen(sim, gate), false, 'distant idle ally must not lift portcullis');

  // 2. Friendly archer standing idle 1.6m behind gate defending it
  distant.z = 18.4;
  assert.equal(shouldGateOpen(sim, gate), false, 'idle defender behind gate must not lift portcullis');

  // 3. Friendly soldier walking parallel behind the wall
  distant.z = 18.4;
  distant.moving = true;
  distant.heading = Math.PI / 2; // moving along +X (parallel to wall)
  assert.equal(shouldGateOpen(sim, gate), false, 'ally walking parallel along wall must not lift portcullis');

  // 4. Friendly soldier walking AWAY from the gate
  distant.z = 18.4;
  distant.moving = true;
  distant.heading = Math.PI; // moving along -Z (away from gate at z=20)
  assert.equal(shouldGateOpen(sim, gate), false, 'ally walking away from gate must let portcullis close');

  // 5. Friendly soldier right beside flanking tower (|along| > archway)
  distant.x = 2.1;
  distant.z = 19.5;
  distant.heading = 0;
  assert.equal(shouldGateOpen(sim, gate), false, 'ally beside flanking tower must not lift portcullis');

  // 6. Unfinished gate stays closed even if ally stands inside
  distant.x = 0;
  distant.z = 20;
  gate.progress = 0.5;
  assert.equal(shouldGateOpen(sim, gate), false, 'gate under construction must stay closed');
  gate.progress = 1;

  // 7. Wildlife / neutral entities never open the gate
  distant.hp = 0;
  const deer = {id: 99999, kind: 'unit', type: 'villager', owner: -1, wildlife: true, hp: 20, x: 0, z: 20, r: 0.65, moving: true, heading: 0};
  sim.entities.push(deer);
  assert.equal(shouldGateOpen(sim, gate), false, 'wildlife must never lift portcullis');
});

test('gate portcullis opens tightly when an ally approaches and crosses at horizontal, vertical, and diagonal angles', () => {
  for (const angle of [0, Math.PI / 2, Math.PI / 4]) {
    const sim = cleanSim();
    const gate = sim.addBuilding('gate', 0, 0, 20, true, {angle});
    // Gate-local (0, depth) -> world: dx = sin(angle)*depth, dz = cos(angle)*depth
    const nx = Math.sin(angle);
    const nz = Math.cos(angle);
    const headingToward = Math.atan2(-nx, -nz);
    const headingAway = Math.atan2(nx, nz);

    // 3.8m away walking toward gate -> STILL CLOSED (too far!)
    const unit = sim.addUnit('swordsman', 0, nx * 3.8, 20 + nz * 3.8);
    unit.moving = true;
    unit.heading = headingToward;
    assert.equal(shouldGateOpen(sim, gate), false, `angle=${angle}: closed while still 3.8m away`);

    // 1.9m away walking straight into arch -> OPENS smoothly!
    unit.x = nx * 1.9;
    unit.z = 20 + nz * 1.9;
    assert.equal(shouldGateOpen(sim, gate), true, `angle=${angle}: opens tightly at 1.9m approach`);

    // Inside arch (depth = 0) -> STAYS OPEN!
    unit.x = 0;
    unit.z = 20;
    unit.moving = false;
    assert.equal(shouldGateOpen(sim, gate), true, `angle=${angle}: stays open while crossing archway`);

    // Exited 1.4m past gate walking away -> CLOSES immediately behind unit!
    unit.x = -nx * 1.4;
    unit.z = 20 - nz * 1.4;
    unit.moving = true;
    unit.heading = headingToward; // same travel vector, now moving AWAY on the negative side
    assert.equal(shouldGateOpen(sim, gate), false, `angle=${angle}: closes immediately once ally clears arch`);

    // Confirm reversed direction walking away on +side also closes
    unit.x = nx * 1.4;
    unit.z = 20 + nz * 1.4;
    unit.heading = headingAway;
    assert.equal(shouldGateOpen(sim, gate), false, `angle=${angle}: closes when walking away on +side`);
  }
});

test('enemy lockdown keeps metal portcullis shut when hostiles are outside even if defenders stand nearby', () => {
  const sim = cleanSim();
  const gate = sim.addBuilding('gate', 0, 0, 20, true, {angle: 0});

  // Hostile enemy outside the gate
  const enemy = sim.addUnit('swordsman', 1, 0, 22.1);
  enemy.moving = true;
  enemy.heading = Math.PI;
  assert.equal(shouldGateOpen(sim, gate), false, 'enemy alone never opens gate');

  // Friendly defender moving/standing 1.8m behind the gate while enemy is right outside -> LOCKED SHUT!
  const defender = sim.addUnit('spearman', 0, 0, 18.2);
  defender.moving = true;
  defender.heading = 0; // moving toward gate
  assert.equal(shouldGateOpen(sim, gate), false, 'enemy lockdown prevents pre-opening for nearby defenders');

  // Even 0.9m behind gate (still clear of the iron bars) while enemy is outside -> LOCKED SHUT!
  defender.z = 19.1;
  defender.moving = false;
  assert.equal(shouldGateOpen(sim, gate), false, 'enemy lockdown keeps metal shut until ally physically crosses bars');

  // Only while ally physically straddles the bar line (depth = 0) does metal lift to avoid clipping
  defender.z = 20.0;
  assert.equal(shouldGateOpen(sim, gate), true, 'allied sortie physically crossing bar line lifts portcullis');

  // Once enemy is eliminated, normal tight pre-opening resumes
  enemy.hp = 0;
  defender.z = 18.2;
  defender.moving = true;
  defender.heading = 0;
  assert.equal(shouldGateOpen(sim, gate), true, 'normal tight opening resumes once enemies are cleared');
});

test('hostile crowds bashing an intact gate cannot squeeze or path through while allies pass smoothly', () => {
  const sim = cleanSim();
  for (let x = -78; x <= 78; x += 2.85) {
    if (Math.abs(x) >= 4.5) sim.addBuilding('wall', 0, x, 20, true);
  }
  const gate = sim.addBuilding('gate', 0, 0, 20, true);
  gate.hp = gate.maxHp = 50000;

  const enemies = [];
  for (let i = 0; i < 10; i++) {
    enemies.push(sim.addUnit('swordsman', 1, (i % 5 - 2) * 1.2, 13 - Math.floor(i / 5) * 1.5));
  }
  const defender = sim.addUnit('villager', 0, 0, 25);

  // 1. Crowd bashes the gate directly (enters meleeWorkGrid cells!)
  sim.command(enemies.map(e => e.id), {type: 'attack', target: gate.id});
  for (let i = 0; i < 100; i++) sim.tick(0.1);
  assert.ok(gate.hp < 50000, 'hostile melee attackers can still strike the gate face');
  for (const e of enemies) {
    assert.ok(e.z < 19.3, `hostile attacker ${e.id} stayed outside gate while bashing (z=${e.z})`);
  }

  // 2. Crowd retargets villager behind gate & receives attackmove inside base -> ZERO breaches!
  sim.command(enemies.map(e => e.id), {type: 'attack', target: defender.id});
  for (let i = 0; i < 80; i++) sim.tick(0.1);
  sim.command(enemies.map(e => e.id), {type: 'attackmove', x: 0, z: 32});
  for (let i = 0; i < 80; i++) sim.tick(0.1);
  for (const e of enemies) {
    assert.ok(e.z < 19.3, `hostile attacker ${e.id} must not breach intact gate (z=${e.z})`);
  }

  // 3. Friendly battering ram & knight pass smoothly through their own allied gate
  const ram = sim.addUnit('ram', 0, 0, 28);
  const knight = sim.addUnit('knight', 0, 0, 30);
  sim.command([ram.id, knight.id], {type: 'move', x: 0, z: 10});
  for (let i = 0; i < 160; i++) sim.tick(0.1);
  assert.ok(ram.z < 14, `friendly ram passed smoothly through own gate (z=${ram.z})`);
  assert.ok(knight.z < 14, `friendly knight passed smoothly through own gate (z=${knight.z})`);
});

test('off-center movement orders route through the opening of a connected allied gate', () => {
  for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
    for (const type of ['swordsman', 'ram']) {
      const sim = cleanSim();
      const c = Math.cos(angle), s = Math.sin(angle);
      const point = (along, depth) => ({x: 0.4 + along * c + depth * s, z: 20 - along * s + depth * c});
      const gate = sim.addBuilding('gate', 0, 0.4, 20, true, {angle});
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          const p = point(side * (4.65 + i * 2.85), 0);
          sim.addBuilding('wall', 0, p.x, p.z, true, {angle});
        }
      }
      assert.equal(gate.wallLinks.length, 2);
      const offset = type === 'ram' ? -1.95 : 1.95;
      const start = point(offset, -4), finish = point(offset, 4);
      const unit = sim.addUnit(type, 0, start.x, start.z);
      unit.stance = 'passive';
      sim.command([unit.id], {type: 'move', ...finish});
      let crossed = false;
      for (let i = 0; i < 240; i++) {
        sim.tick(0.025);
        const dx = unit.x - gate.x, dz = unit.z - gate.z;
        if (!crossed && dx * s + dz * c >= 0) {
          assert.ok(Math.abs(dx * c - dz * s) <= GATE_ARCH_HALF_WIDTH, `${type} crosses through the arch at ${angle}`);
          assert.equal(shouldGateOpen(sim, gate), true, 'the portcullis opens as the unit passes');
          crossed = true;
        }
      }
      assert.ok(crossed, `${type} reached the other side at ${angle}`);
      assert.ok(Math.hypot(finish.x - unit.x, finish.z - unit.z) < 1.51);
    }
  }
});

test('unfinished gates block the arch and old replays keep their original gate movement', () => {
  const sim = cleanSim();
  const gate = sim.addBuilding('gate', 0, 0, 20, false, {angle: 0});
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) sim.addBuilding('wall', 0, side * (4.65 + i * 2.85), 20, true, {angle: 0});
  }
  const unit = sim.addUnit('swordsman', 0, 0, 16);
  unit.stance = 'passive';
  sim.command([unit.id], {type: 'move', x: 0, z: 24});
  for (let i = 0; i < 96; i++) sim.tick(0.025);
  assert.ok(unit.z < 19.15, 'a gate foundation blocks the arch');
  gate.progress = 1;
  sim.revision++;
  sim.command([unit.id], {type: 'move', x: 0, z: 24});
  for (let i = 0; i < 160; i++) sim.tick(0.025);
  assert.ok(unit.z > 22, 'the arch becomes usable after construction completes');

  const replay = new Simulation({
    mode: 'sandbox', map: 'highlands', seed: 512, replay: true, simulationRules: WIDE_CITADEL_RULES_VERSION,
  });
  for (const e of replay.entities) e.hp = 0;
  replay.revision++;
  replay.addBuilding('gate', 0, 0, 20, true, {angle: 0});
  const legacyUnit = replay.addUnit('swordsman', 0, 1.95, 16);
  replay.command([legacyUnit.id], {type: 'move', x: 1.95, z: 24});
  for (let i = 0; i < 160; i++) replay.tick(0.025);
  assert.equal(legacyUnit.x, 1.95);
  assert.ok(legacyUnit.z > 22, 'older recordings preserve the original off-center route');
});
