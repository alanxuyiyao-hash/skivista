// 雪瞰 · 竖版封面背景（3:4，无 UI）
//
//   node scripts/capture-cover.cjs                 按 SHOTS 全部截
//   SCALE=1 node scripts/capture-cover.cjs         低清试拍（810x1080）
//   ONLY=名字 node scripts/capture-cover.cjs       只截某一张
//
// 前提：本机 http://127.0.0.1:5173 已在运行 dev server。
// 参数：s=沿 E1 白虎的距离(m)，look=偏航,俯仰（弧度，负值往下看），fov=竖直视角。
const pp = require(process.env.PUPPETEER || '/private/tmp/ski-uitest/node_modules/puppeteer-core');
const fs = require('fs'), os = require('os'), path = require('path');

const base = process.env.BASE || 'http://127.0.0.1:5173';
const out = process.env.OUT || path.resolve(__dirname, '../docs/封面_竖版背景');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const scale = Number(process.env.SCALE || 2);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const SHOTS = JSON.parse(process.env.SHOTS_JSON || 'null') || [
  { name: 'A1_175m_平视', s: 175, look: '0,-0.12', fov: 62 },
  { name: 'A2_175m_下压', s: 175, look: '0,-0.25', fov: 62 },
  { name: 'A3_185m_深压', s: 185, look: '0,-0.35', fov: 66 },
];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await pp.launch({
    executablePath: chrome, headless: true,
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'skivista-cover-')),
    args: ['--ignore-gpu-blocklist', '--hide-scrollbars', '--disable-features=Prerender2',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 810, height: 1080, deviceScaleFactor: scale });
    for (const sh of SHOTS) {
      if (process.env.ONLY && sh.name !== process.env.ONLY) continue;
      const [vw, vh] = sh.view || [810, 1080];
      await page.setViewport({ width: vw, height: vh, deviceScaleFactor: scale });
      const q = sh.url ? sh.url : '?' + new URLSearchParams({ style: 'real', preview: '1', trail: sh.trail || 'e1', s: String(sh.s), play: '0',
        eye: '1.7', bare: '1', hud: '0', look: sh.look, fov: String(sh.fov) });
      await page.goto(`${base}/validate.html${q}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__sv && window.__sv.state().realReady && !document.getElementById('loading'),
        { timeout: 90000, polling: 200 });
      if (sh.side) {
        // 站到坡上 → 暂停 → 侧面看坡（与 capture-vista 的 15_侧面看坡 同一路径）
        await page.waitForFunction(() => performance.getEntriesByName('relief:shown').length, { timeout: 60000, polling: 100 });
        await page.evaluate(d => {
          document.querySelector('#reliefChoices [data-route="e1"]').click();
          const r = document.getElementById('reliefRange'); r.value = d; r.dispatchEvent(new Event('input'));
          document.getElementById('reliefGo').click();
        }, sh.s);
        await page.waitForFunction(() => document.body.classList.contains('relief-skiing'), { timeout: 60000, polling: 100 });
        await sleep(900); await page.evaluate(() => document.getElementById('playBtn').click()); await sleep(500);
        await page.evaluate(() => document.getElementById('sideView').click()); await sleep(2600);
        await page.evaluate(() => document.body.classList.add('bare'));
      }
      if (sh.sun) await page.evaluate(([az, el]) => {
        const a = document.getElementById('sunAz'), e = document.getElementById('sunEl');
        a.value = az; e.value = el; a.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('input'));
      }, sh.sun);
      if (sh.clean) await page.addStyleTag({ content:
        '#labels,#compass,#slopeReadout,#slopeAnchor,#slopePin,[id^="slope"][class*="pin"],.slope-pin,.slope-readout{display:none!important}' });
      await sleep(2500);
      const st = await page.evaluate(() => { const s = window.__sv.state(); return { s: s.s, look: s.look, fov: s.fov }; });
      const file = path.join(out, `${sh.name}.png`);
      await page.screenshot({ path: file });
      console.log(sh.name, JSON.stringify(st), '→', file);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
