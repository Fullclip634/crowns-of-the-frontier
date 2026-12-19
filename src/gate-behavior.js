import {UNITS} from './data.js';
import {forEachNearbyUnit} from './spatial-buckets.js';

// Archway geometry in gate-local coordinates (angle = gate.wallAngle || 0):
//   along = sideways along the wall (arch opening [-1.25, +1.25], flanking towers at ±2.1..±2.76)
//   depth = perpendicular through the archway (masonry depth [-0.85, +0.85], portcullis bars at ~0.05)
export const GATE_ARCH_HALF_WIDTH = 1.25;
export const GATE_SCAN_RADIUS = 5.4;
export const GATE_ENEMY_LOCKDOWN_HALF_WIDTH = 4.2;
export const GATE_ENEMY_LOCKDOWN_DEPTH = 5.0;

const DOORWAY_HALF_WIDTH = 1.45;
const DOORWAY_BASE_DEPTH = 0.65;
const LOCKDOWN_DOORWAY_HALF_WIDTH = 1.30;
const LOCKDOWN_DOORWAY_BASE_DEPTH = 0.35;
const APPROACH_HALF_WIDTH = 1.50;
const APPROACH_BASE_DEPTH = 1.65;

function isEligibleLandUnit(u) {
  return Boolean(u && u.hp > 0 && u.kind === 'unit' && !u.embarked && !u.wildlife && u.owner >= 0 && !UNITS[u.type]?.naval);
}

function isApproachingGate(u, depth, c, s) {
  if (!u.moving) return false;
  // simulation.js heading convention: heading = atan2(dx, dz) => vx = sin(heading), vz = cos(heading)
  const heading = u.heading || 0;
  const vx = Math.sin(heading);
  const vz = Math.cos(heading);
  const vDepth = s * vx + c * vz;
  const inward = depth >= 0 ? -vDepth : vDepth;
  if (inward > 0.38) return true;
  const wp = u.path?.[0];
  if (wp) {
    const dx = wp.x - u.x;
    const dz = wp.z - u.z;
    const len = Math.hypot(dx, dz);
    if (len > 0.05) {
      const wpDepth = s * dx + c * dz;
      const wpInward = (depth >= 0 ? -wpDepth : wpDepth) / len;
      if (wpInward > 0.45) return true;
    }
  }
  return false;
}

/**
 * Determine whether a gatehouse's metal/timber portcullis should raise.
 *
 * Rules (AoE2:DE-style tight passage + enemy lockdown):
 * - Unfinished or destroyed gates remain closed.
 * - Idle units, distant units, units beside the flanking towers, and units
 *   moving parallel to or away from the gate never lift the portcullis.
 * - When hostile land units are within the gate's threat perimeter, the gate
 *   locks down and refuses to pre-open; it only lifts while an allied unit is
 *   physically straddling the portcullis bar plane itself, then shuts immediately.
 * - When unobstructed by enemies, the portcullis opens tightly right as an allied
 *   unit aligned with the archway walks into it (~1.2m before the masonry face)
 *   and drops shut right behind them once they exit.
 */
export function shouldGateOpen(sim, gate, landUnits = null) {
  if (!sim || !gate || gate.hp <= 0 || gate.progress < 1 || gate.locked) return false;
  const angle = gate.wallAngle || 0;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const gx = gate.x;
  const gz = gate.z;
  const scanSq = GATE_SCAN_RADIUS * GATE_SCAN_RADIUS;

  let allyCrossingBars = false;
  let allyInDoorway = false;
  let allyApproaching = false;
  let enemyAtGate = false;

  const inspect = u => {
    if (allyCrossingBars) return;
    if (!isEligibleLandUnit(u)) return;
    const dx = u.x - gx;
    const dz = u.z - gz;
    if (dx * dx + dz * dz > scanSq) return;

    const along = c * dx - s * dz;
    const depth = s * dx + c * dz;
    const absAlong = Math.abs(along);
    const absDepth = Math.abs(depth);

    if (sim.hostile(gate.owner, u.owner)) {
      if (absAlong <= GATE_ENEMY_LOCKDOWN_HALF_WIDTH && absDepth <= GATE_ENEMY_LOCKDOWN_DEPTH) {
        enemyAtGate = true;
      }
      return;
    }

    if (!sim.allied(gate.owner, u.owner)) return;

    const ur = u.r || 0.65;
    // Physically straddling the portcullis bars themselves (prevents bar clipping during a sortie).
    if (absAlong <= LOCKDOWN_DOORWAY_HALF_WIDTH && absDepth <= LOCKDOWN_DOORWAY_BASE_DEPTH + ur * 0.45) {
      allyCrossingBars = true;
      return;
    }

    // Inside the stone archway corridor when no enemy is threatening outside.
    if (!allyInDoorway && absAlong <= DOORWAY_HALF_WIDTH && absDepth <= DOORWAY_BASE_DEPTH + ur * 0.60) {
      allyInDoorway = true;
      return;
    }

    // Actively walking straight toward the archway from just outside the arch face.
    if (!allyApproaching && absAlong <= APPROACH_HALF_WIDTH) {
      const speed = UNITS[u.type]?.speed || 3;
      const cavLead = speed >= 5.5 ? 0.48 : 0;
      const maxDepth = APPROACH_BASE_DEPTH + ur * 0.65 + cavLead;
      if (absDepth <= maxDepth && isApproachingGate(u, depth, c, s)) {
        allyApproaching = true;
      }
    }
  };

  if (sim.unitBuckets?.size) {
    forEachNearbyUnit(sim, gx, gz, GATE_SCAN_RADIUS, inspect);
  } else if (landUnits) {
    for (let i = 0; i < landUnits.length; i++) inspect(landUnits[i]);
  } else {
    const units = typeof sim.candidatesFor === 'function' ? sim.candidatesFor('unit') : sim.entities;
    for (let i = 0; i < units.length; i++) inspect(units[i]);
  }

  if (allyCrossingBars) return true;
  if (enemyAtGate) return false;
  return allyInDoorway || allyApproaching;
}
