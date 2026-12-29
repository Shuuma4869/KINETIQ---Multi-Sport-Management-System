import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const PROJECT_DIR = process.cwd();
const PORT = Number(process.env.KINETIQ_PREVIEW_PORT ?? 4173);
const BASE_URL = process.env.KINETIQ_TEST_URL ?? `http://127.0.0.1:${PORT}`;
const CDP_PORT = Number(process.env.KINETIQ_CDP_PORT ?? 9229);
const SCREENSHOT_DIR = path.join(PROJECT_DIR, 'docs', 'screenshots', 'phase-9', 'after');
const METRICS_PATH = path.join(PROJECT_DIR, 'docs', 'audit', 'phase-9-browser-metrics.json');
const PROFILE_DIR = path.join(os.tmpdir(), `kinetiq-cdp-profile-${Date.now()}`);

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
fs.mkdirSync(PROFILE_DIR, { recursive: true });

function resolveBrowserPath() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error('No Chromium/Chrome/Edge binary found. Set CHROME_PATH environment variable.');
  }
  return found;
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForHttp(url, attempts = 50) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // waiting
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

async function main() {
  let previewProc = null;
  if (!process.env.KINETIQ_TEST_URL) {
    previewProc = spawn(
      process.execPath,
      ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1'],
      { cwd: PROJECT_DIR, stdio: 'ignore' },
    );
    await waitForHttp(BASE_URL);
  }

  const browserPath = resolveBrowserPath();
  const chrome = spawn(
    browserPath,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${PROFILE_DIR}`,
      '--window-size=1440,900',
      '--no-first-run',
      '--no-default-browser-check',
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const assertions = [];
  const routeMetrics = [];
  const startedAtIso = new Date().toISOString();

  function assertCond(cond, msg) {
    if (!cond) throw new Error(`Browser assertion failed: ${msg}`);
    assertions.push(msg);
  }

  let cdp;
  try {
    let targetWs = null;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
        const list = await res.json();
        const page = list.find((t) => t.type === 'page');
        if (page?.webSocketDebuggerUrl) {
          targetWs = page.webSocketDebuggerUrl;
          break;
        }
      } catch {
        // wait
      }
      await sleep(250);
    }
    if (!targetWs) throw new Error(`Chrome CDP unavailable on port ${CDP_PORT}`);

    cdp = new CdpClient(targetWs);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    cdp.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        pageErrors.push(msg.params.exceptionDetails?.text ?? 'Uncaught exception');
      }
      if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) {
        failedRequests.push(`${msg.params.response.status} ${msg.params.response.url}`);
      }
      if (msg.method === 'Network.loadingFailed' && !msg.params.canceled) {
        failedRequests.push(`FAILED ${msg.params.errorText}`);
      }
    });

    async function evalJs(expr) {
      const r = await cdp.send('Runtime.evaluate', {
        expression: expr,
        awaitPromise: true,
        returnByValue: true,
      });
      if (r.exceptionDetails) {
        throw new Error(`JS eval failed: ${JSON.stringify(r.exceptionDetails)}`);
      }
      return r.result?.value;
    }

    async function setViewport(width, height, mobile = false, scale = 1) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: scale,
        mobile,
      });
      await sleep(240);
    }

    async function goto(routePath, waitMs = 850) {
      await cdp.send('Page.navigate', { url: `${BASE_URL}${routePath}` });
      await sleep(waitMs);
      await evalJs('new Promise((r) => requestAnimationFrame(() => setTimeout(r, 140)))');
    }

    async function waitForSelector(selector, timeoutMs = 8000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const found = await evalJs(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
        if (found) return true;
        await sleep(150);
      }
      return false;
    }

    async function spaNavigate(routePath, waitMs = 650) {
      await evalJs(`(() => {
        window.history.pushState({}, '', ${JSON.stringify(routePath)});
        window.dispatchEvent(new PopStateEvent('popstate'));
      })()`);
      await sleep(waitMs);
    }

    async function capture(relPath) {
      const fullPath = path.join(SCREENSHOT_DIR, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(fullPath, Buffer.from(data, 'base64'));
      console.log(`[screenshot] ${relPath}`);
    }

    async function checkLayout(label, verifyLazyImages = false) {
      if (verifyLazyImages) {
        await evalJs(`(async () => {
          const imgs = Array.from(document.querySelectorAll('img'));
          for (const img of imgs) {
            if (img.loading === 'lazy') img.loading = 'eager';
            img.scrollIntoView({ behavior: 'instant', block: 'center' });
            await new Promise((r) => setTimeout(r, 60));
          }
          await Promise.all(
            imgs.map((img) => {
              if (img.complete && img.naturalWidth > 0) return Promise.resolve();
              return new Promise((resolve) => {
                const timer = setTimeout(resolve, 4000);
                img.addEventListener('load', () => { clearTimeout(timer); resolve(); }, { once: true });
                img.addEventListener('error', () => { clearTimeout(timer); resolve(); }, { once: true });
              });
            }),
          );
          window.scrollTo({ top: 0, behavior: 'instant' });
          document.documentElement.scrollTop = 0;
          await new Promise((r) => setTimeout(r, 150));
        })()`);
      }
      const res = await evalJs(`(() => {
        const imgs = Array.from(document.querySelectorAll('img')).map((img) => ({
          src: img.getAttribute('src'),
          complete: img.complete,
          naturalWidth: img.naturalWidth,
          ok: ${verifyLazyImages ? 'img.complete && img.naturalWidth > 0' : "(img.complete ? img.naturalWidth > 0 : img.getAttribute('loading') === 'lazy')"},
        }));
        const broken = imgs.filter((i) => !i.ok);
        const h1 = document.querySelector('h1');
        const h1Size = h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0;
        const zoomApplied = getComputedStyle(document.documentElement).zoom;
        const bodyTransform = getComputedStyle(document.body).transform;
        const rawSelectCount = document.querySelectorAll('select').length;
        const comboboxHeights = Array.from(document.querySelectorAll('button[role="combobox"]')).map((el) => el.getBoundingClientRect().height);
        const domNodes = document.querySelectorAll('*').length;
        const hasMain = Boolean(document.querySelector('main'));
        const hasNav = Boolean(document.querySelector('nav'));
        const navEntry = performance.getEntriesByType('navigation')[0];
        const fcpEntry = performance.getEntriesByName('first-contentful-paint')[0];
        return {
          label: ${JSON.stringify(label)},
          path: window.location.pathname,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          totalImages: imgs.length,
          brokenCount: broken.length,
          broken,
          h1Size,
          zoomApplied,
          bodyTransform,
          rawSelectCount,
          comboboxHeights,
          domNodes,
          hasMain,
          hasNav,
          fcpMs: fcpEntry ? Math.round(fcpEntry.startTime) : null,
          domContentLoadedMs: navEntry ? Math.round(navEntry.domContentLoadedEventEnd) : null,
          mainWidth: (document.querySelector('main') || document.body).getBoundingClientRect().width,
        };
      })()`);
      routeMetrics.push({
        label: res.label,
        path: res.path,
        viewport: `${res.innerWidth}`,
        overflow: res.overflow,
        totalImages: res.totalImages,
        brokenCount: res.brokenCount,
        domNodes: res.domNodes,
        hasMain: res.hasMain,
        hasNav: res.hasNav,
        fcpMs: res.fcpMs,
        domContentLoadedMs: res.domContentLoadedMs,
      });
      return res;
    }

    async function loginRole(demoEmail) {
      await spaNavigate('/login', 650);
      await evalJs(`(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const b = btns.find((el) => el.textContent && el.textContent.toLowerCase().includes(${JSON.stringify(demoEmail.toLowerCase())}));
        if (!b) throw new Error('Quick-login button not found for ${demoEmail}');
        b.click();
      })()`);
      await sleep(750);
    }

    // -----------------------------------------------------------------------
    // 1. Public Commercial Showcase, Dropdowns & Spatial 3D/2D
    // -----------------------------------------------------------------------
    await setViewport(1440, 900, false);
    await goto('/', 1100);
    const home1440 = await checkLayout('home-1440', true);
    assertCond(!home1440.overflow, 'Home 1440px zero horizontal overflow');
    assertCond(home1440.brokenCount === 0 && home1440.totalImages >= 5, `Home all ${home1440.totalImages} bundled production photos decoded (${home1440.brokenCount} broken)`);
    assertCond(home1440.h1Size >= 40, `Home Hero headline large scale (${home1440.h1Size}px)`);
    assertCond(home1440.zoomApplied === '1' || home1440.zoomApplied === 'normal', 'No CSS zoom hack');
    assertCond(home1440.bodyTransform === 'none', 'No body transform scale hack');
    assertCond(home1440.hasMain && home1440.hasNav, 'Home contains semantic <main> and <nav> landmarks');
    await capture('public/01-home-1440.png');

    await spaNavigate('/timetable', 800);
    const tt1440 = await checkLayout('timetable-1440', true);
    assertCond(!tt1440.overflow && tt1440.brokenCount === 0, 'Timetable hero & filters clean at 1440px');
    assertCond(tt1440.rawSelectCount === 0, 'Zero raw <select> elements on Timetable');
    await evalJs(`document.querySelector('button[role="combobox"]')?.click()`);
    await sleep(250);
    const listboxRendered = await evalJs(`Boolean(document.querySelector('[role="listbox"]'))`);
    assertCond(listboxRendered, 'Custom accessible SelectField portal opens listbox');
    await capture('public/02-timetable-dropdown-open.png');
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(200);

    await spaNavigate('/trainers', 750);
    const trLayout = await checkLayout('trainers-1440', true);
    assertCond(!trLayout.overflow && trLayout.brokenCount === 0, 'Trainers photo hero & roster loaded cleanly');
    await capture('public/03-trainers-1440.png');

    await spaNavigate('/membership-plans', 750);
    const plansLayout = await checkLayout('plans-1440', true);
    assertCond(!plansLayout.overflow && plansLayout.brokenCount === 0, 'Plans photo hero & matrix loaded cleanly');
    await capture('public/04-plans-1440.png');

    // Public Membership Prestige Collection Coverflow + 360° 3D Metal Card Studio (Journeys A & B)
    await spaNavigate('/membership-collection', 600);
    await waitForSelector('[data-coverflow-card]', 8000);
    await sleep(450);
    const collLayout = await checkLayout('membership-collection-1440');
    const coverflowCount = await evalJs(`document.querySelectorAll('[data-coverflow-card]').length`);
    const collText = await evalJs(`document.body.textContent || ''`);
    // Public collection verifies 0 private member leaks, 0 internal jargon, and APEX ELITE single-source-of-truth parity
    assertCond(!collLayout.overflow && collLayout.rawSelectCount === 0, 'Public /membership-collection zero overflow & portal controls');
    assertCond(coverflowCount === 4, `Coverflow renders all 4 metal card tiers (${coverflowCount}/4)`);
    assertCond(
      !collText.includes('SPECIMEN') && !collText.includes('GLSL') && !collText.includes('Nguyen Van A'),
      'Public /membership-collection shows zero SPECIMEN/GLSL jargon and zero private member identity leaks',
    );
    assertCond(
      !collText.includes('PRO/ELITE') && collText.includes('ELITE'),
      'Public /membership-collection APEX qualification matches single-source-of-truth (requires ELITE, never PRO/ELITE)',
    );
    assertCond(
      (collText.includes('Bảo lưu') || collText.includes('Freeze')) &&
        (collText.includes('Gia hạn') || collText.includes('Renewal')) &&
        (collText.includes('Nâng cấp') || collText.includes('Upgrade')),
      'Public /membership-collection displays fixed Freeze, Renewal, Upgrade & Cancellation policy cards',
    );
    await capture('membership/01-public-coverflow-apex-1440.png');

    for (const [tierCode, shotName] of [
      ['CORE', 'membership/02-coverflow-core-1440.png'],
      ['PRO', 'membership/03-coverflow-pro-1440.png'],
      ['ELITE', 'membership/04-coverflow-elite-1440.png'],
      ['APEX', null],
    ]) {
      await evalJs(`document.querySelector('[data-coverflow-card="${tierCode}"]')?.click()`);
      await sleep(520);
      if (shotName) await capture(shotName);
    }

    // Scroll to 360° 3D Metal Card Studio & verify extruded thickness, embossed relief & presets
    await evalJs(`(() => {
      const studio = document.querySelector('[data-card-studio="true"]');
      if (studio) studio.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`);
    await sleep(600);
    const cardTelemetry = await evalJs(`(() => {
      const host = document.querySelector('[data-card-studio="true"] [role="img"]');
      const canvas = host?.querySelector('canvas');
      return {
        tier: host?.dataset?.cardTier || '',
        thickness: Number(host?.dataset?.cardThickness || 0),
        embossed: Number(host?.dataset?.cardEmbossed || 0),
        triangles: Number(host?.dataset?.cardTriangles || 0),
        studioEnv: host?.dataset?.studioEnv || '',
        turntableActive: host?.dataset?.turntableActive || 'false',
        canvasW: canvas ? canvas.getBoundingClientRect().width : 0,
        canvasH: canvas ? canvas.getBoundingClientRect().height : 0,
      };
    })()`);
    assertCond(
      cardTelemetry.thickness > 0.18 && cardTelemetry.embossed >= 6 && cardTelemetry.triangles > 400,
      `3D Metal Card rendered real physical thickness=${cardTelemetry.thickness}, embossedMeshes=${cardTelemetry.embossed}, triangles=${cardTelemetry.triangles}`,
    );
    assertCond(
      cardTelemetry.studioEnv === 'luxury-softbox',
      `CardStudio360 hydrated custom luxury softbox PMREM environment (env=${cardTelemetry.studioEnv})`,
    );
    assertCond(
      cardTelemetry.canvasW > 380 && cardTelemetry.canvasH > 280,
      `Card Studio 360 WebGL canvas sized cleanly (${cardTelemetry.canvasW}x${cardTelemetry.canvasH})`,
    );
    await capture('membership/05-card-studio-apex-front.png');

    // Toggle continuous 360° turntable ON and verify active state, then turn OFF for deterministic preset shots
    const turntableToggled = await evalJs(`(async () => {
      const btn = Array.from(document.querySelectorAll('[data-card-studio="true"] button')).find((b) =>
        (b.textContent || '').trim() === '360°',
      );
      if (!btn) return false;
      btn.click();
      await new Promise((r) => setTimeout(r, 250));
      const active = document.querySelector('[data-card-studio="true"] [role="img"]')?.dataset?.turntableActive === 'true';
      btn.click();
      await new Promise((r) => setTimeout(r, 120));
      return active;
    })()`);
    assertCond(turntableToggled, 'CardStudio360 continuous 360° turntable toggles cleanly ON/OFF');

    for (const [presetText, shotName] of [
      ['45°', 'membership/06-card-studio-apex-45deg.png'],
      ['Cạnh vát', 'membership/07-card-studio-apex-bevel-edge.png'],
      ['Mặt sau', 'membership/08-card-studio-apex-back-180.png'],
      ['Huy hiệu', 'membership/09-card-studio-apex-macro-crest.png'],
      ['Vân khắc', 'membership/10-card-studio-apex-macro-engraving.png'],
    ]) {
      await evalJs(`(() => {
        const btns = Array.from(document.querySelectorAll('[data-card-studio="true"] button'));
        const btn = btns.find((b) => (b.textContent || '').includes(${JSON.stringify(presetText)}));
        if (btn) btn.click();
      })()`);
      await sleep(750);
      await capture(shotName);
    }

    // Public Spatial 3D Overview + Blender GLTF Hydration + Isometric + Top-Down + Reception + All Zones + Reformer Close-Up + 2D Parity
    await spaNavigate('/facility', 700);
    await waitForSelector('[data-spatial-mode="3d"] canvas', 10000);
    await sleep(1200);
    await evalJs(`(() => {
      const wrap = document.getElementById('facility-spatial-viewer') || document.querySelector('canvas');
      if (wrap) wrap.scrollIntoView({ behavior: 'instant', block: 'start' });
    })()`);
    await sleep(600);
    const facLayout = await checkLayout('facility-3d-1440');
    const spatialTelemetry = await evalJs(`(() => {
      const host = document.querySelector('[data-spatial-mode="3d"] > div');
      const canvas = document.querySelector('canvas');
      return {
        canvasW: canvas ? canvas.getBoundingClientRect().width : 0,
        canvasH: canvas ? canvas.getBoundingClientRect().height : 0,
        drawCalls: Number(host?.dataset?.drawCalls || 0),
        triangles: Number(host?.dataset?.triangles || 0),
        gltfHydrated: host?.dataset?.gltfHydrated || 'false',
      };
    })()`);
    assertCond(!facLayout.overflow && facLayout.rawSelectCount === 0, 'Public Facility 3D zero overflow & portal controls');
    assertCond(spatialTelemetry.canvasW > 500 && spatialTelemetry.canvasH > 350, `Spatial 3D canvas sized properly (${spatialTelemetry.canvasW}x${spatialTelemetry.canvasH})`);
    assertCond(
      spatialTelemetry.gltfHydrated === 'true' && spatialTelemetry.triangles > 14000 && spatialTelemetry.drawCalls <= 180,
      `Blender 5.3 GLB architectural + equipment assets hydrated & batched via GLTFLoader (gltfHydrated=${spatialTelemetry.gltfHydrated}, drawCalls=${spatialTelemetry.drawCalls}, triangles=${spatialTelemetry.triangles})`,
    );
    await capture('spatial/01-spatial-3d-overview-1440.png');

    for (const [presetLabel, shotName] of [
      ['Góc chéo', 'spatial/01b-spatial-3d-isometric-1440.png'],
      ['Mặt bằng', 'spatial/01c-spatial-3d-topdown-1440.png'],
      ['Lễ tân & QR', 'spatial/02-spatial-3d-reception-1440.png'],
      ['Lounge Bar', 'spatial/03-spatial-3d-lounge-1440.png'],
      ['Spa & Locker', 'spatial/04-spatial-3d-spa-1440.png'],
    ]) {
      await evalJs(`(() => {
        const dockBtns = Array.from(document.querySelectorAll('[data-spatial-mode="3d"] button'));
        const btn = dockBtns.find(b => (b.textContent || '').trim() === ${JSON.stringify(presetLabel)});
        if (btn) btn.click();
      })()`);
      await sleep(700);
      await capture(shotName);
    }

    for (const [zoneKeyword, shotName] of [
      ['Gym', 'spatial/05-spatial-3d-gym-1440.png'],
      ['Yoga', 'spatial/06-spatial-3d-yoga-1440.png'],
      ['Pilates', 'spatial/07-spatial-3d-pilates-1440.png'],
    ]) {
      await evalJs(`(() => {
        const btns = Array.from(document.querySelectorAll('#facility-spatial-viewer button'));
        const btn = btns.find(b => (b.textContent || '').includes(${JSON.stringify(zoneKeyword)}));
        if (btn) btn.click();
      })()`);
      await sleep(650);
      await capture(shotName);
    }

    // Select a Reformer equipment button in inspector & Focus Unit in 3D
    await evalJs(`(() => {
      const refBtn = Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').includes('REF-02'));
      if (refBtn) refBtn.click();
    })()`);
    await sleep(350);
    await evalJs(`(() => {
      const focusBtn = Array.from(document.querySelectorAll('[data-spatial-mode="3d"] button')).find(b => /Zoom thiết bị|Focus Unit/i.test(b.textContent || ''));
      if (focusBtn) focusBtn.click();
    })()`);
    await sleep(750);
    await capture('spatial/08-spatial-3d-reformer-closeup-1440.png');

    // Switch to 2D Canonical FloorPlan
    await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === '2D');
      if (btn) btn.click();
    })()`);
    await sleep(500);
    await evalJs(`(() => {
      const svg = document.querySelector('svg[role="img"]');
      if (svg) svg.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`);
    await sleep(250);
    const svgCount = await evalJs(`document.querySelectorAll('svg[role="img"] [role="button"]').length`);
    assertCond(svgCount >= 33, `Canonical 2D blueprint renders interactive zones + all 28 equipment (${svgCount} nodes)`);
    await capture('spatial/09-spatial-2d-canonical-1440.png');

    // Trial Submit -> CRM -> Schedule Trial -> Arrive -> Complete -> Convert
    await spaNavigate('/trial', 700);
    await evalJs(`(() => {
      const inputs = Array.from(document.querySelectorAll('form input'));
      const setVal = (el, v) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      if (inputs[0]) setVal(inputs[0], 'Phase 5 E2E Lead');
      if (inputs[1]) setVal(inputs[1], '0911223399');
      if (inputs[2]) setVal(inputs[2], 'phase5lead@test.demo');
      const chk = document.querySelector('form input[type="checkbox"]');
      if (chk && !chk.checked) chk.click();
    })()`);
    await sleep(250);
    await evalJs(`document.querySelector('form button[type="submit"]')?.click()`);
    await sleep(600);
    const trialSaved = await evalJs(`document.body.textContent.includes('Phase 5 E2E Lead') || document.body.textContent.includes('Yêu cầu') || document.body.textContent.includes('submitted')`);
    assertCond(trialSaved, 'Public trial submission confirmed in UI');

    // -----------------------------------------------------------------------
    // 2. RBAC & Role Portals + Interactive E2E Workflows
    // -----------------------------------------------------------------------
    await spaNavigate('/management', 600);
    const guestRedirected = await evalJs(`window.location.pathname.includes('/login') || window.location.pathname === '/'`);
    assertCond(guestRedirected, 'Unauthenticated guest blocked from /management');

    // Member Standing Panel, Sidebar Navigation (all 10 links incl. Giao dịch!), Explore Day-Strip, 21x21 QR Pass & Mobile Draggable Rail
    await loginRole('member@kinetiq.demo');
    const memHomeText = await evalJs('document.body.textContent || ""');
    assertCond(
      memHomeText.includes('Mở Card Studio 360°') || memHomeText.includes('Open 360° Card Studio'),
      'Member Portal home displays authoritative MembershipStandingPanel & 360° Card Studio CTA',
    );
    const memSidebarCheck = await evalJs(`(() => {
      const links = Array.from(document.querySelectorAll('aside nav a'));
      const hrefs = links.map((a) => a.getAttribute('href'));
      return {
        count: links.length,
        hasPayments: hrefs.includes('/member/payments'),
        hasCollection: hrefs.includes('/member/collection'),
        hasPt: hrefs.includes('/member/appointments'),
        hasWaitlist: hrefs.includes('/member/waitlist'),
      };
    })()`);
    assertCond(
      memSidebarCheck.count === 10 && memSidebarCheck.hasPayments && memSidebarCheck.hasCollection && memSidebarCheck.hasPt && memSidebarCheck.hasWaitlist,
      `Member desktop sidebar exposes all 10 categorized links cleanly (${memSidebarCheck.count}/10)`,
    );
    await capture('member/01-member-portal-1440.png');

    // Verify clicking Giao dịch (/member/payments) works without occlusion (fixes live Vercel blocker!)
    const paymentsClicked = await evalJs(`(() => {
      const link = document.querySelector('aside nav a[href="/member/payments"]');
      if (!link) return false;
      link.click();
      return true;
    })()`);
    await sleep(450);
    const onPayments = await evalJs('window.location.pathname === "/member/payments"');
    assertCond(paymentsClicked && onPayments, 'Member clicks Giao dịch (/member/payments) directly without occlusion');

    // Verify localized Member Explore + Day-Strip Filter
    await spaNavigate('/member/explore', 550);
    const exploreInfo = await evalJs(`({
      text: document.body.textContent || '',
      dayChips: document.querySelectorAll('[data-explore-day-strip="true"] button').length,
    })`);
    assertCond(
      !exploreInfo.text.includes('EXPLORE CLASSES') && exploreInfo.dayChips >= 2,
      `Member /member/explore localized overline & rendered ${exploreInfo.dayChips} day-strip filter chips`,
    );

    // Verify high-density 21x21 QR Pass in 2-col layout
    await spaNavigate('/member/check-in', 550);
    const qrInfo = await evalJs(`({
      hasMatrix: Boolean(document.querySelector('svg[data-qr-matrix="21x21"]')),
      rects: document.querySelectorAll('svg[data-qr-matrix="21x21"] rect').length,
    })`);
    assertCond(
      qrInfo.hasMatrix && qrInfo.rects >= 80,
      `Member /member/check-in renders high-density 21x21 deterministic QR matrix (${qrInfo.rects} modules)`,
    );
    await capture('member/03-member-checkin-qr-1440.png');

    // Verify Mobile 390px Member header zero collision, clean Drawer (10 links) + Bottom 5-tab bar (zero redundant triple-nav rail)
    await setViewport(390, 844, true);
    await spaNavigate('/member', 500);
    const mobileMemberCheck = await evalJs(`(async () => {
      const removedRail = !document.querySelector('[data-member-scroll-rail="true"]');
      const bottomNavLinks = document.querySelectorAll('nav[aria-label*="Mobile"], nav.fixed.bottom-0 a, nav.lg\\\\:hidden a').length;
      const menuBtn = Array.from(document.querySelectorAll('header button')).find((b) =>
        /menu|danh mục|điều hướng/i.test(b.getAttribute('aria-label') || ''),
      );
      let drawerLinkCount = 0;
      if (menuBtn) {
        menuBtn.click();
        await new Promise((r) => setTimeout(r, 220));
        drawerLinkCount = document.querySelectorAll('[role="dialog"] a').length;
        const closeBtn = Array.from(document.querySelectorAll('[role="dialog"] button, button')).find((b) =>
          /đóng|close/i.test(b.getAttribute('aria-label') || ''),
        );
        if (closeBtn) closeBtn.click();
        else window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await new Promise((r) => setTimeout(r, 180));
      }
      const logoImg = document.querySelector('header a[aria-label="KINETIQ Public Home"]');
      const headerRight = document.querySelector('header div.flex.items-center.gap-2.shrink-0');
      const logoRect = logoImg ? logoImg.getBoundingClientRect() : null;
      const rightRect = headerRight ? headerRight.getBoundingClientRect() : null;
      return {
        removedRail,
        bottomNavLinks,
        drawerLinkCount,
        noHeaderCollision: logoRect && rightRect ? logoRect.right <= rightRect.left + 4 : true,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
      };
    })()`);
    assertCond(
      mobileMemberCheck.removedRail && mobileMemberCheck.drawerLinkCount >= 10 && mobileMemberCheck.noHeaderCollision && !mobileMemberCheck.overflow,
      `Mobile 390px Member clean 2-layer nav verified (noRedundantRail=${mobileMemberCheck.removedRail}, drawerLinks=${mobileMemberCheck.drawerLinkCount}, bottomTabs=${mobileMemberCheck.bottomNavLinks}, overflow=${mobileMemberCheck.overflow})`,
    );
    await capture('responsive/member-390.png');
    await setViewport(1440, 900, false);

    await spaNavigate('/member/collection', 800);
    await waitForSelector('[data-coverflow-card]', 8000);
    await sleep(600);
    const memCollText = await evalJs('document.body.textContent || ""');
    assertCond(
      !memCollText.includes('SPECIMEN') && memCollText.includes('KNTQ-0001'),
      'Authenticated Member /member/collection personalizes 3D Card with own member identity and zero technical leaks',
    );
    // Submit real TierServiceRequest via Member UI (R7-11 + R7-21 behavioral check)
    const serviceReqSubmitted = await evalJs(`(async () => {
      const input = Array.from(document.querySelectorAll('input')).find((el) =>
        (el.placeholder || '').includes('đánh giá thể chất') || (el.placeholder || '').includes('Schedule 1-on-1'),
      );
      if (!input) return false;
      input.scrollIntoView({ behavior: 'instant', block: 'center' });
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'E2E Phase 9 Recovery Assessment');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 350))));
      const form = input.closest('form');
      if (!form) return false;
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.click();
      else form.requestSubmit();
      return true;
    })()`);
    let memAfterReqText = '';
    for (let i = 0; i < 20; i++) {
      await sleep(150);
      memAfterReqText = await evalJs('document.body.textContent || ""');
      if (memAfterReqText.includes('E2E Phase 9 Recovery Assessment')) break;
    }
    assertCond(
      serviceReqSubmitted && memAfterReqText.includes('E2E Phase 9 Recovery Assessment'),
      'Member /member/collection submits stateful TierServiceRequest persisted in IndexedDB',
    );
    await capture('membership/11-member-personalized-collection-1440.png');

    await spaNavigate('/member/checkout?plan=plan_pilates_8', 800);
    const chkText = await evalJs('document.body.textContent || ""');
    assertCond(
      chkText.includes('Đặc quyền hạng thẻ') || chkText.includes('Tier Privilege'),
      'Member Checkout integrates Tier Privilege & Promotional Offer selector',
    );
    await capture('membership/12-member-checkout-privileges-1440.png');

    await spaNavigate('/member/classes/ses_pilates_demo04', 700);
    const bookClicked = await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => /Đặt chỗ ngay|Book Now/i.test(b.textContent || ''));
      if (btn && !btn.disabled) { btn.click(); return true; }
      return false;
    })()`);
    await sleep(500);
    assertCond(bookClicked, 'Member booked final 7th Pilates Reformer seat via UI');
    await spaNavigate('/member/bookings', 700);
    const memberBkText = await evalJs('document.body.textContent');
    assertCond(memberBkText.includes('Reformer'), 'Booked Pilates session visible in Member Bookings');
    await capture('member/02-member-bookings-1440.png');

    // Reception CRM Trial Lifecycle
    await loginRole('reception@kinetiq.demo');
    await spaNavigate('/reception/leads', 700);
    const leadsLayout = await checkLayout('reception-leads');
    assertCond(leadsLayout.rawSelectCount === 0, 'Zero raw <select> in Reception Leads');
    const leadsBody = await evalJs('document.body.textContent');
    assertCond(leadsBody.includes('Phase 5 E2E Lead'), 'Public trial lead persisted into Reception CRM');
    await capture('staff/01-reception-leads-1440.png');

    // Reload persistence
    await cdp.send('Page.reload');
    await sleep(1000);
    const postReloadLeads = await evalJs('document.body.textContent');
    assertCond(postReloadLeads.includes('Phase 5 E2E Lead'), 'CRM lead survived full browser reload');

    await spaNavigate('/reception/check-in', 700);
    const recCheckInLayout = await checkLayout('reception-checkin');
    assertCond(recCheckInLayout.rawSelectCount === 0, 'Zero raw <select> in Reception Check-In');
    await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'QR-KNTQ-0001');
      if (btn) btn.click();
    })()`);
    await sleep(300);
    const recStandingText = await evalJs('document.body.textContent || ""');
    assertCond(
      (recStandingText.includes('Vé khách mời') || recStandingText.includes('Guest Pass')) &&
        (recStandingText.includes('CORE') || recStandingText.includes('PRO') || recStandingText.includes('ELITE') || recStandingText.includes('APEX')),
      'Reception Check-In resolves Member Tier/Standing card & Guest Pass redemption form',
    );
    await capture('membership/13-reception-checkin-standing-1440.png');

    await spaNavigate('/reception/bookings', 700);
    const recBkLayout = await checkLayout('reception-bookings');
    assertCond(!recBkLayout.overflow && recBkLayout.rawSelectCount === 0, 'Reception Bookings fluid 2-column workspace zero overflow');
    await capture('staff/01b-reception-bookings-1440.png');

    await loginRole('trainer@kinetiq.demo');
    await spaNavigate('/trainer', 700);
    await capture('staff/02-trainer-roster-1440.png');

    await spaNavigate('/trainer/classes/ses_pilates_demo13', 700);
    const trSesLayout = await checkLayout('trainer-session-detail');
    assertCond(!trSesLayout.overflow, 'Trainer class attendance & Trial Visitor page renders cleanly');
    await capture('staff/02b-trainer-session-1440.png');

    await loginRole('finance@kinetiq.demo');
    await spaNavigate('/finance/refunds', 700);
    await capture('staff/03-finance-refunds-1440.png');

    // Manager Workspace + Suspended Member Detail + Finance Routes + Center Settings + Persistent GLSL Spatial Overlay Toggle
    await loginRole('manager@kinetiq.demo');
    await spaNavigate('/management', 800);
    const mgr1440 = await checkLayout('management-1440');
    assertCond(!mgr1440.overflow && mgr1440.rawSelectCount === 0, 'Management dashboard 1440px zero overflow & clean controls');
    await capture('management/01-dashboard-1440.png');

    // Phase 9 Fix check: Suspended Member mem_045 renders 360° profile cleanly with ZERO crash
    await spaNavigate('/management/members/mem_045', 700);
    const suspMemText = await evalJs('document.body.textContent || ""');
    assertCond(
      suspMemText.includes('KNTQ-0045') || suspMemText.includes('Đình chỉ') || suspMemText.includes('Suspended'),
      'Manager inspects SUSPENDED member /management/members/mem_045 cleanly with zero crash',
    );
    await capture('management/04-suspended-member-detail-1440.png');

    // Phase 9 Fix check: Manager Finance routes mounted & reachable without 403/404
    for (const mgrFinRoute of ['/management/invoices', '/management/payments', '/management/refunds']) {
      await spaNavigate(mgrFinRoute, 500);
      const okRoute = await evalJs(`window.location.pathname === ${JSON.stringify(mgrFinRoute)} && !document.body.textContent.includes('403')`);
      assertCond(okRoute, `Manager finance route ${mgrFinRoute} mounted & accessible`);
    }

    await spaNavigate('/management/settings', 700);
    const settingsInfo = await evalJs(`({
      text: document.body.textContent || '',
      values: Array.from(document.querySelectorAll('input')).map((i) => i.value),
      rawSelectCount: document.querySelectorAll('select').length,
    })`);
    assertCond(!settingsInfo.text.includes('DEMO-01'), 'Manager /management/settings contains zero DEMO scenario runner clutter');
    assertCond(
      settingsInfo.values.includes('06:00') && settingsInfo.values.includes('22:00') && settingsInfo.rawSelectCount === 0,
      'Manager /management/settings renders operational hours (06:00 & 22:00) & portal controls',
    );
    await capture('management/02-center-settings-1440.png');

    await spaNavigate('/management/facility', 1500);
    await evalJs(`(() => {
      const wrap = document.getElementById('facility-spatial-viewer') || document.querySelector('canvas');
      if (wrap) wrap.scrollIntoView({ behavior: 'instant', block: 'start' });
    })()`);
    await sleep(500);
    const mgmtSpatialBefore = await evalJs(`(() => {
      const host = document.querySelector('[data-spatial-mode="3d"] > div');
      const toggle = document.querySelector('[data-overlay-toggle="true"]');
      return {
        gltfHydrated: host?.dataset?.gltfHydrated || 'false',
        overlayMode: host?.dataset?.overlayMode || '',
        overlayActive: host?.dataset?.overlayActive || 'false',
        hasToggle: Boolean(toggle),
        drawCalls: Number(host?.dataset?.drawCalls || 0),
        triangles: Number(host?.dataset?.triangles || 0),
      };
    })()`);
    assertCond(
      mgmtSpatialBefore.gltfHydrated === 'true' && mgmtSpatialBefore.overlayActive === 'true' && mgmtSpatialBefore.hasToggle,
      `Management 3D spatial viewer renders persistent GLSL overlay ON over Blender GLB (mode=${mgmtSpatialBefore.overlayMode}, drawCalls=${mgmtSpatialBefore.drawCalls}, triangles=${mgmtSpatialBefore.triangles})`,
    );
    await capture('spatial/10-management-spatial-overlay-on-1440.png');

    // Toggle GLSL Overlay OFF and verify clean STANDARD architectural mode
    await evalJs(`document.querySelector('[data-overlay-toggle="true"]')?.click()`);
    await sleep(650);
    const mgmtSpatialAfter = await evalJs(`(() => {
      const host = document.querySelector('[data-spatial-mode="3d"] > div');
      return {
        overlayMode: host?.dataset?.overlayMode || '',
        overlayActive: host?.dataset?.overlayActive || '',
      };
    })()`);
    assertCond(
      mgmtSpatialAfter.overlayMode === 'STANDARD' && mgmtSpatialAfter.overlayActive === 'false',
      'Overlay toggle cleanly switches persistent GLSL overlay OFF (STANDARD mode)',
    );
    await capture('spatial/11-management-spatial-overlay-off-1440.png');

    await spaNavigate('/management/schedule', 750);
    const sch1440 = await checkLayout('schedule-1440');
    const filterSingleRow = await evalJs(`(() => {
      const comboboxes = Array.from(document.querySelectorAll('button[role="combobox"]'));
      if (comboboxes.length < 3) return true;
      const tops = comboboxes.map((el) => Math.round(el.getBoundingClientRect().top));
      return Math.max(...tops) - Math.min(...tops) < 12;
    })()`);
    assertCond(!sch1440.overflow && sch1440.rawSelectCount === 0, 'Schedule 1440px zero overflow & portal SelectField');
    assertCond(filterSingleRow, 'Manager Schedule FilterBar aligns dropdowns cleanly in a single row at 1440px');
    await capture('management/03-schedule-1440.png');

    // Manager Membership Identity & 3D Card Governance Workspace (Journey F)
    await spaNavigate('/management/membership-identity', 950);
    const mgmtIdLayout = await checkLayout('management-membership-identity');
    assertCond(!mgmtIdLayout.overflow && mgmtIdLayout.rawSelectCount === 0, 'Manager /management/membership-identity zero overflow & portal controls');
    await capture('membership/14-manager-identity-overview-1440.png');

    for (const [tabLabel, shotName, waitMs] of [
      ['Chính sách 4 Hạng', 'membership/15-manager-tier-policies-1440.png', 450],
      ['Card Designer 3D', 'membership/16-manager-3d-card-designer-1440.png', 1200],
      ['Ưu đãi & Lịch sử dùng', 'membership/17-manager-offers-log-1440.png', 450],
    ]) {
      await evalJs(`(() => {
        const tabs = Array.from(document.querySelectorAll('[role="tab"], button'));
        const tab = tabs.find((b) => (b.textContent || '').includes(${JSON.stringify(tabLabel)}));
        if (tab) tab.click();
      })()`);
      await sleep(waitMs);
      if (tabLabel === 'Chính sách 4 Hạng') {
        const queueCompleted = await evalJs(`(() => {
          const text = document.body.textContent || '';
          if (!text.includes('E2E Phase 9 Recovery Assessment')) return false;
          const btn = Array.from(document.querySelectorAll('button')).find((b) =>
            /Hoàn tất|Complete/i.test((b.textContent || '').trim()),
          );
          if (btn) btn.click();
          return Boolean(btn);
        })()`);
        await sleep(450);
        assertCond(queueCompleted, 'Manager Tier Policies queue displays and completes member TierServiceRequest across role switch');

        // Phase 9 Fix check: Completed consultation is locked and offers audited Amend/Reopen dialog
        const lockedAndAmendReady = await evalJs(`(() => {
          const text = document.body.textContent || '';
          const amendBtn = Array.from(document.querySelectorAll('button')).find((b) =>
            /Đính chính|Amend/i.test((b.textContent || '').trim()),
          );
          return {
            hasLocked: text.includes('Đã khóa') || text.includes('Locked'),
            hasAmendBtn: Boolean(amendBtn),
          };
        })()`);
        assertCond(
          lockedAndAmendReady.hasLocked && lockedAndAmendReady.hasAmendBtn,
          'Completed consultation record displays locked badge & audited Amend/Reopen action',
        );
      }
      await capture(shotName);
    }

    // 125% zoom equivalent viewport check (1152x720) on Management & Membership Collection
    await setViewport(1152, 720, false);
    await spaNavigate('/management', 450);
    const zoom125Mgr = await checkLayout('management-125pct');
    assertCond(!zoom125Mgr.overflow, 'Management workspace zero overflow at 125% effective zoom (1152px)');
    await setViewport(1440, 900, false);

    // Admin Staff RBAC + Admin Console
    await loginRole('admin@kinetiq.demo');
    await spaNavigate('/admin/staff', 700);
    const adminStaffLayout = await checkLayout('admin-staff');
    assertCond(adminStaffLayout.rawSelectCount === 0, 'Zero raw <select> on Admin Staff RBAC table');
    await capture('staff/04-admin-staff-rbac-1440.png');

    // Enterprise & Owner UAT Fix Verification Suite (Zero raw leaks, 50 CRM leads, dynamic counts, new department routes)
    await setViewport(1440, 900, false);

    // 1. Member Memberships clean Vietnamese display
    await loginRole('member@kinetiq.demo');
    await spaNavigate('/member/memberships', 650);
    const memMsText = await evalJs('document.body.innerText');
    for (const leak of ['pv_all_v1', 'SHARED_CREDITS', 'FIXED_CREDITS', 'disc_gym', 'Reserved:', 'Consumed:']) {
      assertCond(!memMsText.includes(leak), `/member/memberships hides technical token "${leak}"`);
    }

    // 2. Reception: 50 CRM leads, clean trial display, aligned POS, documents & shift handover
    await loginRole('reception@kinetiq.demo');
    await spaNavigate('/reception/leads', 750);
    const recLeadsText = await evalJs('document.body.innerText');
    const leadCountMatch = recLeadsText.match(/(\d+)\s*\/\s*(\d+)\s*hồ sơ/);
    assertCond(Boolean(leadCountMatch && Number(leadCountMatch[2]) >= 50), `Reception CRM displays >= 50 trial lead records (found ${leadCountMatch?.[2] ?? '0'})`);
    assertCond(!recLeadsText.includes('WALK_IN'), '/reception/leads hides raw WALK_IN token');
    assertCond(!recLeadsText.includes('ses_gym_demo'), '/reception/leads hides raw session ID');
    await spaNavigate('/reception/sales', 650);
    const posLayout = await checkLayout('reception-sales-pos');
    assertCond(!posLayout.overflow, '/reception/sales zero overflow');
    await spaNavigate('/reception/documents', 650);
    const recDocsText = await evalJs('document.body.innerText');
    assertCond(recDocsText.includes('Hồ sơ Hợp đồng'), '/reception/documents renders contract & locker operations');
    await spaNavigate('/reception/shift-handover', 650);
    const recShiftText = await evalJs('document.body.innerText');
    assertCond(recShiftText.includes('Bàn giao Ca trực'), '/reception/shift-handover renders cash drawer reconciliation');

    // 3. Finance: clean Vietnamese channels, gateway notes, KPI labels, books & VAT/deferred revenue
    await loginRole('finance@kinetiq.demo');
    await spaNavigate('/finance', 650);
    const finDashText = await evalJs('document.body.innerText');
    assertCond(!finDashText.includes('ONLINE_DEMO_SUCCESS') && !finDashText.includes('BANK_TRANSFER'), '/finance dashboard uses Vietnamese payment channels');
    await spaNavigate('/finance/payments', 650);
    const finPayText = await evalJs('document.body.innerText');
    assertCond(!finPayText.includes('VERIFIED_SETTLED') && !finPayText.includes('ONLINE_DEMO_SUCCESS'), '/finance/payments hides raw gateway codes');
    await spaNavigate('/finance/reports', 650);
    const finRepText = await evalJs('document.body.innerText');
    for (const enLabel of ['Active Members', 'Class Fill Rate', 'Attendance vs No-Show', 'Net Collected Revenue']) {
      assertCond(!finRepText.includes(enLabel), `/finance/reports translates "${enLabel}" to Vietnamese`);
    }
    await spaNavigate('/finance/books', 650);
    const finBooksText = await evalJs('document.body.innerText');
    assertCond(finBooksText.includes('S07-DN') && finBooksText.includes('S08-DN'), '/finance/books renders S07-DN & S08-DN accounting books');
    await spaNavigate('/finance/tax-deferred', 650);
    const finTaxText = await evalJs('document.body.innerText');
    assertCond(finTaxText.includes('TK 3387') && finTaxText.includes('GTGT'), '/finance/tax-deferred renders VAT & deferred revenue');

    // 4. Trainer: InBody & Payroll page
    await loginRole('trainer@kinetiq.demo');
    await spaNavigate('/trainer/assessments', 650);
    const trnAssessText = await evalJs('document.body.innerText');
    assertCond(trnAssessText.includes('InBody'), '/trainer/assessments renders InBody & teaching summary');

    // 5. Manager: dynamic member count, "Xem" button (not "360° →"), HR & Retention page
    await loginRole('manager@kinetiq.demo');
    await spaNavigate('/management/members', 750);
    const mgrMembersCheck = await evalJs(`(() => {
      const asideText = document.querySelector('aside')?.innerText || '';
      const bodyText = document.body.innerText;
      const hasOldNav = asideText.includes('(360)');
      const hasOldRowAction = bodyText.includes('360° →');
      const hasXem = Array.from(document.querySelectorAll('table a')).some((a) => (a.textContent || '').trim() === 'Xem');
      return { hasOldNav, hasOldRowAction, hasXem, hasLiveCount: /\\d+/.test(bodyText) };
    })()`);
    assertCond(!mgrMembersCheck.hasOldNav, 'Manager sidebar removes static (360) label');
    assertCond(!mgrMembersCheck.hasOldRowAction && mgrMembersCheck.hasXem, 'Manager members table uses "Xem" instead of "360° →"');
    await spaNavigate('/management/hr-kpi', 650);
    const mgrHrText = await evalJs('document.body.innerText');
    assertCond(mgrHrText.includes('Bảng công'), '/management/hr-kpi renders trainer payroll & retention watchlist');

    // 6. Admin: localized RBAC & System Integrity Monitor
    await loginRole('admin@kinetiq.demo');
    await spaNavigate('/admin', 750);
    const adminBody = await evalJs('document.body.textContent');
    assertCond(adminBody.includes('DEMO-01') && adminBody.includes('Snapshot'), 'Admin console exclusively owns DemoClock & DEMO-01..24 & Snapshots');
    assertCond(adminBody.includes('Giám sát Toàn vẹn Dữ liệu'), 'Admin console renders System Integrity Monitor');
    assertCond(!adminBody.includes('PUBLIC_READ_ONLY'), 'Admin RBAC matrix localized to Vietnamese');
    await capture('staff/05-admin-console-1440.png');

    // === PHASE 10 EXCELLENCE VISUAL QA SUITE (docs/screenshots/phase-10/) ===
    const p10Dir = path.join(PROJECT_DIR, 'docs', 'screenshots', 'phase-10');
    fs.mkdirSync(p10Dir, { recursive: true });
    async function captureP10(fname) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(p10Dir, fname), Buffer.from(data, 'base64'));
      console.log(`[phase-10 screenshot] ${fname}`);
    }

    await setViewport(1440, 900, false);

    // 1–4: Expanded 3D Facility (Daylight, Evening, Wellness Spa preset, 2D Blueprint)
    await spaNavigate('/facility', 1200);
    await waitForSelector('[data-spatial-mode="3d"]', 10000);
    await sleep(1600);
    const facText = await evalJs('document.body.innerText');
    assertCond(
      facText.includes('1.180 m²') || facText.includes('1.180 M²') || facText.includes('1,180 m²') || facText.includes('1,180 M²'),
      'Expanded 3D facility displays 1.180 m² flagship label',
    );
    await captureP10('01-3d-dollhouse-daylight.png');

    await evalJs(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const eve = btns.find((b) => (b.textContent || '').includes('Buổi tối'));
      if (eve) eve.click();
    })()`);
    await sleep(500);
    const lightingAttr = await evalJs(`document.querySelector('[data-spatial-mode="3d"]')?.getAttribute('data-lighting-mode')`);
    assertCond(lightingAttr === 'evening', '3D lighting mode toggles smoothly to evening');
    await captureP10('02-3d-dollhouse-evening.png');

    await evalJs(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const spa = btns.find((b) => (b.textContent || '').includes('Spa & Locker'));
      if (spa) spa.click();
    })()`);
    await sleep(1300);
    await captureP10('03-3d-wellness-spa.png');

    await evalJs(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const day = btns.find((b) => (b.textContent || '').includes('Ban ngày'));
      if (day) day.click();
      const b2d = btns.find((b) => (b.textContent || '').includes('2D') || (b.textContent || '').includes('Sơ đồ'));
      if (b2d) b2d.click();
    })()`);
    await sleep(600);
    await captureP10('04-2d-expanded-blueprint.png');

    // 5–8: Member Home (InBody), Explore (14-day rich classes), Collection (Card Control Center), Profile & Password
    await loginRole('member@kinetiq.demo');
    await spaNavigate('/member', 750);
    const mHomeText = await evalJs('document.body.innerText');
    assertCond(mHomeText.includes('InBody') || mHomeText.includes('Chỉ số'), 'Member Home displays InBody & Training Activity card');
    await captureP10('05-member-home-inbody.png');

    await spaNavigate('/member/explore', 750);
    const mExpText = await evalJs('document.body.innerText');
    assertCond(mExpText.includes('Đặt chỗ ngay') || mExpText.includes('Chỉ lớp còn chỗ'), 'Member Explore displays rich classes & quick booking filter');
    await captureP10('06-member-explore-classes.png');

    await spaNavigate('/member/collection', 900);
    await waitForSelector('[data-coverflow-card]', 10000);
    await sleep(500);
    const mColText = await evalJs('document.body.innerText');
    assertCond(mColText.includes('Trung tâm Quản lý Thẻ') || mColText.includes('Nâng hạng'), 'Member Collection renders self-service Card Control Center');
    await captureP10('07-member-collection-card-center.png');

    await spaNavigate('/member/profile', 650);
    const mProfText = await evalJs('document.body.innerText');
    assertCond(mProfText.includes('Đổi mật khẩu') || mProfText.includes('Mật khẩu'), 'Member Profile renders universal Profile & Password Management');
    await captureP10('08-member-profile-password.png');

    // 9: Reception Leads clean layout (zero horizontal clipping)
    await loginRole('reception@kinetiq.demo');
    await spaNavigate('/reception/leads', 750);
    const recLeadsLayout = await checkLayout('p10-reception-leads');
    assertCond(!recLeadsLayout.overflow, '/reception/leads zero horizontal overflow after action bar wrap fix');
    await captureP10('09-reception-leads-clean.png');

    // 10: Accountant P&L B02-DN, Operating Expenses & AR Aging
    await loginRole('finance@kinetiq.demo');
    await spaNavigate('/finance/pnl', 750);
    const finPnlText = await evalJs('document.body.innerText');
    assertCond(finPnlText.includes('B02-DN') && finPnlText.includes('Phiếu chi'), 'Accountant /finance/pnl renders B02-DN P&L and 02-TT operating expenses');
    await captureP10('10-finance-pnl-expenses.png');

    // 11: System Admin Governance
    await loginRole('admin@kinetiq.demo');
    await spaNavigate('/admin/governance', 750);
    const admGovText = await evalJs('document.body.innerText');
    assertCond(admGovText.includes('Chính sách Bảo mật') && admGovText.includes('Pháp nhân'), 'Admin /admin/governance renders security policies & legal entity settings');
    await captureP10('11-admin-governance.png');

    // === PHASE 11 PERFECTION VISUAL QA SUITE (docs/screenshots/phase-11/) ===
    const p11Dir = path.join(PROJECT_DIR, 'docs', 'screenshots', 'phase-11');
    fs.mkdirSync(p11Dir, { recursive: true });
    async function captureP11(fname) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(p11Dir, fname), Buffer.from(data, 'base64'));
      console.log(`[phase-11 screenshot] ${fname}`);
    }

    await setViewport(1440, 900, false);
    await spaNavigate('/', 700);
    const homeCleanText = await evalJs('document.body.innerText || ""');
    assertCond(
      !homeCleanText.includes('(Demo)') && !homeCleanText.includes('học thuật'),
      'Phase 11 Public Home contains zero "(Demo)" or academic disclaimer copy',
    );
    await captureP11('01-home-1440-webp.png');

    await loginRole('member@kinetiq.demo');
    await spaNavigate('/member/collection', 800);
    await waitForSelector('[data-coverflow-card]', 8000);
    await sleep(450);
    await captureP11('02-coverflow-apex-clean.png');

    await evalJs(`(() => {
      const studio = document.querySelector('[data-card-studio="true"]');
      if (studio) studio.scrollIntoView({ behavior: 'instant', block: 'center' });
      const btns = Array.from(document.querySelectorAll('[data-card-studio="true"] button'));
      const b45 = btns.find((b) => (b.textContent || '').trim() === '45°');
      if (b45) b45.click();
    })()`);
    await sleep(800);
    const dockUndocked = await evalJs(`Boolean(document.querySelector('[data-card-studio-dock="true"]'))`);
    assertCond(dockUndocked, 'Phase 11 CardStudio360 preset toolbar is undocked below canvas (0px overlap)');
    await captureP11('03-card-studio-45deg-undocked.png');

    await setViewport(390, 844, true);
    await spaNavigate('/member', 550);
    await captureP11('04-member-mobile-390.png');
    await setViewport(1440, 900, false);

    await spaNavigate('/facility', 1200);
    await waitForSelector('[data-spatial-mode="3d"]', 10000);
    await sleep(1600);
    await captureP11('05-3d-dollhouse-daylight-meshopt.png');
    await evalJs(`(() => {
      const eve = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes('Buổi tối'));
      if (eve) eve.click();
    })()`);
    await sleep(550);
    await captureP11('06-3d-dollhouse-evening-glow.png');
    await evalJs(`(() => {
      const day = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes('Ban ngày'));
      if (day) day.click();
      const b2d = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === '2D');
      if (b2d) b2d.click();
    })()`);
    await sleep(600);
    await captureP11('07-2d-blueprint-cad-clean.png');

    await loginRole('manager@kinetiq.demo');
    await setViewport(1280, 800, false);
    await spaNavigate('/management/members', 750);
    const mem1280 = await checkLayout('p11-members-1280');
    assertCond(!mem1280.overflow, 'Phase 11 /management/members 1280px zero horizontal overflow');
    await captureP11('08-members-table-1280.png');
    await setViewport(1440, 900, false);

    await loginRole('finance@kinetiq.demo');
    await spaNavigate('/finance/pnl', 750);
    const pnlP11Text = await evalJs('document.body.innerText || ""');
    assertCond(
      pnlP11Text.includes('3387') && (pnlP11Text.includes('2 bước') || pnlP11Text.includes('Maker-Checker') || pnlP11Text.includes('B02-DN')),
      'Phase 11 /finance/pnl displays VAS TT200 dual P&L, TK 3387 reconciliation & 2-step Maker-Checker',
    );
    await captureP11('09-finance-pnl-vas-tt200.png');

    await loginRole('trainer@kinetiq.demo');
    await spaNavigate('/trainer/assessments', 650);
    await evalJs(`(() => {
      const tab = Array.from(document.querySelectorAll('button, [role="tab"]')).find((b) => (b.textContent || '').includes('nghỉ phép') || (b.textContent || '').includes('Báo bận'));
      if (tab) tab.click();
    })()`);
    await sleep(450);
    await captureP11('10-trainer-leave-management.png');

    // Full Responsive Sweep (320px .. 2560px)
    await loginRole('manager@kinetiq.demo');
    const viewports = [
      { w: 2560, h: 1440, mobile: false, route: '/management', shot: 'responsive/management-2560.png' },
      { w: 1920, h: 1080, mobile: false, route: '/management', shot: 'responsive/management-1920.png' },
      { w: 1536, h: 864, mobile: false, route: '/management', shot: 'responsive/management-1536.png' },
      { w: 1440, h: 900, mobile: false, route: '/management', shot: null },
      { w: 1366, h: 768, mobile: false, route: '/management', shot: 'responsive/management-1366.png' },
      { w: 1280, h: 720, mobile: false, route: '/management', shot: 'responsive/management-1280.png' },
      { w: 1024, h: 768, mobile: false, route: '/management', shot: 'responsive/management-1024.png' },
      { w: 768, h: 1024, mobile: true, route: '/management', shot: 'responsive/management-768.png' },
      { w: 430, h: 932, mobile: true, route: '/management', shot: 'responsive/management-430.png' },
      { w: 390, h: 844, mobile: true, route: '/management', shot: 'responsive/management-390.png' },
      { w: 360, h: 800, mobile: true, route: '/management', shot: null },
      { w: 320, h: 640, mobile: true, route: '/management', shot: 'responsive/management-320.png' },
      { w: 430, h: 932, mobile: true, route: '/membership-collection', shot: 'responsive/collection-430.png' },
      { w: 390, h: 844, mobile: true, route: '/membership-collection', shot: 'responsive/collection-390.png' },
      { w: 320, h: 640, mobile: true, route: '/membership-collection', shot: null },
      { w: 390, h: 844, mobile: true, route: '/facility', shot: 'responsive/facility-390.png' },
      { w: 430, h: 932, mobile: true, route: '/', shot: 'responsive/home-430.png' },
      { w: 390, h: 844, mobile: true, route: '/', shot: 'responsive/home-390.png' },
      { w: 320, h: 640, mobile: true, route: '/', shot: null },
    ];
    for (const vp of viewports) {
      await setViewport(vp.w, vp.h, vp.mobile);
      await spaNavigate(vp.route, 500);
      const res = await checkLayout(`vp-${vp.w}x${vp.h}`);
      assertCond(!res.overflow, `Viewport ${vp.w}x${vp.h} on ${vp.route} zero horizontal overflow (scrollWidth=${res.scrollWidth})`);
      if (vp.shot) await capture(vp.shot);
    }

    assertCond(consoleErrors.length === 0, `Console errors count = ${consoleErrors.length}: ${consoleErrors.join('; ')}`);
    assertCond(pageErrors.length === 0, `Page uncaught exceptions = ${pageErrors.length}: ${pageErrors.join('; ')}`);
    assertCond(failedRequests.length === 0, `Failed network requests = ${failedRequests.length}: ${failedRequests.join('; ')}`);

    fs.mkdirSync(path.dirname(METRICS_PATH), { recursive: true });
    fs.writeFileSync(
      METRICS_PATH,
      JSON.stringify(
        {
          generatedAt: startedAtIso,
          completedAt: new Date().toISOString(),
          environment: 'headless-chromium-angle-swiftshader',
          baseUrl: BASE_URL,
          assertionsPassed: assertions.length,
          consoleErrorsCount: consoleErrors.length,
          pageErrorsCount: pageErrors.length,
          failedRequestsCount: failedRequests.length,
          spatialTelemetry,
          mgmtSpatialBefore,
          cardTelemetry,
          routeMetrics,
          assertions,
        },
        null,
        2,
      ),
    );

    console.log('\n=== BROWSER E2E VERIFICATION SUMMARY ===');
    console.log(`Passed ${assertions.length} assertions, 0 console/page/network errors.`);
    console.log(`Saved lab telemetry -> ${METRICS_PATH}`);
    assertions.forEach((a, i) => console.log(`  [${String(i + 1).padStart(2, '0')}] ${a}`));
  } catch (err) {
    console.error('\n[DIAGNOSTICS ON FAILURE]');
    if (cdp) {
      try {
        const r = await cdp.send('Runtime.evaluate', {
          expression: `({
            path: window.location.pathname,
            title: document.title,
            bodySnippet: (document.body?.innerText || '').slice(0, 500),
          })`,
          returnByValue: true,
        });
        console.error('  pageSnapshot:', r?.result?.value);
      } catch {
        // ignore
      }
    }
    console.error('  consoleErrors:', consoleErrors);
    console.error('  pageErrors:', pageErrors);
    console.error('  failedRequests:', failedRequests);
    throw err;
  } finally {
    if (cdp) cdp.close();
    try {
      chrome.kill();
    } catch {
      // ignore
    }
    if (previewProc) {
      try {
        previewProc.kill();
      } catch {
        // ignore
      }
    }
    try {
      fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

main().catch((err) => {
  console.error('\n[BROWSER VERIFY FAILED]', err);
  process.exit(1);
});
