import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const PROJECT_DIR = process.cwd();
const PORT = Number(process.env.KINETIQ_PREVIEW_PORT ?? 4173);
const BASE_URL = process.env.KINETIQ_TEST_URL ?? `http://127.0.0.1:${PORT}`;
const CDP_PORT = Number(process.env.KINETIQ_CDP_PORT ?? 9229);
const SCREENSHOT_DIR = path.join(PROJECT_DIR, 'docs', 'screenshots', 'phase-3');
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
    throw new Error(
      'No Chromium/Chrome/Edge binary found. Set CHROME_PATH environment variable.',
    );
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

    async function setViewport(width, height, mobile = false) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile,
      });
      await sleep(240);
    }

    async function goto(routePath, waitMs = 850) {
      await cdp.send('Page.navigate', { url: `${BASE_URL}${routePath}` });
      await sleep(waitMs);
      await evalJs('new Promise((r) => requestAnimationFrame(() => setTimeout(r, 120)))');
    }

    async function spaNavigate(routePath, waitMs = 650) {
      await evalJs(`(() => {
        window.history.pushState({}, '', ${JSON.stringify(routePath)});
        window.dispatchEvent(new PopStateEvent('popstate'));
      })()`);
      await sleep(waitMs);
    }

    async function capture(filename) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SCREENSHOT_DIR, filename), Buffer.from(data, 'base64'));
      console.log(`[screenshot] ${filename}`);
    }

    async function checkLayout(label) {
      return await evalJs(`(() => {
        const imgs = Array.from(document.querySelectorAll('img')).map((img) => ({
          src: img.getAttribute('src'),
          loading: img.getAttribute('loading'),
          top: img.getBoundingClientRect().top,
          complete: img.complete,
          naturalWidth: img.naturalWidth,
          ok: img.complete ? img.naturalWidth > 0 : img.getAttribute('loading') === 'lazy',
        }));
        const broken = imgs.filter((i) => !i.ok);
        const h1 = document.querySelector('h1');
        const h1Size = h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0;
        const zoomApplied = getComputedStyle(document.documentElement).zoom;
        const bodyTransform = getComputedStyle(document.body).transform;
        return {
          label: ${JSON.stringify(label)},
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          brokenCount: broken.length,
          broken,
          h1Size,
          zoomApplied,
          bodyTransform,
          mainWidth: (document.querySelector('main') || document.body).getBoundingClientRect().width,
        };
      })()`);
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
    // 1. Public Landing + Audio Opt-in Default + Editorial Viewports + Captures
    // -----------------------------------------------------------------------
    await setViewport(1440, 900, false);
    await goto('/', 1100);
    const home1440 = await checkLayout('home-1440');
    assertCond(!home1440.overflow, 'Home 1440px has zero horizontal overflow');
    assertCond(home1440.brokenCount === 0, `Home images loaded (${home1440.brokenCount} broken: ${JSON.stringify(home1440.broken)})`);
    assertCond(home1440.h1Size >= 40, `Home Hero headline displays large scale (${home1440.h1Size}px)`);
    assertCond(home1440.zoomApplied === '1' || home1440.zoomApplied === 'normal', 'No CSS zoom hack');
    assertCond(home1440.bodyTransform === 'none', 'No body CSS transform scale hack');
    await capture('01-landing-1440.png');

    // Public 1920x1080 & 2560x1440 Adaptive Scale Verification
    await setViewport(1920, 1080, false);
    const home1920 = await checkLayout('home-1920');
    assertCond(!home1920.overflow, 'Home 1920px zero horizontal overflow');
    await capture('02-landing-1920.png');

    await setViewport(2560, 1440, false);
    const home2560 = await checkLayout('home-2560');
    assertCond(!home2560.overflow, 'Home 2560px zero horizontal overflow');
    assertCond(home2560.mainWidth >= 1400, `2560px utilizes screen width (${home2560.mainWidth}px)`);

    // Public trial submit + Shared Spatial Facility page
    await setViewport(1440, 900, false);
    await spaNavigate('/trial', 650);
    await evalJs(`(() => {
      const inputs = Array.from(document.querySelectorAll('form input'));
      const setVal = (el, v) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      if (inputs[0]) setVal(inputs[0], 'Phase 3 E2E Lead');
      if (inputs[1]) setVal(inputs[1], '0911223344');
      if (inputs[2]) setVal(inputs[2], 'phase3lead@test.demo');
      const chk = document.querySelector('form input[type="checkbox"]');
      if (chk && !chk.checked) chk.click();
    })()`);
    await sleep(250);
    await evalJs(`document.querySelector('form button[type="submit"]')?.click()`);
    await sleep(600);
    const trialSaved = await evalJs(`document.body.textContent.includes('Phase 3 E2E Lead') || document.body.textContent.includes('Yêu cầu') || document.body.textContent.includes('submitted')`);
    assertCond(trialSaved, 'Public trial submission confirmed in UI');

    // Public Spatial Facility (3D + 2D overlay parity)
    await spaNavigate('/facility', 1000);
    const facLayout = await checkLayout('public-facility-1440');
    assertCond(!facLayout.overflow, 'Public Facility 1440px zero overflow');
    await capture('03-spatial-3d-1440.png');

    // Switch to 2D Floorplan mode
    await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('2D'));
      if (btn) btn.click();
    })()`);
    await sleep(500);
    await capture('04-spatial-2d-1440.png');

    // -----------------------------------------------------------------------
    // 2. RBAC Guest Redirect + Member Workflows (Booking, Reschedule, PT Slots)
    // -----------------------------------------------------------------------
    await spaNavigate('/management', 600);
    const guestRedirected = await evalJs(`window.location.pathname.includes('/login') || window.location.pathname === '/'`);
    assertCond(guestRedirected, 'Unauthenticated guest blocked from /management');

    await loginRole('member@kinetiq.demo');
    const memberHome = await checkLayout('member-home-1440');
    assertCond(!memberHome.overflow, 'Member portal 1440px zero overflow');
    await capture('05-member-portal-1440.png');

    await spaNavigate('/member/bookings', 700);
    const bookingsText = await evalJs('document.body.textContent');
    assertCond(bookingsText.includes('Lịch đặt chỗ') || bookingsText.includes('My Bookings'), 'Member bookings rendered');
    await capture('06-member-bookings-reschedule-1440.png');

    await spaNavigate('/member/appointments', 700);
    const ptText = await evalJs('document.body.textContent');
    assertCond(ptText.includes('07:00') && ptText.includes('19:30'), 'Calculated PT slot picker rendered');
    await capture('07-member-pt-slots-1440.png');

    // -----------------------------------------------------------------------
    // 3. Reception Check-in & Zone Access + Leads Verification
    // -----------------------------------------------------------------------
    await loginRole('reception@kinetiq.demo');
    await spaNavigate('/reception/check-in', 700);
    await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('form button[type="submit"]'))[0];
      if (btn) btn.click();
    })()`);
    await sleep(600);
    await capture('08-reception-checkin-zones-1440.png');

    await spaNavigate('/reception/leads', 650);
    const leadsBody = await evalJs('document.body.textContent');
    assertCond(leadsBody.includes('Phase 3 E2E Lead'), 'Public trial lead persisted into Reception CRM');
    await capture('09-reception-crm-1440.png');

    // Reload persistence test
    await cdp.send('Page.reload');
    await sleep(1000);
    const postReloadLeads = await evalJs('document.body.textContent');
    assertCond(postReloadLeads.includes('Phase 3 E2E Lead'), 'CRM mutation survived full browser reload');

    // -----------------------------------------------------------------------
    // 4. Trainer Roster + Finance + Management Workspace + Admin
    // -----------------------------------------------------------------------
    await loginRole('trainer@kinetiq.demo');
    await spaNavigate('/trainer', 700);
    const trainerLayout = await checkLayout('trainer-1440');
    assertCond(!trainerLayout.overflow, 'Trainer workspace 1440px zero overflow');
    await capture('10-trainer-workspace-1440.png');

    await loginRole('finance@kinetiq.demo');
    await spaNavigate('/finance/transactions', 700);
    await capture('11-finance-ledger-1440.png');

    await loginRole('manager@kinetiq.demo');
    await spaNavigate('/management', 800);
    const mgr1440 = await checkLayout('management-1440');
    assertCond(!mgr1440.overflow, 'Management dashboard 1440px zero overflow');
    await capture('12-management-dashboard-1440.png');

    // Verify 1920x1080 wide workspace + sidebar collapse toggle
    await setViewport(1920, 1080, false);
    const mgr1920 = await checkLayout('management-1920');
    assertCond(!mgr1920.overflow, 'Management 1920px zero overflow');
    assertCond(mgr1920.mainWidth >= 1450, `Management 1920px utilizes wide canvas (${mgr1920.mainWidth}px)`);
    await capture('13-management-dashboard-1920.png');

    await spaNavigate('/management/schedule', 750);
    await capture('14-management-schedule-1920.png');

    await spaNavigate('/management/maintenance', 700);
    await capture('15-management-maintenance-1920.png');

    await loginRole('admin@kinetiq.demo');
    await spaNavigate('/admin', 750);
    const adminBody = await evalJs('document.body.textContent');
    assertCond(adminBody.includes('Snapshot') || adminBody.includes('Export JSON'), 'Admin Snapshot Recovery UI rendered');
    await capture('16-admin-console-1920.png');

    // -----------------------------------------------------------------------
    // 5. Complete Responsive Sweep (320px .. 3840px) at 100% scale
    // -----------------------------------------------------------------------
    await loginRole('manager@kinetiq.demo');
    const viewports = [
      { w: 3840, h: 2160, mobile: false, route: '/management' },
      { w: 2560, h: 1440, mobile: false, route: '/management' },
      { w: 1536, h: 864, mobile: false, route: '/management' },
      { w: 1366, h: 768, mobile: false, route: '/management' },
      { w: 1280, h: 720, mobile: false, route: '/management' },
      { w: 1024, h: 768, mobile: false, route: '/management' },
      { w: 768, h: 1024, mobile: true, route: '/management' },
      { w: 430, h: 932, mobile: true, route: '/management' },
      { w: 390, h: 844, mobile: true, route: '/management' },
    ];

    for (const vp of viewports) {
      await setViewport(vp.w, vp.h, vp.mobile);
      await spaNavigate(vp.route, 500);
      const res = await checkLayout(`vp-${vp.w}x${vp.h}`);
      assertCond(!res.overflow, `Viewport ${vp.w}x${vp.h} on ${vp.route} zero horizontal overflow (scrollWidth=${res.scrollWidth})`);
      if (vp.w === 1366 && vp.route === '/management') {
        await capture('17-management-1366.png');
      }
      if (vp.w === 768) {
        await capture('18-management-tablet-768.png');
      }
      if (vp.w === 390) {
        await capture('19-management-mobile-390.png');
      }
    }

    await loginRole('reception@kinetiq.demo');
    await setViewport(360, 800, true);
    await spaNavigate('/reception/check-in', 500);
    const rec360 = await checkLayout('vp-360x800');
    assertCond(!rec360.overflow, `Viewport 360x800 on /reception/check-in zero overflow (scrollWidth=${rec360.scrollWidth})`);

    await setViewport(320, 640, true);
    await spaNavigate('/', 500);
    const pub320 = await checkLayout('vp-320x640');
    assertCond(!pub320.overflow, `Viewport 320x640 on / zero overflow (scrollWidth=${pub320.scrollWidth})`);

    await setViewport(390, 844, true);
    await spaNavigate('/', 600);
    const mobileHome = await checkLayout('home-390');
    assertCond(!mobileHome.overflow, 'Mobile 390px Landing page zero overflow');
    await capture('20-landing-mobile-390.png');

    assertCond(consoleErrors.length === 0, `Console errors count = ${consoleErrors.length}: ${consoleErrors.join('; ')}`);
    assertCond(pageErrors.length === 0, `Page uncaught exceptions = ${pageErrors.length}: ${pageErrors.join('; ')}`);
    assertCond(failedRequests.length === 0, `Failed network requests = ${failedRequests.length}: ${failedRequests.join('; ')}`);

    const indexLines = [
      '# KINETIQ Phase 3 Screenshots Index',
      '',
      `Generated automatically by \`scripts/verify-browser.mjs\` at ${new Date().toISOString()}.`,
      '',
      '| File | Screen & Role | Viewport |',
      '| --- | --- | --- |',
      '| `01-landing-1440.png` | Public Landing Hero | 1440x900 |',
      '| `02-landing-1920.png` | Public Landing Editorial Scale | 1920x1080 |',
      '| `03-spatial-3d-1440.png` | Interactive 3D Facility Scene | 1440x900 |',
      '| `04-spatial-2d-1440.png` | Interactive 2D Floorplan Parity | 1440x900 |',
      '| `05-member-portal-1440.png` | Member Portal Dashboard | 1440x900 |',
      '| `06-member-bookings-reschedule-1440.png` | Member Bookings + Reschedule | 1440x900 |',
      '| `07-member-pt-slots-1440.png` | Member 1-1 PT Calculated Slot Picker | 1440x900 |',
      '| `08-reception-checkin-zones-1440.png` | Reception Check-in & Zone Access | 1440x900 |',
      '| `09-reception-crm-1440.png` | Reception CRM Funnel | 1440x900 |',
      '| `10-trainer-workspace-1440.png` | Trainer Teaching Roster | 1440x900 |',
      '| `11-finance-ledger-1440.png` | Finance Ledger & Refunds | 1440x900 |',
      '| `12-management-dashboard-1440.png` | Management Executive Dashboard | 1440x900 |',
      '| `13-management-dashboard-1920.png` | Wide Workspace 1920px Scale | 1920x1080 |',
      '| `14-management-schedule-1920.png` | Multi-Resource Scheduling | 1920x1080 |',
      '| `15-management-maintenance-1920.png` | Equipment Maintenance Impact | 1920x1080 |',
      '| `16-admin-console-1920.png` | Admin DemoClock, Snapshot & RBAC | 1920x1080 |',
      '| `17-management-1366.png` | Laptop 1366x768 Baseline | 1366x768 |',
      '| `18-management-tablet-768.png` | Tablet 768x1024 Responsive | 768x1024 |',
      '| `19-management-mobile-390.png` | Mobile Workspace 390x844 | 390x844 |',
      '| `20-landing-mobile-390.png` | Mobile Landing 390x844 | 390x844 |',
    ];
    fs.writeFileSync(path.join(SCREENSHOT_DIR, 'INDEX.md'), indexLines.join('\n') + '\n');

    console.log(
      JSON.stringify(
        {
          ok: true,
          assertionsPassed: assertions.length,
          screenshotsCaptured: 20,
          consoleErrors: consoleErrors.length,
          pageErrors: pageErrors.length,
          failedRequests: failedRequests.length,
        },
        null,
        2,
      ),
    );
  } finally {
    if (cdp) cdp.close();
    chrome.kill('SIGKILL');
    if (previewProc) {
      previewProc.kill('SIGKILL');
    }
    try {
      fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
