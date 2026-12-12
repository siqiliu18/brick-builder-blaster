import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TRANSFORM_KILLS,
  TRANSFORM_MESSAGE,
  TRANSFORM_SECONDS,
  blasterYaw,
  createFormState,
  registerPlayerKill,
  settleForm,
  shouldTransform,
  transformPose,
} from '../src/transform.js';

test('the tank becomes a robot at exactly 10 kills on levels 2 and 3, never on level 1', () => {
  assert.equal(TRANSFORM_KILLS, 10);
  assert.equal(TRANSFORM_MESSAGE, 'TRANSFORM!');
  assert.equal(shouldTransform(1, 9, false), false);
  assert.equal(shouldTransform(1, 10, false), false);
  assert.equal(shouldTransform(1, 30, false), false);
  assert.equal(shouldTransform(0, 10, false), false);
  assert.equal(shouldTransform(2, 9, false), false);
  assert.equal(shouldTransform(2, 10, false), true);
  assert.equal(shouldTransform(2, 11, false), true);
  assert.equal(shouldTransform(2, 10, true), false);
  assert.equal(shouldTransform(3, 9, false), false);
  assert.equal(shouldTransform(3, 10, false), true);
  assert.equal(shouldTransform(3, 10, true), false);
  assert.equal(shouldTransform(2, Number.NaN, false), false);

  const onFoot = createFormState();
  for (let n = 0; n < 15; n++) assert.equal(registerPlayerKill(onFoot, 1, n * 100), false);
  assert.equal(onFoot.form, 'tank');
  assert.equal(onFoot.kills, 15);

  for (const level of [2, 3]) {
    const state = createFormState();
    for (let n = 1; n <= 9; n++) assert.equal(registerPlayerKill(state, level, n), false);
    assert.equal(state.form, 'tank');
    assert.equal(registerPlayerKill(state, level, 5000), true);
    assert.equal(state.kills, 10);
    assert.equal(state.form, 'transforming');
    assert.equal(state.at, 5000);
    assert.equal(registerPlayerKill(state, level, 6000), false);
    assert.equal(state.kills, 11);
    assert.equal(state.form, 'transforming');
    assert.equal(settleForm(state, 5000 + TRANSFORM_SECONDS * 1000 - 20), 'transforming');
    assert.equal(settleForm(state, 5000 + TRANSFORM_SECONDS * 1000), 'robot');
    assert.equal(registerPlayerKill(state, level, 9000), false);
    assert.equal(state.form, 'robot');
  }
});

test('the transform spins the tank, then shows the robot standing up', () => {
  const start = transformPose(0);
  assert.equal(start.showTank, true);
  assert.equal(start.showRobot, false);
  assert.equal(start.done, false);
  assert.equal(start.hop, 0);
  assert.equal(start.spin, 0);
  assert.equal(start.unfold, 0);
  assert.equal(start.peel, 0);

  const spinning = transformPose(TRANSFORM_SECONDS * 0.2);
  assert.equal(spinning.showTank, true);
  assert.equal(spinning.showRobot, false);
  assert.equal(spinning.peel, 0);
  assert.ok(spinning.hop > 0);
  assert.ok(spinning.spin > 0);

  const peeling = transformPose(TRANSFORM_SECONDS * 0.7);
  assert.equal(peeling.showRobot, true);
  assert.ok(peeling.peel > 0.2 && peeling.peel < 0.9);

  const end = transformPose(TRANSFORM_SECONDS);
  assert.equal(end.done, true);
  assert.equal(end.showRobot, true);
  assert.equal(end.showTank, false);
  assert.equal(end.unfold, 1);
  assert.equal(end.peel, 1);
  assert.ok(end.hop < 0.001);

  const later = transformPose(5);
  assert.equal(later.done, true);
  assert.equal(later.showRobot, true);
  assert.equal(later.showTank, false);
});

test('the blaster arm aims with the same yaw as the tank turret', () => {
  assert.equal(blasterYaw(0, 0), 0);
  assert.ok(Math.abs(blasterYaw(Math.PI / 2, 0) - -Math.PI / 2) < 1e-9);
  for (const aim of [0, 0.4, -1.2, 3, -3]) {
    for (const move of [0, 1, -2, 2.5]) {
      const world = -move + blasterYaw(aim, move);
      const gap = Math.atan2(Math.sin(world - -aim), Math.cos(world - -aim));
      assert.ok(Math.abs(gap) < 1e-9, `aim ${aim} move ${move}`);
    }
  }
});
