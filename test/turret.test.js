import assert from 'node:assert/strict';
import test from 'node:test';
import { TILE } from '../src/level.js';
import {
  MAX_BLASTERS,
  MAX_TURRETS,
  TURRET_CAP_MESSAGE,
  TURRET_RANGE,
  acceptPointerPress,
  blasterCount,
  canUpgrade,
  createTurret,
  nextReloadWait,
  noteTurretHit,
  placeTurret,
  playerNearTurret,
  spawnTurretGun,
  stepTurret,
  upgradeTurret,
  volleyAngles,
} from '../src/turret.js';

test('an iPad touch lift counts as pressing Gun, and a right click does not', () => {
  assert.equal(acceptPointerPress({ pointerType: 'touch', button: -1 }), true);
  assert.equal(acceptPointerPress({ pointerType: 'pen', button: -1 }), true);
  assert.equal(acceptPointerPress({ pointerType: 'mouse', button: 0 }), true);
  assert.equal(acceptPointerPress({ button: -1 }), true);
  assert.equal(acceptPointerPress({}), true);
  assert.equal(acceptPointerPress({ pointerType: 'mouse', button: 2 }), false);
  assert.equal(acceptPointerPress(null), false);
});

test('a turret button stays on the spot where it was placed', () => {
  const turrets = [];
  const placed = placeTurret(turrets, 120, 240);
  assert.equal(placed.ok, true);
  assert.equal(turrets.length, 1);
  assert.equal(turrets[0].x, 120);
  assert.equal(turrets[0].y, 240);
  assert.equal(turrets[0].spawned, false);
  assert.equal(turrets[0].blasters, 1);
  assert.equal(spawnTurretGun(turrets[0]), true);
  assert.equal(turrets[0].spawned, true);
  assert.equal(turrets[0].x, 120);
  assert.equal(turrets[0].y, 240);
  assert.equal(spawnTurretGun(turrets[0]), false);
});

test('the eleventh turret is refused', () => {
  const turrets = [];
  for (let i = 0; i < MAX_TURRETS; i++) {
    const placed = placeTurret(turrets, i * TILE, TILE);
    assert.equal(placed.ok, true);
  }
  assert.equal(turrets.length, 10);
  const extra = placeTurret(turrets, 80, 80);
  assert.equal(extra.ok, false);
  assert.equal(extra.message, TURRET_CAP_MESSAGE);
  assert.equal(extra.message, 'Max 10 turrets!');
  assert.equal(turrets.length, 10);
});

test('hits add blasters and the count stops at 5', () => {
  assert.equal(blasterCount(0), 1);
  assert.equal(blasterCount(1), 2);
  assert.equal(blasterCount(2), 3);
  assert.equal(blasterCount(3), 4);
  assert.equal(blasterCount(4), 5);
  assert.equal(blasterCount(9), 5);
  assert.equal(blasterCount(-2), 1);
  assert.equal(MAX_BLASTERS, 5);

  const turret = createTurret(40, 40);
  turret.spawned = true;
  assert.equal(canUpgrade(turret), false);
  noteTurretHit(turret);
  assert.equal(turret.hits, 1);
  assert.equal(canUpgrade(turret), true);
  assert.equal(upgradeTurret(turret), true);
  assert.equal(turret.blasters, 2);
  turret.hits = 8;
  assert.equal(upgradeTurret(turret), true);
  assert.equal(turret.blasters, 5);
  assert.equal(upgradeTurret(turret), false);
  assert.equal(turret.blasters, 5);
  assert.equal(playerNearTurret(turret, { x: 40, y: 40 }), true);
  assert.equal(playerNearTurret(turret, { x: 400, y: 40 }), false);
});

test('a turret never moves, and each blaster fires one shot in a volley', () => {
  const turret = createTurret(100, 200);
  turret.spawned = true;
  turret.wait = 0;
  turret.blasters = 5;
  const monster = { x: 100 + TURRET_RANGE - 20, y: 200, alive: true };
  const parked = { x: turret.x, y: turret.y };
  const action = stepTurret(turret, [monster], 0.2, null, () => 0.25);
  assert.equal(action.fire, true);
  assert.equal(action.reload, true);
  assert.equal(action.shots.length, 5);
  assert.equal(volleyAngles(0, 1).length, 1);
  assert.equal(turret.x, parked.x);
  assert.equal(turret.y, parked.y);
  for (let i = 0; i < 12; i++) stepTurret(turret, [monster], 0.05, null, () => 0);
  assert.equal(turret.x, parked.x);
  assert.equal(turret.y, parked.y);

  const quiet = createTurret(0, 0);
  quiet.spawned = true;
  quiet.wait = 0;
  const tooFar = stepTurret(quiet, [{ x: 5000, y: 0, alive: true }], 1, null, () => 0);
  assert.equal(tooFar.fire, false);
  assert.equal(quiet.x, 0);
  assert.equal(quiet.y, 0);

  const soon = nextReloadWait(() => 0);
  const later = nextReloadWait(() => 1);
  assert.ok(soon < later);
  assert.ok(soon >= 0.55 && later <= 1.6);
});
