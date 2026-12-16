import { seesTarget } from './sim.js';

/** How many turret buttons can sit on the map at once. */
export const MAX_TURRETS = 10;

/** A turret never grows past this many barrels. */
export const MAX_BLASTERS = 5;

/** Pixels. Monsters farther than this are ignored. */
export const TURRET_RANGE = 260;

/** The player has to stand this close before Upgrade will work. */
export const UPGRADE_REACH = 72;

export const TURRET_CAP_MESSAGE = 'Max 10 turrets!';

/**
 * A mouse click is button 0. A touch lift on iPad Safari is often button -1.
 * Either one should press Gun. A right click should not.
 */
export function acceptPointerPress(event) {
  if (!event) return false;
  const type = event.pointerType;
  if (type === 'touch' || type === 'pen') return true;
  const button = event.button;
  return button == null || button === 0 || button === -1;
}

/**
 * 0 hits is the single starter barrel.
 * Each hit the turret lands adds one barrel, and 4 or more hits stop at 5.
 */
export function blasterCount(hits) {
  const landed = Math.max(0, Math.floor(Number(hits) || 0));
  return Math.min(MAX_BLASTERS, 1 + landed);
}

export function createTurret(x, y) {
  return {
    x,
    y,
    hits: 0,
    blasters: 1,
    facing: 0,
    wait: 0.35,
    spawned: false,
  };
}

/** Drop a turret button. The gun itself waits until the button is pressed. */
export function placeTurret(turrets, x, y) {
  if (!Array.isArray(turrets) || turrets.length >= MAX_TURRETS) {
    return { ok: false, message: TURRET_CAP_MESSAGE };
  }
  const turret = createTurret(x, y);
  turrets.push(turret);
  return { ok: true, turret };
}

/** The placed button turns into a gun. Pressing it again does nothing. */
export function spawnTurretGun(turret) {
  if (!turret || turret.spawned) return false;
  turret.spawned = true;
  return true;
}

export function noteTurretHit(turret) {
  if (!turret) return 0;
  turret.hits += 1;
  return turret.hits;
}

export function canUpgrade(turret) {
  if (!turret?.spawned) return false;
  return blasterCount(turret.hits) > turret.blasters;
}

/** Install every barrel the hits have earned. Does not go past 5. */
export function upgradeTurret(turret) {
  if (!canUpgrade(turret)) return false;
  turret.blasters = blasterCount(turret.hits);
  return true;
}

export function playerNearTurret(turret, player, reach = UPGRADE_REACH) {
  if (!turret || !player) return false;
  return Math.hypot(player.x - turret.x, player.y - turret.y) <= reach;
}

/** Seconds until the next volley. Stays in a short, kid-friendly band. */
export function nextReloadWait(rng = Math.random) {
  const roll = rng();
  const unit = Number.isFinite(roll) ? Math.min(1, Math.max(0, roll)) : 0.5;
  return 0.55 + unit * 1.05;
}

export function volleyAngles(aim, count) {
  const n = Math.max(1, Math.min(MAX_BLASTERS, Math.floor(Number(count) || 1)));
  const spread = 0.11;
  const angles = [];
  for (let i = 0; i < n; i++) angles.push(aim + (i - (n - 1) / 2) * spread);
  return angles;
}

function nearestInRange(turret, monsters, range, grid) {
  let best = null;
  let bestDist = range;
  for (const monster of monsters || []) {
    if (!monster?.alive) continue;
    const dist = Math.hypot(monster.x - turret.x, monster.y - turret.y);
    if (dist > bestDist) continue;
    if (grid && !seesTarget(turret, monster, grid)) continue;
    best = monster;
    bestDist = dist;
  }
  return best;
}

/**
 * Aim and maybe fire. The turret's x and y are never written, so it cannot walk.
 * A volley is one shot per blaster, then a random reload wait.
 */
export function stepTurret(turret, monsters, dt, grid = null, rng = Math.random) {
  const aim = turret?.facing || 0;
  if (!turret?.spawned) return { fire: false, reload: false, shots: [], aim };
  const parkedX = turret.x;
  const parkedY = turret.y;
  const target = nearestInRange(turret, monsters, TURRET_RANGE, grid);
  if (target) turret.facing = Math.atan2(target.y - parkedY, target.x - parkedX);
  turret.wait = Math.max(0, (turret.wait || 0) - Math.max(0, Number(dt) || 0));
  let fire = false;
  let shots = [];
  if (target && turret.wait <= 0) {
    fire = true;
    shots = volleyAngles(turret.facing, turret.blasters);
    turret.wait = nextReloadWait(rng);
  }
  turret.x = parkedX;
  turret.y = parkedY;
  return { fire, reload: fire, shots, aim: turret.facing };
}
