import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const script = 'admin/whiteboard-canvas.js';
const styles = '<link rel="stylesheet" href="/admin/whiteboard-canvas.css">';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 640 } });
  page.setDefaultTimeout(8000);
  page.on('pageerror', (error) => {
    throw error;
  });
  await page.route('**/*', async (route) => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (!path)
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html>${styles}<main style="height:600px"></main>`,
      });
    if (!path.startsWith('admin/')) return route.abort();
    return route.fulfill({ path: 'dist/' + path });
  });
  await page.goto('https://site.test');
  await page.evaluate(async (script) => {
    window.mount = (await import('/' + script)).mountCanvas;
    window.board = await window.mount(document.querySelector('main'), '', (value) => (window.saved = value));
  }, script);
  await page.locator('.excalidraw canvas').first().waitFor();
  await page.keyboard.press('r');
  await page.mouse.move(350, 220);
  await page.mouse.down();
  await page.mouse.move(590, 400, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => window.saved && JSON.parse(window.saved).elements.length === 1);
  await page.evaluate(() => {
    window.result = window.board.exportPNG();
  });
  const dialog = page.getByRole('dialog', { name: 'Export PNG' });
  await dialog.getByRole('button', { name: 'Use PNG' }).click();
  const { png, scene } = await page.evaluate(() => window.result);
  assert.ok(png.startsWith('iVBORw0KGgo'));
  assert.equal(JSON.parse(scene).elements.length, 1);
  assert.equal(Buffer.from(png, 'base64').includes('tEXt'), false);
  const cdp = await page.context().newCDPSession(page);
  await page.keyboard.press('p');
  for (const [type, x, y] of [
    ['mousePressed', 380, 250],
    ['mouseMoved', 410, 275],
    ['mouseMoved', 445, 250],
    ['mouseReleased', 445, 250],
  ]) {
    await cdp.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      pointerType: 'pen',
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      force: 0.5,
    });
  }
  await page.waitForFunction(() => JSON.parse(window.saved).elements.some((el) => el.type === 'freedraw'));
  const screenshot = await page.screenshot();
  await page.evaluate(
    (bytes) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(bytes)], 'screen.png', { type: 'image/png' }));
      document
        .querySelector('canvas')
        .dispatchEvent(
          new DragEvent('drop', { dataTransfer: transfer, bubbles: true, clientX: 450, clientY: 300 }),
        );
    },
    [...screenshot],
  );
  await page.waitForFunction(() => Object.keys(JSON.parse(window.saved).files).length > 0);
  await page.keyboard.press('f');
  await page.mouse.move(315, 190);
  await page.mouse.down();
  await page.mouse.move(630, 415, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => JSON.parse(window.saved).elements.some((el) => el.type === 'frame'));
  await page.evaluate(() => {
    window.result = window.board.exportPNG();
  });
  await dialog.locator('[name=area]').selectOption({ label: 'Frame 1' });
  await dialog.getByRole('button', { name: 'Use PNG' }).click();
  const frame = await page.evaluate(() => window.result);
  assert.ok(frame.png && JSON.parse(frame.scene).elements.some((el) => el.type === 'image'));
  await page.setViewportSize({ width: 360, height: 620 });
  await page.evaluate(async (scene) => {
    window.board.destroy();
    window.board = await window.mount(document.querySelector('main'), scene, () => {});
    window.result = window.board.exportPNG();
  }, scene);
  await dialog.getByRole('button', { name: 'Use PNG' }).waitFor();
  assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth));
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await page.evaluate(() => window.result), null);
} finally {
  await browser.close();
}
