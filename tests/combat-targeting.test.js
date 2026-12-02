import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VALID_STANCES, unitAttackRange, defensiveLeashRadius, ensureGuardPost,
  withinDefensiveLeash, applyRallyOrder, pickCombatTarget, alertNearbyDefenders,
  pickBuildingTarget, combatScoreAdjustment,
} from '../src/combat-targeting.js';
import {Simulation} from '../src/simulation.js';
import {UNITS} from '../src/data.js';

const sandbox = () => new Simulation({mode: 'sandbox', difficulty: 'story'});

test('the stance list is the three the UI offers', () => {
  assert.deepEqual([...VALID_STANCES], ['hold', 'defensive', 'aggressive']);
  assert.ok(Object.isFrozen(VALID_STANCES));
});

test('unitAttackRange returns the unit range and zero for unknown types', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  assert.equal(unitAttackRange(sim, spear), UNITS.spearman.range || 0);
  assert.equal(unitAttackRange(sim, {type: 'not-a-unit', owner: 0}), 0);
  assert.equal(unitAttackRange(sim, null), 0);
});

test('ranged technology extends a ranged unit but not a melee one', () => {
  const sim = sandbox();
  const archer = sim.addUnit('archer', 0, 0, 0);
  const spear = sim.addUnit('spearman', 0, 4, 0);
  const before = unitAttackRange(sim, archer);
  sim.players[0].tech = {...sim.players[0].tech, ranged: 2};
  assert.equal(unitAttackRange(sim, archer), before + 2, 'archers gain range from the ranged line');
  assert.equal(unitAttackRange(sim, spear), UNITS.spearman.range || 0, 'melee range must not change');
});

test('defensiveLeashRadius has a floor so short-range units still guard ground', () => {
  assert.equal(defensiveLeashRadius(0), 12.5);
  assert.equal(defensiveLeashRadius(2), 12.5, 'below the floor the floor wins');
  assert.equal(defensiveLeashRadius(9), 12.5, '9 + 3.5 is still under the floor');
  assert.equal(defensiveLeashRadius(20), 23.5, 'long range extends the leash');
  assert.equal(defensiveLeashRadius(undefined), 12.5);
});

test('ensureGuardPost pins the post once and does not drift with the unit', () => {
  const e = {x: 10, z: -6};
  const post = ensureGuardPost(e);
  assert.deepEqual(post, {x: 10, z: -6});
  e.x = 40; e.z = 40;
  assert.deepEqual(ensureGuardPost(e), {x: 10, z: -6}, 'moving the unit must not move the post');
});

test('withinDefensiveLeash allows a threat inside the radius', () => {
  const post = {x: 0, z: 0};
  const e = {x: 0, z: 0};
  assert.equal(withinDefensiveLeash(e, {x: 8, z: 0, r: 0}, post, 12.5, 3), true);
});

test('withinDefensiveLeash rejects a threat well outside the radius', () => {
  const post = {x: 0, z: 0};
  const e = {x: 0, z: 0};
  assert.equal(withinDefensiveLeash(e, {x: 60, z: 0, r: 0}, post, 12.5, 3), false);
});

test('a unit standing on its post may still shoot something at the edge of its range', () => {
  const post = {x: 0, z: 0};
  const e = {x: 0, z: 0};
  // 20 units away: outside a 12.5 leash, but inside a 25 weapon range.
  const target = {x: 20, z: 0, r: 0};
  assert.equal(withinDefensiveLeash(e, target, post, 12.5, 25), true);
  assert.equal(withinDefensiveLeash(e, target, post, 12.5, 10), false, 'out of weapon range, so no free shot');
});

test('a villager rallied onto a resource gathers it', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const villager = sim.addUnit('villager', 0, tc.x + 6, tc.z);
  const tree = sim.addResource('wood', tc.x + 9, tc.z, 2000);
  tc.rally = {target: tree.id, x: tree.x, z: tree.z};
  applyRallyOrder(sim, villager, tc);
  assert.equal(villager.order?.type, 'gather');
  assert.equal(villager.order?.target, tree.id);
});

test('a villager rallied onto unfinished own building helps build it', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const villager = sim.addUnit('villager', 0, tc.x + 6, tc.z);
  const site = sim.addBuilding('house', 0, tc.x + 10, tc.z, false);
  site.progress = 0.4;
  tc.rally = {target: site.id, x: site.x, z: site.z};
  applyRallyOrder(sim, villager, tc);
  assert.equal(villager.order?.type, 'build');
  assert.equal(villager.order?.target, site.id);
});

test('a villager rallied onto open ground walks there', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const villager = sim.addUnit('villager', 0, tc.x + 6, tc.z);
  tc.rally = {target: null, x: tc.x + 20, z: tc.z + 5};
  applyRallyOrder(sim, villager, tc);
  assert.equal(villager.order?.type, 'move');
  assert.equal(villager.order?.x, tc.x + 20);
});

test('applyRallyOrder leaves a unit alone when the building has no rally', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const villager = sim.addUnit('villager', 0, tc.x + 6, tc.z);
  const before = villager.order;
  tc.rally = null;
  applyRallyOrder(sim, villager, tc);
  assert.equal(villager.order, before);
});

// --- target selection -----------------------------------------------------

test('a unit with nothing hostile nearby has no combat target', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  assert.equal(pickCombatTarget(sim, spear, null, null, undefined), null);
});

test('an enemy in range becomes the target', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  const foe = sim.addUnit('spearman', 1, 5, 0);
  const picked = pickCombatTarget(sim, spear, null, null, undefined);
  assert.equal(picked?.id, foe.id);
});

test('an ally is never chosen, even when it is the closest body', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  const friend = sim.addUnit('spearman', 0, 2, 0);
  const foe = sim.addUnit('spearman', 1, 9, 0);
  const picked = pickCombatTarget(sim, spear, null, null, undefined);
  assert.notEqual(picked?.id, friend.id, 'friendly fire must be impossible');
  assert.equal(picked?.id, foe.id);
});

test('a dead enemy is not a target', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  const corpse = sim.addUnit('spearman', 1, 4, 0);
  corpse.hp = 0;
  assert.equal(pickCombatTarget(sim, spear, null, null, undefined), null);
});

test('a unit never targets itself', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  const picked = pickCombatTarget(sim, spear, null, null, undefined);
  assert.notEqual(picked?.id, spear.id);
});

test('hold stance sees only as far as it can shoot', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  spear.stance = 'hold';
  // 9 units away: inside the aggressive detection radius of 13, outside a melee
  // weapon range, so a holding unit must ignore it.
  sim.addUnit('spearman', 1, 9, 0);
  assert.equal(pickCombatTarget(sim, spear, null, null, undefined), null);
});

test('the same enemy is engaged once the unit is allowed to look', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  spear.stance = 'aggressive';
  const foe = sim.addUnit('spearman', 1, 9, 0);
  assert.equal(pickCombatTarget(sim, spear, null, null, undefined)?.id, foe.id);
});

test('a guard post keeps a unit from chasing far away', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  const foe = sim.addUnit('spearman', 1, 12, 0);
  const guard = {x: 0, z: 0};
  // The guard radius is 18, so a foe at 12 is still inside it.
  assert.equal(pickCombatTarget(sim, spear, null, guard, undefined)?.id, foe.id);
  // Move the guard far away and the same foe falls outside it.
  assert.equal(pickCombatTarget(sim, spear, null, {x: 200, z: 200}, undefined), null);
});

// --- help alerts ----------------------------------------------------------
// A raid on a worker or a building is supposed to pull nearby idle soldiers in.
// These cover the guards that stop that from turning into a stampede.

test('a raided worker calls nearby idle soldiers to help', () => {
  const sim = sandbox();
  const worker = sim.addUnit('villager', 0, 0, 0);
  const raider = sim.addUnit('spearman', 1, 3, 0);
  const defender = sim.addUnit('spearman', 0, 6, 0);

  alertNearbyDefenders(sim, worker, raider);

  assert.equal(defender.helpTargetId, raider.id, 'the soldier should be sent at the raider');
  assert.ok(defender.helpUntil > sim.time, 'the call has a deadline');
});

test('a raided building calls nearby idle soldiers to help', () => {
  const sim = sandbox();
  const house = sim.addBuilding('house', 0, 0, 0, true);
  const raider = sim.addUnit('spearman', 1, 3, 0);
  const defender = sim.addUnit('spearman', 0, 6, 0);

  alertNearbyDefenders(sim, house, raider);

  assert.equal(defender.helpTargetId, raider.id);
});

test('a soldier being attacked does not drag the whole army over', () => {
  const sim = sandbox();
  const soldier = sim.addUnit('spearman', 0, 0, 0);
  const raider = sim.addUnit('spearman', 1, 3, 0);
  const bystander = sim.addUnit('spearman', 0, 6, 0);

  alertNearbyDefenders(sim, soldier, raider);

  assert.equal(bystander.helpTargetId, undefined, 'only workers and buildings raise the alarm');
});

test('a unit under explicit orders is never hijacked', () => {
  const sim = sandbox();
  const worker = sim.addUnit('villager', 0, 0, 0);
  const raider = sim.addUnit('spearman', 1, 3, 0);
  const defender = sim.addUnit('spearman', 0, 6, 0);
  defender.order = {type: 'move', x: 60, z: 60};

  alertNearbyDefenders(sim, worker, raider);

  assert.equal(defender.helpTargetId, undefined, 'player orders outrank a call for help');
});

test('a unit holding ground is never hijacked', () => {
  const sim = sandbox();
  const worker = sim.addUnit('villager', 0, 0, 0);
  const raider = sim.addUnit('spearman', 1, 3, 0);
  const defender = sim.addUnit('spearman', 0, 6, 0);
  defender.stance = 'hold';

  alertNearbyDefenders(sim, worker, raider);

  assert.equal(defender.helpTargetId, undefined, 'hold means hold');
});

test('workers and healers do not answer a call to arms', () => {
  const sim = sandbox();
  const worker = sim.addUnit('villager', 0, 0, 0);
  const raider = sim.addUnit('spearman', 1, 3, 0);
  const otherWorker = sim.addUnit('villager', 0, 5, 0);
  const healer = sim.addUnit('monk', 0, 7, 0);

  alertNearbyDefenders(sim, worker, raider);

  assert.equal(otherWorker.helpTargetId, undefined, 'a second villager should keep working');
  assert.equal(healer.helpTargetId, undefined, 'a monk should keep healing');
});

test('a call for help is throttled so one raid cannot spam it', () => {
  const sim = sandbox();
  const worker = sim.addUnit('villager', 0, 0, 0);
  const raider = sim.addUnit('spearman', 1, 3, 0);
  const defender = sim.addUnit('spearman', 0, 6, 0);

  alertNearbyDefenders(sim, worker, raider);
  assert.equal(defender.helpTargetId, raider.id);

  defender.helpTargetId = undefined;
  sim.time = 0.5; // inside the 1.25 s throttle window
  alertNearbyDefenders(sim, worker, raider);
  assert.equal(defender.helpTargetId, undefined, 'the alarm must not fire again immediately');

  sim.time = 5;
  alertNearbyDefenders(sim, worker, raider);
  assert.equal(defender.helpTargetId, raider.id, 'once the window passes it may fire again');
});

test('a friendly unit never raises an alarm', () => {
  const sim = sandbox();
  const worker = sim.addUnit('villager', 0, 0, 0);
  const friend = sim.addUnit('spearman', 0, 3, 0);
  const defender = sim.addUnit('spearman', 0, 6, 0);

  alertNearbyDefenders(sim, worker, friend);

  assert.equal(defender.helpTargetId, undefined, 'only a hostile attacker is a threat');
});

test('a defender on the far side of the radius is not called', () => {
  const sim = sandbox();
  const worker = sim.addUnit('villager', 0, 0, 0);
  const raider = sim.addUnit('spearman', 1, 3, 0);
  const distant = sim.addUnit('spearman', 0, 90, 0);

  alertNearbyDefenders(sim, worker, raider);

  assert.equal(distant.helpTargetId, undefined, 'the alarm has a finite reach');
});

test('a dead or missing attacker is ignored', () => {
  const sim = sandbox();
  const worker = sim.addUnit('villager', 0, 0, 0);
  const defender = sim.addUnit('spearman', 0, 6, 0);

  alertNearbyDefenders(sim, worker, null);
  assert.equal(defender.helpTargetId, undefined);

  const corpse = sim.addUnit('spearman', 1, 3, 0);
  corpse.hp = 0;
  alertNearbyDefenders(sim, worker, corpse);
  assert.equal(defender.helpTargetId, undefined);
});

// --- tower and bombard target selection -----------------------------------

test('a tower with nothing in range holds fire', () => {
  const sim = sandbox();
  const tower = sim.addBuilding('tower', 0, 0, 0, true);
  assert.equal(pickBuildingTarget(sim, tower, 20, undefined), null);
  assert.equal(tower.lastCombatTargetId, null, 'the sticky target is cleared when nothing is found');
});

test('a tower prefers a unit over a building even when the building is closer', () => {
  const sim = sandbox();
  const tower = sim.addBuilding('tower', 0, 0, 0, true);
  const house = sim.addBuilding('house', 1, 6, 0, true);
  const raider = sim.addUnit('spearman', 1, 10, 0);
  assert.equal(pickBuildingTarget(sim, tower, 30, undefined)?.id, raider.id,
    'shooting the troops beats shooting the walls');
  assert.notEqual(pickBuildingTarget(sim, tower, 30, undefined)?.id, house.id);
});

test('a tower falls back to a wall when that is all there is', () => {
  const sim = sandbox();
  const tower = sim.addBuilding('tower', 0, 0, 0, true);
  const wall = sim.addBuilding('wall', 1, 8, 0, true);
  assert.equal(pickBuildingTarget(sim, tower, 30, undefined)?.id, wall.id);
});

test('a bombard prefers siege engines over ordinary troops', () => {
  const sim = sandbox();
  const bombard = sim.addBuilding('bombard', 0, 0, 0, true);
  const spear = sim.addUnit('spearman', 1, 6, 0);
  const ram = sim.addUnit('ram', 1, 12, 0);
  const chosen = pickBuildingTarget(sim, bombard, 40, undefined);
  assert.equal(chosen?.id, ram.id, 'counter-battery fire should answer the siege engine first');
  assert.notEqual(chosen?.id, spear.id);
});

test('a tower never fires on its own side', () => {
  const sim = sandbox();
  const tower = sim.addBuilding('tower', 0, 0, 0, true);
  const friend = sim.addUnit('spearman', 0, 5, 0);
  const foe = sim.addUnit('spearman', 1, 9, 0);
  const chosen = pickBuildingTarget(sim, tower, 30, undefined);
  assert.notEqual(chosen?.id, friend.id, 'friendly fire must be impossible');
  assert.equal(chosen?.id, foe.id);
});

test('the last target is remembered so fire does not flicker between two enemies', () => {
  const sim = sandbox();
  const tower = sim.addBuilding('tower', 0, 0, 0, true);
  const a = sim.addUnit('spearman', 1, 8, 0);
  const b = sim.addUnit('spearman', 1, 8, 2);
  const first = pickBuildingTarget(sim, tower, 30, undefined);
  const second = pickBuildingTarget(sim, tower, 30, undefined);
  assert.ok([a.id, b.id].includes(first.id), 'an enemy unit in range is selected');
  assert.equal(first.id, second.id, 'the sticky bonus should keep the same target');
  assert.equal(tower.lastCombatTargetId, first.id);
});

// --- retaliation and answering a call for help ----------------------------

test('a unit shot from beyond its own eyes turns and answers the archer', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  spear.stance = 'aggressive';
  const sniper = sim.addUnit('archer', 1, 22, 0);
  // 22 units is past the 13-unit detection radius but inside the 34-unit
  // retaliation reach, so only the memory of being hit can find it.
  spear.lastAttackerId = sniper.id;
  spear.lastAttackedAt = sim.time;
  assert.equal(pickCombatTarget(sim, spear, null, null, undefined)?.id, sniper.id);
});

test('the memory of an attacker expires', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  spear.stance = 'aggressive';
  const sniper = sim.addUnit('archer', 1, 22, 0);
  spear.lastAttackerId = sniper.id;
  spear.lastAttackedAt = sim.time - 10; // past the 4.5 s memory
  assert.equal(pickCombatTarget(sim, spear, null, null, undefined), null);
  assert.equal(spear.lastAttackerId, undefined, 'a stale attacker id is cleared');
});

test('a dead attacker is forgotten', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  spear.stance = 'aggressive';
  const sniper = sim.addUnit('archer', 1, 22, 0);
  sniper.hp = 0;
  spear.lastAttackerId = sniper.id;
  spear.lastAttackedAt = sim.time;
  assert.equal(pickCombatTarget(sim, spear, null, null, undefined), null);
  assert.equal(spear.lastAttackerId, undefined);
});

test('a unit answers a call for help beyond its own detection range', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  spear.stance = 'aggressive';
  const raider = sim.addUnit('spearman', 1, 30, 0);
  spear.helpTargetId = raider.id;
  spear.helpUntil = sim.time + 5;
  assert.equal(pickCombatTarget(sim, spear, null, null, undefined)?.id, raider.id);
});

test('an expired call for help is dropped', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  spear.stance = 'aggressive';
  const raider = sim.addUnit('spearman', 1, 30, 0);
  spear.helpTargetId = raider.id;
  spear.helpUntil = sim.time - 1;
  assert.equal(pickCombatTarget(sim, spear, null, null, undefined), null);
  assert.equal(spear.helpTargetId, undefined, 'the stale help target is cleared');
});

test('a wall is only worth attacking when nothing else is left', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  spear.stance = 'aggressive';
  const wall = sim.addBuilding('wall', 1, 8, 0, true);
  // Nothing but a wall in reach, so the wall is the target.
  assert.equal(pickCombatTarget(sim, spear, null, null, undefined)?.id, wall.id);
});

test('a soldier ignores the wall while a defender is still standing', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  spear.stance = 'aggressive';
  sim.addBuilding('wall', 1, 6, 0, true);
  const defender = sim.addUnit('spearman', 1, 9, 0);
  assert.equal(pickCombatTarget(sim, spear, null, null, undefined)?.id, defender.id,
    'living defenders come before masonry');
});

// --- naval and siege guards in the help path ------------------------------

test('a battering ram will not chase raiders away from a building', () => {
  const sim = sandbox();
  const house = sim.addBuilding('house', 0, 0, 0, true);
  const raider = sim.addUnit('spearman', 1, 4, 0);
  const ram = sim.addUnit('ram', 0, 6, 0);

  alertNearbyDefenders(sim, house, raider);

  assert.equal(ram.helpTargetId, undefined, 'a ram is for masonry, not for chasing troops');
});

test('a land soldier does not chase a ship it cannot reach', () => {
  const sim = new Simulation({mode: 'tides', difficulty: 'story'});
  const galley = sim.owned(1, 'unit', 'galley')[0];
  assert.ok(galley, 'the naval scenario should provide an enemy galley');
  const worker = sim.addUnit('villager', 0, galley.x + 3, galley.z);
  const soldier = sim.addUnit('spearman', 0, galley.x + 6, galley.z);

  alertNearbyDefenders(sim, worker, galley);

  assert.equal(soldier.helpTargetId, undefined, 'a spearman cannot swim out to a galley');
});

test('a land soldier still answers a land raider on the same coast', () => {
  const sim = new Simulation({mode: 'tides', difficulty: 'story'});
  const galley = sim.owned(1, 'unit', 'galley')[0];
  const worker = sim.addUnit('villager', 0, galley.x + 3, galley.z);
  const soldier = sim.addUnit('spearman', 0, galley.x + 6, galley.z);
  const raider = sim.addUnit('spearman', 1, galley.x + 4, galley.z);

  alertNearbyDefenders(sim, worker, raider);

  assert.equal(soldier.helpTargetId, raider.id, 'the naval guard must not block ordinary defence');
});

test('a defensive unit far from its post does not answer a call across the map', () => {
  const sim = sandbox();
  const worker = sim.addUnit('villager', 0, 0, 0);
  const raider = sim.addUnit('spearman', 1, 3, 0);
  const defender = sim.addUnit('spearman', 0, 6, 0);
  defender.stance = 'defensive';
  // Pinned to a post far from the raid: the leash must keep it home.
  defender.guardX = 40;
  defender.guardZ = 40;

  alertNearbyDefenders(sim, worker, raider);

  assert.equal(defender.helpTargetId, undefined, 'a defensive unit guards its post, not the map');
});

test('a defensive unit on its post does answer a raid beside it', () => {
  const sim = sandbox();
  const worker = sim.addUnit('villager', 0, 0, 0);
  const raider = sim.addUnit('spearman', 1, 3, 0);
  const defender = sim.addUnit('spearman', 0, 6, 0);
  defender.stance = 'defensive';
  defender.guardX = 6;
  defender.guardZ = 0;

  alertNearbyDefenders(sim, worker, raider);

  assert.equal(defender.helpTargetId, raider.id, 'the same raid is answered from the post');
});

// --- the counter matrix ---------------------------------------------------
// combatScoreAdjustment lowers the score of a target the unit is good against,
// so a negative value means "prefer this".

test('a spearman prefers cavalry to another spearman', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  const knight = sim.addUnit('knight', 1, 5, 0);
  const rival = sim.addUnit('spearman', 1, 6, 0);
  const d = UNITS.spearman;
  const vsCavalry = combatScoreAdjustment(sim, spear, d, knight, 0, 5);
  const vsSpear = combatScoreAdjustment(sim, spear, d, rival, 0, 6);
  assert.ok(vsCavalry < vsSpear, 'the anti-cavalry bonus should make the knight more attractive');
  assert.ok(vsCavalry <= -5, 'the bonus is actually applied, not a rounding artefact');
});

test('an archer prefers spears to other archers', () => {
  const sim = sandbox();
  const archer = sim.addUnit('archer', 0, 0, 0);
  const spear = sim.addUnit('spearman', 1, 5, 0);
  const rival = sim.addUnit('archer', 1, 6, 0);
  const d = UNITS.archer;
  const vsSpear = combatScoreAdjustment(sim, archer, d, spear, 0, 5);
  const vsArcher = combatScoreAdjustment(sim, archer, d, rival, 0, 6);
  assert.ok(vsSpear < vsArcher, 'archers should answer infantry before trading with archers');
});

test('a ram is drawn to buildings and repelled by troops', () => {
  const sim = sandbox();
  const ram = sim.addUnit('ram', 0, 0, 0);
  const house = sim.addBuilding('house', 1, 5, 0, true);
  const spear = sim.addUnit('spearman', 1, 5, 0);
  const d = UNITS.ram;
  const vsHouse = combatScoreAdjustment(sim, ram, d, house, 0, 5);
  const vsSpear = combatScoreAdjustment(sim, ram, d, spear, 0, 5);
  assert.ok(vsHouse < 0, 'a ram wants the building');
  assert.ok(vsSpear > 0, 'a ram should actively avoid infantry');
});

test('a trebuchet prefers masonry to infantry', () => {
  const sim = sandbox();
  const treb = sim.addUnit('trebuchet', 0, 0, 0);
  const house = sim.addBuilding('house', 1, 5, 0, true);
  const spear = sim.addUnit('spearman', 1, 5, 0);
  const d = UNITS.trebuchet;
  const vsHouse = combatScoreAdjustment(sim, treb, d, house, 0, 5);
  const vsSpear = combatScoreAdjustment(sim, treb, d, spear, 0, 5);
  assert.ok(vsHouse < vsSpear, 'siege engines are for walls');
});

test('the current target keeps a bonus so fire does not flicker', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  const foe = sim.addUnit('spearman', 1, 5, 0);
  const d = UNITS.spearman;
  const fresh = combatScoreAdjustment(sim, spear, d, foe, 0, 5);
  spear.lastCombatTargetId = foe.id;
  const sticky = combatScoreAdjustment(sim, spear, d, foe, 0, 5);
  assert.ok(sticky < fresh, 'an existing target is cheaper to keep than to switch away from');
});

test('the unit that just shot you is slightly more attractive', () => {
  const sim = sandbox();
  const spear = sim.addUnit('spearman', 0, 0, 0);
  const sniper = sim.addUnit('archer', 1, 5, 0);
  const d = UNITS.spearman;
  const cold = combatScoreAdjustment(sim, spear, d, sniper, 0, 5);
  spear.lastAttackerId = sniper.id;
  spear.lastAttackedAt = sim.time;
  const hot = combatScoreAdjustment(sim, spear, d, sniper, 0, 5);
  assert.ok(hot < cold, 'retaliation should be preferred over picking a new fight');
});
