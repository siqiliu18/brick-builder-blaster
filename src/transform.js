/** Kills from the player's own shots before the tank stands up as a robot. */
export const TRANSFORM_KILLS = 10;

/** How long the spin, peel, and stand-up run, in seconds. */
export const TRANSFORM_SECONDS = 1.15;

export const TRANSFORM_MESSAGE = 'TRANSFORM!';

const SWAP = 0.42;

export function createFormState() {
  return { form: 'tank', at: 0, kills: 0 };
}

/**
 * Level 1 stays on foot. Only the tank levels become a robot, and only once.
 */
export function shouldTransform(level, kills, alreadyTransformed) {
  if (alreadyTransformed) return false;
  if (level !== 2 && level !== 3) return false;
  const count = Number(kills);
  if (!Number.isFinite(count)) return false;
  return count >= TRANSFORM_KILLS;
}

/**
 * Player shots and the player's own turrets count. Rainbow helper tanks set
 * fromPlayer to false and do not carry a turret, so they never count.
 */
export function countsForTransform(bullet) {
  if (!bullet) return false;
  if (bullet.turret) return true;
  return bullet.fromPlayer !== false;
}

/**
 * Count one monster the player shot. Returns true on the kill that starts the transform.
 * Rainbow helper tanks do not call this, so their shots never stand the player up.
 */
export function registerPlayerKill(state, level, now) {
  state.kills += 1;
  if (state.form !== 'tank') return false;
  if (!shouldTransform(level, state.kills, false)) return false;
  state.form = 'transforming';
  state.at = Number.isFinite(now) ? now : 0;
  return true;
}

/** One defeated monster. Ally shots return false and do not move the counter. */
export function recordDefeat(state, level, bullet, now) {
  if (!countsForTransform(bullet)) return false;
  return registerPlayerKill(state, level, now);
}

/** After the animation finishes, stay a robot for the rest of the level. */
export function settleForm(state, now) {
  if (state.form !== 'transforming') return state.form;
  const elapsed = (Number(now) - state.at) / 1000;
  if (transformPose(elapsed).done) state.form = 'robot';
  return state.form;
}

export function wrapAngle(radians) {
  const value = Number(radians);
  if (!Number.isFinite(value)) return 0;
  let angle = value % (Math.PI * 2);
  if (angle > Math.PI) angle -= Math.PI * 2;
  if (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

/**
 * Yaw of the blaster arm inside a body that already faces `move`.
 * Added to the body's yaw, the barrel points at `aim` (same signs as the tank turret).
 */
export function blasterYaw(aim, move) {
  return wrapAngle(move - aim);
}

/**
 * 0 at the start (tank spinning), then the robot unfolds.
 * `elapsedSec` is seconds since the 10th kill.
 */
export function transformPose(elapsedSec) {
  const raw = Number(elapsedSec);
  const t = Number.isFinite(raw) ? Math.max(0, raw) : 0;
  const u = Math.min(1, t / TRANSFORM_SECONDS);
  const showRobot = u >= SWAP;
  const showTank = u < 0.58;
  const hopWindow = showRobot ? (u - SWAP) / (1 - SWAP) : u / SWAP;
  const hop = Math.sin(Math.min(1, Math.max(0, hopWindow)) * Math.PI) * (showRobot ? 0.38 : 0.22);
  const spin = showRobot ? 0 : (u / SWAP) * Math.PI * 2;
  const shrink = showRobot ? Math.max(0, 1 - (u - SWAP) / (0.58 - SWAP)) : 1;
  const grow = showRobot ? 0.7 + 0.3 * Math.min(1, (u - SWAP) / (1 - SWAP)) : 1;
  return {
    u,
    done: u >= 1,
    showTank,
    showRobot,
    hop,
    spin,
    tankScale: showTank ? shrink : 1,
    robotScale: grow,
    unfold: showRobot ? Math.min(1, (u - SWAP) / (1 - SWAP)) : 0,
    peel: showRobot ? Math.min(1, (u - SWAP) / (1 - SWAP)) : 0,
  };
}

/** Big on-screen "TRANSFORM!" plus a short flash. Safe to call with no document (tests). */
export function showTransformBanner(root) {
  if (!root || typeof document === 'undefined') return;
  for (const old of root.querySelectorAll('.transform-banner, .transform-flash')) old.remove();
  const flash = document.createElement('div');
  flash.className = 'transform-flash';
  flash.setAttribute('aria-hidden', 'true');
  const banner = document.createElement('p');
  banner.className = 'transform-banner';
  banner.textContent = TRANSFORM_MESSAGE;
  banner.setAttribute('role', 'status');
  root.append(flash, banner);
  const clear = () => {
    flash.remove();
    banner.remove();
  };
  const timer = setTimeout(clear, 1600);
  banner.addEventListener('animationend', () => {
    clearTimeout(timer);
    clear();
  });
}
