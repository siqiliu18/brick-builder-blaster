import assert from 'node:assert/strict';
import test from 'node:test';
import { level2 } from '../src/level.js';
import { createMazeWorld, stepMazeBullet } from '../src/level2-3d-sim.js';
import {
  createFormState,
  countsForTransform,
  recordDefeat,
  settleForm,
} from '../src/transform.js';

function openTile(world) {
  for (let y = 0; y < world.grid.length; y++) {
    for (let x = 0; x < world.grid[y].length; x++) {
      if (world.grid[y][x] === '.') return { x: x * 40 + 20, y: y * 40 + 20 };
    }
  }
  throw new Error('no open tile');
}

/** One player shot that is already touching a fresh runner. */
function playerDefeat(world, fromPlayer, turret) {
  const spot = openTile(world);
  const monster = { x: spot.x, y: spot.y, hp: 1, alive: true, kind: 'runner' };
  const bullet = {
    x: monster.x - 20,
    y: monster.y,
    angle: 0,
    fromPlayer,
    turret,
  };
  const result = stepMazeBullet(bullet, 0.05, world.grid, world.brickHp, [monster]);
  assert.equal(result, 'defeat');
  assert.equal(monster.alive, false);
  return bullet;
}

test('playing Level 2 to 10 kills transforms, and Level 1 never does', () => {
  const world = createMazeWorld(level2());
  const level2State = createFormState();
  const level1State = createFormState();
  const level3State = createFormState();
  let startedAt = -1;

  for (let kill = 1; kill <= 12; kill++) {
    const bullet = playerDefeat(world, true);
    const started = recordDefeat(level2State, 2, bullet, 1000 + kill);
    recordDefeat(level1State, 1, bullet, 1000 + kill);
    recordDefeat(level3State, 3, { fromPlayer: true }, 1000 + kill);
    if (kill < 10) {
      assert.equal(started, false);
      assert.equal(level2State.form, 'tank');
    }
    if (kill === 10) {
      assert.equal(started, true);
      assert.equal(level2State.form, 'transforming');
      startedAt = 1000 + kill;
    }
    if (kill > 10) assert.equal(started, false);
  }

  assert.equal(level2State.kills, 12);
  assert.equal(settleForm(level2State, startedAt + 1200), 'robot');
  assert.equal(level1State.form, 'tank');
  assert.equal(level1State.kills, 12);
  assert.equal(settleForm(level3State, 1000 + 12 + 1200), 'robot');

  const allyState = createFormState();
  for (let kill = 1; kill <= 12; kill++) {
    const bullet = playerDefeat(world, false);
    assert.equal(countsForTransform(bullet), false);
    assert.equal(recordDefeat(allyState, 2, bullet, kill), false);
  }
  assert.equal(allyState.kills, 0);
  assert.equal(allyState.form, 'tank');

  const turretState = createFormState();
  const turret = { hits: 0, x: 50, y: 50 };
  for (let kill = 1; kill <= 10; kill++) {
    const bullet = playerDefeat(world, true, turret);
    const started = recordDefeat(turretState, 2, bullet, 5000 + kill);
    if (kill < 10) assert.equal(started, false);
    if (kill === 10) assert.equal(started, true);
  }
  assert.equal(turretState.form, 'transforming');
  assert.equal(turret.x, 50);
  assert.equal(turret.y, 50);
});
