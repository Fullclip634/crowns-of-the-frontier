import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyCampaignReplay, tickCampaignAttacks, deployCampaignTroops} from '../src/campaign-attacks.js';
import {Simulation} from '../src/simulation.js';

const sandbox = () => new Simulation({mode: 'sandbox', difficulty: 'story'});

test('a legacy replay is a replay without campaign simulation', () => {
  assert.equal(legacyCampaignReplay({options: {replay: true}}), true);
  assert.equal(legacyCampaignReplay({options: {replay: true, campaignSimulation: true}}), false);
  assert.ok(!legacyCampaignReplay({options: {replay: false}}));
  assert.ok(!legacyCampaignReplay({options: {}}), 'missing flags are not a replay');
});

test('a campaign wave unit is ordered onto the player town centre', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const raider = sim.addUnit('spearman', 1, tc.x + 18, tc.z);
  raider.campaignAttack = true;

  tickCampaignAttacks(sim);

  assert.equal(raider.order?.type, 'attack', 'the wave must be given an attack order');
  assert.equal(raider.order?.target, tc.id, 'the town centre is the objective');
});

test('a unit that is already attacking is left alone', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const raider = sim.addUnit('spearman', 1, tc.x + 18, tc.z);
  raider.campaignAttack = true;
  raider.order = {type: 'attack', target: tc.id};
  raider.pathStatus = 'ready';

  tickCampaignAttacks(sim);

  assert.deepEqual(raider.order, {type: 'attack', target: tc.id}, 'an in-progress attack must not be reset');
});

test('the retry throttle stops the order being reissued every tick', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const raider = sim.addUnit('spearman', 1, tc.x + 18, tc.z);
  raider.campaignAttack = true;

  tickCampaignAttacks(sim);
  assert.equal(raider.order?.type, 'attack');
  const retryAt = raider.campaignAttackRetry;
  assert.ok(retryAt > sim.time, 'a retry time is set');

  // Drop the order and call again inside the throttle window.
  raider.order = undefined;
  tickCampaignAttacks(sim);
  assert.ok(!raider.order, 'the wave must not be re-ordered immediately');

  // Past the window it is allowed to act again.
  sim.time = retryAt + 0.1;
  tickCampaignAttacks(sim);
  assert.equal(raider.order?.type, 'attack', 'once the throttle expires the wave resumes');
});

test('a unit with no campaign flag and no survival wave is ignored', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const idle = sim.addUnit('spearman', 1, tc.x + 18, tc.z);

  tickCampaignAttacks(sim);

  assert.ok(!idle.order, 'ordinary units keep their orders');
});

test('naval wave units are not driven overland', () => {
  const sim = new Simulation({mode: 'tides', difficulty: 'story'});
  const galley = sim.owned(1, 'unit', 'galley')[0];
  assert.ok(galley, 'the naval scenario should have an enemy galley');
  galley.campaignAttack = true;
  galley.order = undefined;

  tickCampaignAttacks(sim);

  assert.ok(!galley.order, 'a ship must not be sent to attack a land building');
});

test('a dead wave unit is not ordered', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const raider = sim.addUnit('spearman', 1, tc.x + 18, tc.z);
  raider.campaignAttack = true;
  raider.hp = 0;

  tickCampaignAttacks(sim);

  assert.ok(!raider.order, 'the dead do not advance');
});

test('an embarked wave unit is not ordered onto land', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const raider = sim.addUnit('spearman', 1, tc.x + 18, tc.z);
  raider.campaignAttack = true;
  raider.embarked = true;

  tickCampaignAttacks(sim);

  assert.ok(!raider.order, 'a unit aboard a transport is already moving');
});

test('a villager in a wave is ordered in, because villagers can fight', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const worker = sim.addUnit('villager', 1, tc.x + 18, tc.z);
  worker.campaignAttack = true;

  tickCampaignAttacks(sim);

  assert.equal(worker.order?.type, 'attack', 'villagers carry a damage value, so they are attackers');
});

test('deployCampaignTroops places the requested units for the owner', () => {
  const sim = sandbox();
  const tc = sim.owned(0, 'building', 'towncenter')[0];
  const before = sim.owned(1, 'unit').length;
  deployCampaignTroops(sim, 1, ['spearman', 'archer'], {x: tc.x + 30, z: tc.z + 6});
  const after = sim.owned(1, 'unit').length;
  assert.equal(after - before, 2, 'both requested units should be deployed');
});
