/* 剧情对话表现视觉 E2E（方向D）
 * 验证：注入存档解锁第 11 章 → 阅读时显示 NPC 立绘 + 场景背景 + 逐句淡入 → 截图。
 * 依赖：5180 + 3001。运行：node docs/_visual_story_dialog.js */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); }

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '剧情对话视觉' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(300);
  const en = await page.$$('.bigbtn.primary'); if (en.length) await en[en.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 14; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
  await sleep(200);
  await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }

  // 注入前置 flag 解锁第 11 章
  const injected = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json());
    const data = r.data.data;
    data.progress.flags = [...new Set([...data.progress.flags, 'story:flame_triumph:read', 'boss:thunder_dojo:cleared', 'boss:flame_dojo:cleared'])]
      .filter(f => f !== 'story:fairy_call:read' && f !== 'story:starlight_vow:read');
    delete data.bag.fairy_ball_good;
    const put = await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ data, version: r.data.version })
    }).then(x => x.json());
    return put.code === 0;
  });
  check('注入存档解锁第 11 章', injected, injected);
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(2200);

  await page.click('.menu-toggle'); await sleep(250);
  await page.evaluate(() => {
    const e = [...document.querySelectorAll('.pause-entry')].find(x => (x.textContent || '').includes('主线'));
    if (e) e.click();
  });
  await sleep(700);
  const ch11Ready = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.story-card')];
    const c = cards.find(x => (x.textContent || '').includes('花海的低语'));
    return { found: !!c, cls: c && c.className, ready: !!(c && c.classList.contains('ready')) };
  });
  check('第 11 章在剧情面板可阅读', ch11Ready.found && ch11Ready.ready, ch11Ready);

  await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.story-card')];
    const c = cards.find(x => (x.textContent || '').includes('花海的低语'));
    const b = c && c.querySelector('.quest-claim'); if (b) b.click();
  });
  await sleep(900);
  const dlg = await page.evaluate(() => {
    const d = document.querySelector('.dialog');
    const box = document.querySelector('.dialog-box');
    const img = document.querySelector('.dialog-portrait');
    const scene = document.querySelector('.dialog-scene');
    const speaker = document.querySelector('.dialog-speaker');
    return {
      open: !!d, scened: !!(d && d.classList.contains('dialog-scened')),
      hasPortrait: !!img, portraitSrc: img && img.getAttribute('src'),
      portraitLoaded: !!(img && img.complete && img.naturalWidth > 0),
      sceneBg: scene && getComputedStyle(scene).backgroundImage,
      speaker: speaker && speaker.textContent,
      text: box && box.querySelector('p') && box.querySelector('p').textContent
    };
  });
  check('剧情对话正常播放', dlg.open && !!dlg.text, dlg);
  check('显示 NPC 立绘且资源加载成功', dlg.hasPortrait && /npc_fairy_elder\.png/.test(dlg.portraitSrc || '') && dlg.portraitLoaded, dlg);
  check('显示章节场景背景插画', dlg.scened && /scene_fairy\.png/.test(dlg.sceneBg || ''), dlg);
  check('说话人署名为妖精守护者', dlg.speaker && dlg.speaker.includes('花音'), dlg);
  await page.screenshot({ path: 'docs/_story_dialog_npc.png' });

  // 逐句推进到结束，确认发奖与对话关闭
  for (let i = 0; i < 8; i++) {
    const d = await page.$('.dialog-box'); if (!d) break;
    await page.keyboard.press('Enter'); await sleep(150);
  }
  await sleep(700);
  const after = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json());
    const data = r.data.data;
    return { flag: data.progress.flags.includes('story:fairy_call:read'), fairyBalls: data.bag.fairy_ball_good || 0 };
  });
  check('读完第 11 章写入 flag 并发放高级妖球', after.flag && after.fairyBalls >= 4, after);
  check('零运行时错误', errors.length === 0, { errors: errors.slice(0, 3) });

  console.log('\n=== STORY DIALOG VISUAL ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  await browser.close();
  process.exit(R.every(x => x.pass) ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
