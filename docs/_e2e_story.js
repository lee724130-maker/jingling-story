/* 主线剧情专项 E2E（14 章）
 * 验证：章节列表渲染 / 未解锁章节服务端拒绝 / 阅读首章对话播放 / 读完发奖+flag写入 /
 *       重复阅读拒绝 / 注入存档后解锁后续章节 / 妖精续章权威发奖 / 孵化与竞技场终章解锁 / 无页面错误
 * 标记：STORY 14 CHAPTERS E2E */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); }

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 950 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(500);
  const user = '剧情验证' + Date.now();
  await page.fill('.login-input', user);
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  // 过开场引导 + 三选一
  for (let i = 0; i < 10; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
  await sleep(200);
  await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
  await sleep(300);

  // 打开主线剧情面板：主面板 story 热点，兜底暂停菜单
  const storySpot = await page.$('.scene-spot[title^="主线"], .scene-spot[data-key="story"]');
  if (storySpot) await storySpot.click();
  else {
    await page.click('.menu-toggle'); await sleep(250);
    const items = await page.$$('.pause-entry');
    for (const it of items) { const t = await it.textContent(); if (t && t.includes('主线')) { await it.click(); break; } }
  }
  await sleep(400);

  const list = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.story-card')];
    return {
      total: cards.length,
      ready: cards.filter(c => c.classList.contains('ready')).length,
      locked: cards.filter(c => c.classList.contains('locked')).length,
      read: cards.filter(c => c.classList.contains('read')).length,
      titles: cards.map(c => c.querySelector('.story-title')?.textContent)
    };
  });
  check('剧情面板显示 14 章（含孵化与竞技场终章）', list.total === 14, { total: list.total });
  check('选宠后第 1 章可阅读', list.ready === 1 && list.locked === 13, { ready: list.ready, locked: list.locked });
  check('章节标题完整显示', list.titles.length === 14 && list.titles.every(Boolean), { titles: list.titles });

  // 服务端权威：直接调 API 阅读未解锁章节（growth 需 Lv10），应被拒
  const lockR = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/game/story/advance', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ chapterId: 'growth' })
    }).then(r => r.json());
    return { code: r.code, message: r.message };
  });
  check('未解锁章节服务端拒绝推进', lockR.code !== 0, lockR);

  // 点击「阅读本章」→ 播放多段对话 → 逐句 Enter 读完 → 触发发奖
  await page.evaluate(() => { const b = document.querySelector('.story-card.ready .quest-claim'); if (b) b.click(); });
  await sleep(300);
  const dialogLines = [];
  for (let i = 0; i < 10; i++) {
    const line = await page.$eval('.dialog-box p', el => el.textContent).catch(() => null);
    if (!line) break;
    dialogLines.push(line);
    const speaker = await page.$eval('.dialog-speaker', el => el.textContent).catch(() => null);
    if (i === 0) check('对话显示 NPC 说话人署名', !!speaker && speaker.includes('木老'), { speaker });
    await page.keyboard.press('Enter'); await sleep(180);
  }
  check('首章播放 4 段对话', dialogLines.length === 4, { count: dialogLines.length, lines: dialogLines });
  await sleep(600);

  // 校验存档：flag 写入 + 奖励发放（coins 30）
  const afterRead = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json());
    const save = r.data.data;
    return { flags: save.progress.flags, coins: save.resources.coins };
  });
  check('首章已读 flag 写入', afterRead.flags.includes('story:awaken:read'), { flags: afterRead.flags.filter(f => f.startsWith('story:')) });
  check('首章奖励金币发放', afterRead.coins >= 130, { coins: afterRead.coins });

  // 重复阅读应被服务端拒绝
  const dupR = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/game/story/advance', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ chapterId: 'awaken' })
    }).then(r => r.json());
    return { code: r.code, message: r.message };
  });
  check('重复阅读被服务端拒绝', dupR.code !== 0, dupR);

  // 注入存档：steps=5 解锁第二章（first_trail），刷新验证面板状态变化
  const injected = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    save.profile.steps = 10;
    const s = await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ version: r.data.version, data: save })
    }).then(r => r.json());
    return { ok: s.code === 0 };
  });
  check('注入步数存档成功', injected.ok, injected);
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);
  await page.click('.menu-toggle'); await sleep(250);
  const items = await page.$$('.pause-entry');
  for (const it of items) { const t = await it.textContent(); if (t && t.includes('主线')) { await it.click(); break; } }
  await sleep(400);
  const after = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.story-card')];
    return {
      ready: cards.filter(c => c.classList.contains('ready')).length,
      read: cards.filter(c => c.classList.contains('read')).length
    };
  });
  check('步数达标后第二章解锁（2 章可阅读态）', after.ready === 1 && after.read === 1, after);

  // 12 章服务端权威：注入已读 flag 与妖精族图鉴，验证 11/12 章解锁与妖精球奖励
  const tail = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const post = (path, body) => fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body)
    }).then(r => r.json());
    const me = await fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json());
    const charToken = me.data && me.data.token ? me.data.token : token;
    const flags = ['awaken', 'first_trail', 'first_win', 'bonds', 'growth', 'horizon', 'dojo_call',
      'dojo_triumph', 'ember_call', 'flame_triumph'].map(id => 'story:' + id + ':read');
    flags.push('boss:thunder_dojo:cleared', 'boss:flame_dojo:cleared');
    const save = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + charToken } }).then(r => r.json());
    const data = save.data.data;
    data.progress.flags = [...new Set([...data.progress.flags, ...flags])];
    data.pokedex.caught = [...new Set([...data.pokedex.caught, 19, 20, 25])];
    const put = await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + charToken },
      body: JSON.stringify({ data, version: save.data.version })
    }).then(r => r.json());
    const ch11 = await post('/api/game/story/advance', { chapterId: 'fairy_call' });
    const ch12 = await post('/api/game/story/advance', { chapterId: 'starlight_vow' });
    const dup11 = await post('/api/game/story/advance', { chapterId: 'fairy_call' });
    // 第 13 章前置：读完星语之约 + 已孵化标记。此时还没有 egg:hatched，应被拒。
    const ch13Locked = await post('/api/game/story/advance', { chapterId: 'new_life' });
    return {
      putOk: !!put && put.code === 0,
      ch11: ch11.code === 0 && ch11.data.reward.fairy_ball_good === 4,
      ch12: ch12.code === 0 && ch12.data.reward.fairy_ball_best === 5,
      dup11: dup11.code === 3003,
      ch13Locked: ch13Locked.code !== 0
    };
  });
  check('注入 12 章前置存档成功', tail.putOk, tail);
  check('第十一章解锁并发放高级妖球×4', tail.ch11, tail);
  check('第十二章解锁并发放顶级妖球×5', tail.ch12, tail);
  check('妖精续章防重复阅读', tail.dup11, tail);
  check('未孵化时第十三章服务端拒绝', tail.ch13Locked, tail);

  // 13/14 章服务端权威：补 egg:hatched 与竞技场 10 胜，验证解锁链与奖励
  const tail2 = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const post = (path, body) => fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body)
    }).then(r => r.json());
    const me = await fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json());
    const charToken = me.data && me.data.token ? me.data.token : token;
    const save = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + charToken } }).then(r => r.json());
    const data = JSON.parse(JSON.stringify(save.data.data));
    if (!data.progress.flags.includes('egg:hatched')) data.progress.flags.push('egg:hatched');
    // 确保竞技场胜场归零，先验证「读完破壳之日但胜场不足」时终章仍锁定
    data.arena = { ...(data.arena || { points: 0, challenges: 0, date: '' }), wins: 0 };
    const put = await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + charToken },
      body: JSON.stringify({ data, version: save.data.version })
    }).then(r => r.json());
    const ch13 = await post('/api/game/story/advance', { chapterId: 'new_life' });
    // ch13 已读后胜场仍为 0 → 终章应被拒
    const ch14Locked = await post('/api/game/story/advance', { chapterId: 'together_again' });
    // 再把胜场补到 10
    const save2 = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + charToken } }).then(r => r.json());
    const data2 = JSON.parse(JSON.stringify(save2.data.data));
    data2.arena = { ...(data2.arena || { points: 0, challenges: 0, date: '' }), wins: 10 };
    const put2 = await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + charToken },
      body: JSON.stringify({ data: data2, version: save2.data.version })
    }).then(r => r.json());
    const ch14 = await post('/api/game/story/advance', { chapterId: 'together_again' });
    const dup13 = await post('/api/game/story/advance', { chapterId: 'new_life' });
    return {
      putOk: !!put && put.code === 0 && !!put2 && put2.code === 0,
      ch14Locked: ch14Locked.code !== 0,
      ch13: ch13.code === 0 && ch13.data.reward.coins === 800 && ch13.data.reward.herb === 5,
      ch14: ch14.code === 0 && ch14.data.reward.coins === 1500 && ch14.data.reward.ball_best === 5,
      dup13: dup13.code === 3003
    };
  });
  check('注入孵化与竞技场前置存档成功', tail2.putOk, tail2);
  check('竞技场胜场不足时终章服务端拒绝', tail2.ch14Locked, tail2);
  check('第十三章解锁并发放灵石×800/活力草×5', tail2.ch13, tail2);
  check('第十四章终章解锁并发放灵石×1500/顶级球×5', tail2.ch14, tail2);
  check('孵化续章防重复阅读', tail2.dup13, tail2);
  check('无页面运行时错误', errors.length === 0, { errors: errors.slice(0, 3) });

  console.log('\n=== STORY E2E ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  await browser.close();
  process.exit(R.every(x => x.pass) ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
