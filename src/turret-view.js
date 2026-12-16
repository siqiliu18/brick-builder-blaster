import * as THREE from 'three';
import { COLS, ROWS } from './level.js';
import { isBlocked } from './sim.js';
import { playReload } from './audio.js';
import {
  TURRET_CAP_MESSAGE,
  acceptPointerPress,
  canUpgrade,
  placeTurret,
  playerNearTurret,
  spawnTurretGun,
  stepTurret,
  upgradeTurret,
} from './turret.js';

function metal(color) {
  return new THREE.MeshLambertMaterial({ color });
}

function makeStationTurret(disposables) {
  const group = new THREE.Group();
  const baseGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.16, 8);
  const postGeo = new THREE.BoxGeometry(0.24, 0.26, 0.24);
  const barrelGeo = new THREE.BoxGeometry(0.42, 0.08, 0.08);
  const tipGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const baseMat = metal(0x2c3440);
  const postMat = metal(0xc5ced6);
  const barrelMat = metal(0xe10600);
  const tipMat = metal(0xffe14a);
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.08;
  const post = new THREE.Mesh(postGeo, postMat);
  post.position.y = 0.28;
  const aim = new THREE.Group();
  aim.position.y = 0.46;
  const barrels = [];
  for (let i = 0; i < 5; i++) {
    const gun = new THREE.Mesh(barrelGeo, barrelMat);
    gun.position.set(0.22, 0, 0);
    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.position.set(0.46, 0, 0);
    gun.add(tip);
    gun.visible = i === 0;
    aim.add(gun);
    barrels.push(gun);
  }
  group.add(base, post, aim);
  disposables.push(baseGeo, postGeo, barrelGeo, tipGeo, baseMat, postMat, barrelMat, tipMat);
  return { group, aim, barrels };
}

function showBarrels(view, count) {
  const n = Math.max(1, Math.min(5, count));
  for (let i = 0; i < view.barrels.length; i++) {
    const gun = view.barrels[i];
    gun.visible = i < n;
    if (i < n) gun.position.z = (i - (n - 1) / 2) * 0.13;
  }
}

const projectPoint = new THREE.Vector3();

function project(camera, canvas, host, tile, x, y, height, el) {
  const world = projectPoint.set(x / tile, height, y / tile);
  world.project(camera);
  if (world.z > 1) {
    el.style.visibility = 'hidden';
    return;
  }
  const canvasBox = canvas.getBoundingClientRect();
  const parentBox = host.getBoundingClientRect();
  const sx = (world.x * 0.5 + 0.5) * canvasBox.width + canvasBox.left - parentBox.left;
  const sy = (-world.y * 0.5 + 0.5) * canvasBox.height + canvasBox.top - parentBox.top;
  el.style.visibility = 'visible';
  el.style.left = `${sx}px`;
  el.style.top = `${sy}px`;
}

/**
 * Place-and-press gun turrets for a 3D level.
 * The button stays on the ground until it is pressed, then a turret stands there and never walks.
 */
export function mountTurrets({
  scene,
  camera,
  canvas,
  root,
  disposables,
  tile,
  getGrid,
  getMonsters,
  getPlayer,
  spawnBullet,
  onMessage,
}) {
  const turrets = [];
  const records = [];
  let armed = false;
  let press = null;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundHit = new THREE.Vector3();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  const host = root.parentElement || root;
  let built = 0;
  function rememberBuilt() {
    built += 1;
    root.dataset.builtTurrets = String(built);
  }

  const placeButton = document.createElement('button');
  placeButton.type = 'button';
  placeButton.className = 'level3-turret-btn';
  placeButton.setAttribute('aria-label', 'Place a turret');
  placeButton.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect x="8" y="40" width="48" height="14" rx="4" fill="#2c3440"/>
    <rect x="24" y="24" width="16" height="18" rx="2" fill="#c5ced6"/>
    <rect x="30" y="16" width="22" height="8" rx="2" fill="#e10600"/>
  </svg><span class="level3-ally-count">${10}</span>`;
  const countLabel = placeButton.querySelector('.level3-ally-count');
  host.append(placeButton);

  function paint() {
    const left = Math.max(0, 10 - turrets.length);
    countLabel.textContent = String(left);
    placeButton.classList.toggle('is-armed', armed);
    placeButton.setAttribute('aria-pressed', armed ? 'true' : 'false');
    placeButton.setAttribute('aria-label', armed ? 'Tap the floor to place a turret' : 'Place a turret');
  }

  function tell(message) {
    onMessage?.(message);
  }

  function arm() {
    if (turrets.length >= 10) {
      armed = false;
      paint();
      tell(TURRET_CAP_MESSAGE);
      return;
    }
    armed = !armed;
    paint();
  }

  function onPlaceDown(event) {
    event.preventDefault();
    event.stopPropagation();
    placeButton.setPointerCapture?.(event.pointerId);
  }
  function onPlaceUp(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!acceptPointerPress(event)) return;
    arm();
  }
  placeButton.addEventListener('pointerdown', onPlaceDown, { passive: false });
  placeButton.addEventListener('pointerup', onPlaceUp, { passive: false });

  function groundPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.ray.intersectPlane(ground, groundHit);
    if (!hit) return null;
    const x = hit.x * tile;
    const y = hit.z * tile;
    if (x < 0 || y < 0 || x >= COLS * tile || y >= ROWS * tile) return null;
    return { x, y };
  }

  function dropButton(spot) {
    const grid = getGrid?.();
    if (!spot || (grid && isBlocked(grid, spot.x, spot.y, 8))) {
      tell('Put it on the open floor.');
      return;
    }
    const placed = placeTurret(turrets, spot.x, spot.y);
    if (!placed.ok) {
      tell(placed.message);
      armed = false;
      paint();
      return;
    }
    const turret = placed.turret;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'turret-spot';
    button.textContent = 'Gun';
    button.setAttribute('aria-label', 'Build the gun turret here');
    const upgrade = document.createElement('button');
    upgrade.type = 'button';
    upgrade.className = 'turret-upgrade';
    upgrade.textContent = 'Upgrade';
    upgrade.hidden = true;
    upgrade.setAttribute('aria-label', 'Upgrade this turret');
    const record = { turret, button, upgrade, view: null };
    function pressSpot(event) {
      event.preventDefault();
      event.stopPropagation();
      if (!acceptPointerPress(event)) return;
      if (!spawnTurretGun(turret)) return;
      button.remove();
      record.button = null;
      const view = makeStationTurret(disposables);
      showBarrels(view, turret.blasters);
      view.group.position.set(turret.x / tile, 0, turret.y / tile);
      view.group.visible = true;
      scene.add(view.group);
      record.view = view;
      rememberBuilt();
    }
    function pressUpgrade(event) {
      event.preventDefault();
      event.stopPropagation();
      if (!acceptPointerPress(event)) return;
      if (!playerNearTurret(turret, getPlayer?.())) return;
      if (!upgradeTurret(turret)) return;
      if (record.view) showBarrels(record.view, turret.blasters);
      upgrade.hidden = true;
    }
    function holdPress(el, onPress) {
      el.addEventListener('pointerdown', (event) => {
        if (!acceptPointerPress(event)) return;
        event.preventDefault();
        event.stopPropagation();
        try { el.setPointerCapture?.(event.pointerId); } catch { /* the pointer may already be gone */ }
      }, { passive: false });
      el.addEventListener('pointerup', (event) => {
        if (!acceptPointerPress(event)) return;
        onPress(event);
      }, { passive: false });
    }
    holdPress(button, pressSpot);
    holdPress(upgrade, pressUpgrade);
    host.append(button, upgrade);
    records.push(record);
    armed = false;
    paint();
  }

  function onCanvasDown(event) {
    if (!armed) return;
    press = { x: event.clientX, y: event.clientY, id: event.pointerId };
    event.preventDefault();
    event.stopPropagation();
  }
  function onCanvasUp(event) {
    if (!armed || !press || event.pointerId !== press.id) return;
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    const at = press;
    press = null;
    event.preventDefault();
    event.stopPropagation();
    if (moved > 22) return;
    dropButton(groundPoint(at.x, at.y));
  }

  function onKey(event) {
    if (event.repeat) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if (event.key !== 't' && event.key !== 'T') return;
    event.preventDefault();
    arm();
  }

  canvas.addEventListener('pointerdown', onCanvasDown, true);
  canvas.addEventListener('pointerup', onCanvasUp, true);
  window.addEventListener('keydown', onKey);

  function update(dt) {
    const monsters = getMonsters?.() || [];
    const grid = getGrid?.() || null;
    const player = getPlayer?.();
    for (const record of records) {
      const { turret } = record;
      if (record.button) project(camera, canvas, host, tile, turret.x, turret.y, 0.45, record.button);
      if (!record.view) {
        record.upgrade.hidden = true;
        continue;
      }
      record.view.group.position.set(turret.x / tile, 0, turret.y / tile);
      const action = stepTurret(turret, monsters, dt, grid);
      record.view.aim.rotation.y = -action.aim;
      if (action.reload) {
        playReload();
        for (const angle of action.shots) spawnBullet(angle, turret);
      }
      const showUpgrade = playerNearTurret(turret, player) && canUpgrade(turret);
      record.upgrade.hidden = !showUpgrade;
      if (showUpgrade) project(camera, canvas, host, tile, turret.x, turret.y, 1.15, record.upgrade);
    }
  }

  function stop() {
    canvas.removeEventListener('pointerdown', onCanvasDown, true);
    canvas.removeEventListener('pointerup', onCanvasUp, true);
    window.removeEventListener('keydown', onKey);
    placeButton.remove();
    for (const record of records) {
      record.button?.remove();
      record.upgrade.remove();
      if (record.view) scene.remove(record.view.group);
    }
  }

  paint();
  return { update, stop };
}
