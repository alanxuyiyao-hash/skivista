// 雪瞰整站 · 原尺寸实机截图（电脑横屏 + 手机）+ 首尾连贯的原速横屏实录
//
//   node scripts/capture-vista.cjs            全部
//   node scripts/capture-vista.cjs shots      只拍截图
//   node scripts/capture-vista.cjs clip       只录实录
//
// 前提：本机 http://127.0.0.1:5173 已在运行 `npm run dev`，并装有 ffmpeg。
// puppeteer-core 默认取 /private/tmp/ski-uitest 那份（与 perf.cjs 相同），也可用 PUPPETEER=… 指定。
// 输出：docs/视觉改版_坡肩选道_20261119/整站原尺寸/{桌面,手机}/*.png 与 雪瞰_整站_首页到坡上再回全国_原速.mp4
const pp = require(process.env.PUPPETEER || '/private/tmp/ski-uitest/node_modules/puppeteer-core');
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');

const base = process.env.BASE || 'http://127.0.0.1:5173';
const out = process.env.OUT || path.resolve(__dirname, '../docs/视觉改版_坡肩选道_20261119/整站原尺寸');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const only = process.argv[2];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = (page, fn, timeout = 60000, arg) => page.waitForFunction(fn, { timeout, polling: 50 }, arg);
const homeReady = () => document.querySelector('#censusCount')?.textContent === '457';
const reliefReady = () => performance.getEntriesByName('relief:shown').length && !document.getElementById('loading');
const skiing = () => document.body.classList.contains('relief-skiing');

async function click(page, sel) { await page.evaluate(s => document.querySelector(s).click(), sel); }
async function glide(page, sel, steps = 16) {
  const box = await (await page.waitForSelector(sel, { visible: true, timeout: 12000 })).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps }); await sleep(220);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
async function standOn(page, trail, s) {
  await page.goto(base + '/validate.html?style=real&trail=e1&relief=1', { waitUntil: 'load' });
  await until(page, reliefReady);
  await page.evaluate((k, d) => {
    document.querySelector('#reliefChoices [data-route="' + k + '"]').click();
    const r = document.getElementById('reliefRange'); r.value = d; r.dispatchEvent(new Event('input'));
    document.getElementById('reliefGo').click();
  }, trail, s);
  await until(page, skiing); await sleep(900);
  await click(page, '#playBtn'); await sleep(500);
}

// Each shot: name, how to get there. Same order as the walkthrough.
const SHOTS = [
  ['00_封面光扫_进场', async p => { await p.goto(base + '/', { waitUntil: 'domcontentloaded' }); await until(p, () => document.querySelector('#heroArt.hooking')); await sleep(1150); }],
  ['01_全国首页_山岳封面', async p => { await p.goto(base + '/', { waitUntil: 'networkidle0' }); await until(p, homeReady); await sleep(1600); }],
  ['02_全国群岛', async p => { await p.goto(base + '/?view=collection', { waitUntil: 'networkidle0' }); await until(p, homeReady); await sleep(2200); }],
  ['03_目的地索引_东北', async p => { await p.goto(base + '/', { waitUntil: 'networkidle0' }); await until(p, homeReady); await click(p, '#openIndex'); await sleep(500); await click(p, '#indexAreas [data-area="东北"]'); await sleep(700); }],
  ['04_目的地索引_空结果', async p => { await p.evaluate(() => { const s = document.getElementById('islandSearch'); s.value = '麦里雪山'; s.dispatchEvent(new Event('input')); }); await sleep(600); }],
  ['05_雪场档案_万龙', async p => { await p.goto(base + '/?island=wanlong#details', { waitUntil: 'networkidle0' }); await sleep(2500); }],
  ['06_雪场档案_资料待补', async p => { await p.goto(base + '/?island=sijiliuyuan#details', { waitUntil: 'networkidle0' }); await sleep(2500); }],
  ['07_长白山选道_白虎', async p => { await p.goto(base + '/validate.html?style=real&trail=e1&relief=1', { waitUntil: 'load' }); await until(p, () => performance.getEntriesByName('relief:warm').length && !document.getElementById('loading')); await sleep(900); }],
  ['08_长白山选道_小绅士', async p => { await click(p, '#reliefChoices [data-route="f2"]'); await sleep(1600); }],
  ['09_雪道册', async p => { await click(p, '#reliefIndex'); await sleep(700); }],
  ['10_沿线鸟瞰_绅士F1', async p => { await p.evaluate(() => [...document.querySelectorAll('#reliefRows button.register-row')].find(b => b.textContent.includes('F1')).click()); await sleep(2600); }],
  ['11_长白山全景', async p => { await p.goto(base + '/validate.html?style=real', { waitUntil: 'load' }); await sleep(7000); }],
  ['12_雪道手册', async p => { await click(p, '#dockPanel'); await sleep(900); }],
  ['13_白虎第一人称_349米', async p => { await standOn(p, 'e1', 349); }],
  ['14_第一人称_路线工具', async p => { await click(p, '#skiTools'); await sleep(700); }],
  ['15_侧面看坡', async p => { await click(p, '#sideView'); await sleep(2600); }],
  ['16_小绅士第一人称_380米', async p => { await standOn(p, 'f2', 380); }],
  ['17_同段比坡_380米', async p => { await p.goto(base + '/validate.html?style=real&duo=1&s=380', { waitUntil: 'load' }); await sleep(7000); }],
  ['18_练习场魔毯', async p => { await p.goto(base + '/validate.html?style=real&practice=1', { waitUntil: 'load' }); await sleep(7000); }],
  ['19_白虎索吊椅', async p => { await p.goto(base + '/validate.html?style=real&chair=1', { waitUntil: 'load' }); await sleep(8000); }],
  ['20_坡度热力', async p => { await p.goto(base + '/validate.html?style=real&trail=e1&relief=1', { waitUntil: 'load' }); await until(p, () => performance.getEntriesByName('relief:warm').length); await sleep(600); await click(p, '#reliefHeat'); await sleep(3000); }],
  ['21_索道站联网', async p => { await click(p, '#reliefHeat'); await sleep(900); await p.evaluate(() => [...document.querySelectorAll('.station-tag')].find(e => e.textContent.includes('白虎')).click()); await sleep(3000); }],
  ['22_低空飞行', async p => { await p.keyboard.press('Escape'); await sleep(400); await click(p, '#reliefDrone'); await sleep(5200); }],
  ['23_成绩单', async p => { await p.goto(base + '/validate.html?style=real&trail=e1&relief=1', { waitUntil: 'load' }); await until(p, () => performance.getEntriesByName('relief:warm').length); await sleep(400);
    await p.evaluate(() => { const r = document.getElementById('reliefRange'); r.value = 720; r.dispatchEvent(new Event('input')); document.getElementById('reliefGo').click(); });
    await until(p, skiing); await p.evaluate(() => { const s = document.getElementById('speedSel'); s.value = '4'; s.dispatchEvent(new Event('change')); });
    await until(p, () => !document.getElementById('runCard').hidden); await sleep(2200); }],
];
SHOTS.push(['24_落坡_雪面大字', async p => { await p.goto(base + '/validate.html?style=real&trail=e1&relief=1', { waitUntil: 'load' }); await until(p, () => performance.getEntriesByName('relief:warm').length && !document.getElementById('loading')); await sleep(600);
  await p.evaluate(() => document.getElementById('reliefGo').click()); await until(p, () => performance.getEntriesByName('relief:blend').length); await sleep(1250); }],
  ['25_夜滑', async p => { await p.goto(base + '/validate.html?style=real', { waitUntil: 'load' }); await sleep(7000); await click(p, '#nightBtn'); await sleep(2600); }]);
const PHONE = ['01_全国首页_山岳封面', '03_目的地索引_东北', '07_长白山选道_白虎', '11_长白山全景', '13_白虎第一人称_349米', '17_同段比坡_380米', '20_坡度热力', '23_成绩单'];

async function shots(browser) {
  for (const [dir, view, list] of [
    ['桌面', { width: 1920, height: 1080, deviceScaleFactor: 1 }, SHOTS],
    ['手机', { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, SHOTS.filter(([n]) => PHONE.includes(n) || ['04_目的地索引_空结果'].includes(n))],
    ['平板竖屏', { width: 768, height: 1024, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, SHOTS.filter(([n]) => PHONE.includes(n) || ['04_目的地索引_空结果'].includes(n))],
    ['平板横屏', { width: 1024, height: 768, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, SHOTS.filter(([n]) => PHONE.includes(n) || ['04_目的地索引_空结果'].includes(n))],
  ].filter(([dir]) => !process.env.ONLY || process.env.ONLY.split(',').includes(dir))) {
    const page = await browser.newPage(); await page.setViewport(view);
    fs.mkdirSync(path.join(out, dir), { recursive: true });
    for (const [name, go] of list) {
      try {
        await go(page); await page.mouse.move(2, view.height - 2);
        await page.evaluate(() => { const c = document.getElementById('fxCursor'); if (c) c.style.display = 'none'; });   // stills show the page, not the pointer
        if (dir !== '桌面' && !PHONE.includes(name)) continue;
        await page.screenshot({ path: path.join(out, dir, name + '.png') });
        console.log('✓', dir, name);
      } catch (e) { console.warn('✗', dir, name, e.message.split('\n')[0]); }
    }
    await page.close();
  }
}

async function clip(browser) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  await page.goto('about:blank');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skivista-rec-')), frames = [];
  const cdp = await page.createCDPSession();
  cdp.on('Page.screencastFrame', f => {
    const file = path.join(dir, String(frames.length).padStart(5, '0') + '.jpg');
    fs.writeFileSync(file, Buffer.from(f.data, 'base64')); frames.push([file, f.metadata.timestamp]);
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  const cast = () => cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 }).catch(() => {});
  page.on('framenavigated', fr => { if (fr === page.mainFrame()) cast(); });
  await cast();
  // Open on the arrival hook: record from the first frame of the homepage (dark island, light sweep).
  await page.mouse.move(4, 4);
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' }); const keepFrom = Math.max(0, frames.length - 1);
  await until(page, homeReady); await sleep(1400);

  // 全国：数字滚动、拼音乱码 → 手里转雪岛 → 换目的地 → 圆形索引飞入 → 鱼眼 → 东北 → 冲进长白山
  await sleep(1900);
  await page.mouse.move(1180, 380, { steps: 24 }); await sleep(500);
  await page.mouse.move(1500, 300, { steps: 30 }); await sleep(500);
  await page.mouse.move(1250, 560, { steps: 30 }); await sleep(600);
  await glide(page, '#nextPlace', 18); await sleep(1600);
  await glide(page, '#prevPlace', 10); await sleep(1500);
  await glide(page, '#openIndex'); await page.waitForSelector('#indexDial', { visible: true }); await sleep(1300);
  const dial = await (await page.$('#indexDial')).boundingBox();
  for (const [u, v] of [[.75, .25], [.85, .55], [.5, .85], [.18, .55]]) await page.mouse.move(dial.x + dial.width * u, dial.y + dial.height * v, { steps: 22 });
  // Spin the dial by hand and let it coast.
  { const cx = dial.x + dial.width / 2, cy = dial.y + dial.height * 192 / 400, R = dial.width * .4;
    await page.mouse.move(cx + R * Math.cos(-.5), cy + R * Math.sin(-.5), { steps: 10 }); await page.mouse.down();
    for (let i = 1; i <= 14; i++) { const a = -.5 + i * .075; await page.mouse.move(cx + R * Math.cos(a), cy + R * Math.sin(a)); await sleep(16); }
    await page.mouse.up(); await sleep(1700); }
  await sleep(300);
  await glide(page, '#indexAreas [data-area="东北"]', 12); await sleep(1500);
  // Pick the resort from the region's list, then dive in from the cover.
  await glide(page, '.index-row[data-prime]', 14); await sleep(1300);
  await page.mouse.move(1180, 420, { steps: 18 }); await sleep(500);
  await glide(page, '#venueAction', 16);
  // 雪场：白场落定 → 翻牌换道、红线画出 → 拖剖面 → 站到坡上（雪雾 + 定格）
  await until(page, () => location.pathname === '/validate.html' && performance.getEntriesByName('relief:shown').length && !document.getElementById('loading'));
  await sleep(1500);
  // 看坡三连：坡度热力从山顶扫下 → 点亮白虎索上站 → 沿白虎低空飞一遍
  await glide(page, '#reliefHeat', 14); await sleep(3200);
  await glide(page, '#reliefHeat', 6); await sleep(900);
  const station = await page.evaluateHandle(() => [...document.querySelectorAll('.station-tag')].find(e => e.textContent.includes('白虎')));
  { const sb = await station.boundingBox(); await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2, { steps: 16 }); await sleep(200); await page.mouse.click(sb.x + sb.width / 2, sb.y + sb.height / 2); }
  await sleep(3400);
  await page.keyboard.press('Escape'); await sleep(500);
  await glide(page, '#reliefDrone', 14); await page.mouse.move(1900, 540, { steps: 8 });
  await until(page, () => !document.getElementById('droneHud').hidden); await until(page, () => document.getElementById('droneHud').hidden, 60000); await sleep(1200);
  await glide(page, '#reliefChoices [data-route="f2"]', 14); await sleep(1900);
  await glide(page, '#reliefChoices [data-route="e1"]', 10); await sleep(1700);
  const pb = await (await page.$('.relief-profile')).boundingBox();
  await page.mouse.move(pb.x + pb.width * .2, pb.y + pb.height * .6, { steps: 12 });
  await page.mouse.down(); await page.mouse.move(pb.x + pb.width * .4, pb.y + pb.height * .6, { steps: 18 }); await page.mouse.up();
  await sleep(1000);
  await glide(page, '#reliefGo');
  // 坡上：滑行 → 暂停定格 → 侧面看坡 → 回到坡上 → 继续
  await until(page, skiing); await page.mouse.move(1900, 540, { steps: 6 });
  await sleep(5000);
  await glide(page, '#playBtn', 10); await sleep(1700);
  await glide(page, '#sideView', 10); await sleep(3200);
  await glide(page, '#slopeAnchor', 10); await sleep(2600);
  await glide(page, '#playBtn', 8); await page.mouse.move(1900, 540, { steps: 6 });
  // 加速滑到底 → 成绩单 → 回到选道 → 全景 → 全国
  await page.evaluate(() => { const s = document.getElementById('speedSel'); s.value = '4'; s.dispatchEvent(new Event('change')); });
  await until(page, () => !document.getElementById('runCard').hidden, 90000); await sleep(3200);
  await glide(page, '#rcPick', 14);
  await until(page, () => !document.getElementById('reliefPanel').hidden && performance.getEntriesByName('relief:shown').length > 0); await sleep(1800);
  await glide(page, '#reliefBack', 14); await sleep(3200);
  await glide(page, '.vtop-actions a[href="/"]', 14);
  await until(page, homeReady); await sleep(2600);
  await cdp.send('Page.stopScreencast').catch(() => {}); await sleep(300);

  const list = path.join(dir, 'list.txt'), lines = [];
  frames.splice(0, keepFrom);
  frames.forEach(([file, t], i) => { const next = frames[i + 1]?.[1] ?? t + .5; lines.push(`file '${file}'`, `duration ${Math.max(.001, next - t).toFixed(4)}`); });
  lines.push(`file '${frames.at(-1)[0]}'`); fs.writeFileSync(list, lines.join('\n'));
  fs.mkdirSync(out, { recursive: true });
  const video = path.join(out, '雪瞰_整站_首页到坡上再回全国_原速.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', 'fps=30,scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,format=yuv420p',
    '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-movflags', '+faststart', video]);
  console.log(`✓ 实录 ${frames.length} 帧 · ${(frames.at(-1)[1] - frames[0][1]).toFixed(1)} 秒 → ${video}`);
  await page.close();
}

(async () => {
  const browser = await pp.launch({
    // Headless: a headful window larger than the emulated viewport makes CDP screencast frames
    // drop fixed overlays (the on-slope readout); headless still renders through ANGLE Metal.
    executablePath: chrome, headless: true,
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'skivista-chrome-')),
    // Prerender activation swaps the page target and would end the screencast mid-clip.
    args: ['--ignore-gpu-blocklist', '--hide-scrollbars', '--disable-features=Prerender2',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  });
  try {
    const gpu = (await (await browser.target().createCDPSession()).send('SystemInfo.getInfo')).gpu;
    console.log('GPU', gpu.auxAttributes?.glRenderer || gpu.devices?.[0]?.deviceString);
    if (only !== 'clip') await shots(browser);
    if (only !== 'shots') await clip(browser);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
