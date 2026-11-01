// Renders the genre preset thumbnails (src/assets/presets/<id>.webp): each preset applied to the
// demo song in the dev server's mock bridge, one frame just after the drop, scaled down 4×.
//
//   npx vite --port 5173            (in another terminal)
//   node scripts/preset-thumbs.cjs [id …]    (no ids: all of them)
//
// Set FIELDS=real to use plug-in analysed fields from public/mock/ (as the shipped thumbnails do).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '../src/assets/presets');
const URL = `http://localhost:5173/?mock=captured${process.env.FIELDS === 'real' ? '&fields=real' : ''}&fresh&stopped&nodownload&asplugin&t=0`;
const AT = Number(process.env.AT || 24.1); // seconds: just after the demo song's drop
const FPS = 12;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(URL);
  await page.waitForFunction(() => window.__store && window.__store.getState().link.connected, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
  const ids = process.argv.slice(2).length
    ? process.argv.slice(2)
    : await page.evaluate(async () => (await import('/src/lib/presets/genres.ts')).GENRE_PRESETS.map((p) => p.id));

  for (const id of ids) {
    await page.evaluate((id) => {
      const s = window.__store.getState();
      s.setUi({ uiVisible: false });
      s.applyGenrePreset(id);
      s.setSettings({ labels: false });
    }, id);
    await page.waitForTimeout(1200);
    const camera = await page.evaluate(() => window.__store.getState().settings.cameraMove);
    await page.evaluate(({ camera }) => {
      window.__engine.pause();
      window.__tidal.setFrameloop('never');
      window.__store.getState().setRendering({ size: '720p', aspect: '16:9', frame: 0, total: 1, startedAt: performance.now(), phase: 'frames', camera });
    }, { camera });
    await page.waitForFunction(() => window.__tidal.gl.domElement.width === 1280, null, { timeout: 20000 });
    // A second of frames before the still, so everything that eases (bloom, sparks, flashes) has settled.
    const url = await page.evaluate(async ({ at, fps }) => {
      const root = window.__tidal;
      for (let i = -fps; i <= 0; i++) {
        window.__engine.setManualTime(at + i / fps);
        root.advance(root.clock.elapsedTime + 1 / fps, true);
      }
      const src = root.gl.domElement;
      const step = (from, w, h) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(from, 0, 0, w, h);
        return c;
      };
      return step(step(src, 640, 360), 320, 180).toDataURL('image/webp', 0.8);
    }, { at: AT, fps: FPS });
    await page.evaluate(() => {
      window.__store.getState().setRendering(null);
      window.__tidal.setFrameloop('always');
    });
    fs.writeFileSync(path.join(OUT, `${id}.webp`), Buffer.from(url.split(',')[1], 'base64'));
    console.log(id);
  }
  await browser.close();
})();
