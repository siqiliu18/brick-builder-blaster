import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const chrome = [
  '/usr/bin/google-chrome-stable',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((path) => existsSync(path));

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function pngPixels(buf) {
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const parts = [];
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      parts.push(data);
    } else if (type === 'IEND') break;
    offset += 12 + length;
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  const rows = [];
  let i = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[i];
    i += 1;
    const row = Buffer.alloc(stride);
    const prev = y > 0 ? rows[y - 1] : null;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? row[x - channels] : 0;
      const up = prev ? prev[x] : 0;
      const upLeft = prev && x >= channels ? prev[x - channels] : 0;
      let value = raw[i];
      i += 1;
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += (left + up) >> 1;
      else if (filter === 4) value += paeth(left, up, upLeft);
      row[x] = value & 255;
    }
    rows.push(row);
  }
  let red = 0;
  let dark = 0;
  for (const row of rows) {
    for (let x = 0; x < stride; x += channels) {
      const r = row[x];
      const g = row[x + 1];
      const b = row[x + 2];
      if (r > 140 && r > g + 40 && r > b + 40) red += 1;
      if (r < 80 && g < 90 && b < 110 && r + g + b > 30) dark += 1;
    }
  }
  return { width, height, red, dark };
}

test('pressing Gun with a touch and a click builds a visible turret', { timeout: 90000 }, async (t) => {
  if (!chrome) {
    t.skip('Chrome is not installed');
    return;
  }
  let puppeteer;
  try {
    puppeteer = await import('puppeteer-core');
  } catch {
    t.skip('puppeteer-core is not installed');
    return;
  }

  const port = await freePort();
  const server = spawn('npx', ['vite', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (chunk) => { log += chunk; });
  server.stderr.on('data', (chunk) => { log += chunk; });
  const ready = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 25000);
    const poll = setInterval(() => {
      if (log.includes('Local:')) {
        clearTimeout(timer);
        clearInterval(poll);
        resolve(true);
      }
    }, 100);
  });
  assert.equal(ready, true, `vite did not start\n${log}`);

  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1180, height: 820, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await page.goto(`http://127.0.0.1:${port}/brick-builder-blaster/`, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.click('#btn-level3');
    await page.waitForSelector('#level3-root canvas');
    await delay(700);
    const box = await page.evaluate(() => {
      const rect = document.querySelector('#level3-root canvas').getBoundingClientRect();
      return { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
    });

    async function place(nx, ny) {
      await page.tap('.level3-turret-btn');
      await delay(150);
      await page.touchscreen.tap(box.x + box.w * nx, box.y + box.h * ny);
      await delay(350);
      const gun = await page.$('.turret-spot');
      assert.ok(gun, 'Gun button should sit on the floor');
      return gun.boundingBox();
    }

    async function visibleTurret(where, expected) {
      await delay(400);
      const built = await page.$eval('#level3-root', (el) => el.dataset.builtTurrets || '0');
      const guns = await page.$$eval('.turret-spot', (els) => els.length);
      assert.equal(built, String(expected), 'the turret should be added to the scene');
      assert.equal(guns, 0, 'the Gun button should leave once the turret is built');
      const shot = await page.screenshot({
        clip: {
          x: Math.max(0, where.x - 30),
          y: Math.max(0, where.y - 20),
          width: where.width + 60,
          height: where.height + 50,
        },
      });
      const pixels = pngPixels(shot);
      assert.ok(pixels.red > 8, `a red turret barrel should be visible, saw ${pixels.red} red pixels`);
      assert.ok(pixels.dark > 8, `the turret base should be visible, saw ${pixels.dark} dark pixels`);
    }

    const touchSpot = await place(0.55, 0.55);
    const hit = await page.evaluate((x, y) => {
      const el = document.elementFromPoint(x, y);
      return el?.closest?.('.turret-spot') ? 'gun' : (el?.tagName || 'none');
    }, touchSpot.x + touchSpot.width / 2, touchSpot.y + touchSpot.height / 2);
    assert.equal(hit, 'gun', 'the finger should land on the Gun button, not the floor');
    await page.evaluate((x, y) => {
      const gun = document.elementFromPoint(x, y).closest('.turret-spot');
      const press = { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true };
      gun.dispatchEvent(new PointerEvent('pointerdown', { ...press, button: 0, buttons: 1 }));
      gun.dispatchEvent(new PointerEvent('pointerup', { ...press, button: -1, buttons: 0 }));
    }, touchSpot.x + touchSpot.width / 2, touchSpot.y + touchSpot.height / 2);
    await visibleTurret(touchSpot, 1);

    const clickSpot = await place(0.68, 0.62);
    await page.mouse.click(clickSpot.x + clickSpot.width / 2, clickSpot.y + clickSpot.height / 2);
    await visibleTurret(clickSpot, 2);
  } finally {
    await browser.close();
    try { process.kill(-server.pid, 'SIGKILL'); } catch { server.kill('SIGKILL'); }
    server.stdout.destroy();
    server.stderr.destroy();
  }
});
