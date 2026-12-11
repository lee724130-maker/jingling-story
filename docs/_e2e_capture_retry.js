/* 捕捉失败后可继续投球 E2E（bug 回归）
 * Bug：捕获失败后 throwBall 因误设 this.settled=true 直接 return，再点灵兽球无任何反馈。
 *      且服务端按 battleId 幂等，重复 id 会把第 2 次投球判 3003。
 * 验证：满血低捕获率下连续投球，至少出现 1 次"挣脱"失败；失败后下一颗球仍能触发投球动画、
 *       球数正确递减、提示文案出现"再掷一颗"，且服务端两次投球都返回成功（非 3003）。 */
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
  const captureCodes = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });
  // 记录所有 capture 请求的响应码
  page.on('response', async (res) => {
    if (res.url().includes('/api/game/capture')) {
      try { const j = await res.json(); captureCodes.push(j.code); } catch (_) {}
    }
  });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '捕球重试' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(140); }
  const starter = await page.$('.starter-box');
  if (starter) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);

  // 进入战斗，敌方满血（捕获率约 23%），己方 30 级抗揍，塞 8 颗球
  await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].level = 30; g.save.team[0].hp = g.save.team[0].maxHp;
    g.save.bag.ball = 8;
    g.startBattle(3, 5);
    // 固定种子：首球判定 roll≈0.90 > 捕获率(≤0.30)，稳定制造一次"挣脱"，避免随机成功跳过重试分支
    g.battleSeed = 829;
  });
  await sleep(700);

  // 新 UI：主菜单「精灵球」→ 选球菜单「普通灵兽球」两步
  const hasBallMenu = async () => {
    const btns = await page.$$('.actbtn');
    for (const b of btns) { const t = await b.textContent(); if (t && t.includes('精灵球')) return true; }
    return false;
  };
  // 阶段 14：投球失败后敌方仍要走完一个回合，等回合解锁再点，避免点到禁用态
  const waitReady = async () => {
    for (let i = 0; i < 70; i++) {
      const ok = await page.evaluate(() => {
        const b = window.__game.state.battle;
        return !b || (!b.locked && (b.phase || 'select') === 'select' && !b.ballFx);
      });
      if (ok) return;
      await sleep(100);
    }
  };
  const throwOnce = async () => {
    await waitReady();
    // 用 DOM click 绕开弹窗入场动画导致的 "element is not stable"，显式检查禁用态
    const opened = await page.evaluate(() => {
      const main = [...document.querySelectorAll('.actbtn')].find(b => (b.textContent || '').includes('精灵球'));
      if (!main || main.disabled) return false;
      main.click(); return true;
    });
    if (!opened) return false;
    await sleep(180);
    return page.evaluate(() => {
      const opt = [...document.querySelectorAll('.ball-opt')].find(b => (b.textContent || '').includes('普通灵兽球'));
      if (!opt || opt.disabled) return false;
      opt.click(); return true;
    });
  };

  let failedOnce = false, retryTriggered = false, ballsBefore = 8, ballsAfterFail = 0;
  const msgs = [];
  // 最多投 6 次；每次投球后等动画 1.9s + 判定，读取消息与球数
  for (let attempt = 0; attempt < 6; attempt++) {
    const before = await page.evaluate(() => window.__game.save.bag.ball);
    const launched = await throwOnce();
    if (!launched) break;
    // 投球瞬间应出现 ballFx（证明这次点击被引擎接受、有反馈）
    await sleep(200);
    const fxNow = await page.evaluate(() => !!window.__game.state.battle?.ballFx);
    if (attempt > 0 && failedOnce && fxNow) retryTriggered = true;
    // 等服务端判定完成
    await sleep(2100);
    const st = await page.evaluate(() => ({
      ball: window.__game.save.bag.ball,
      msg: window.__game.state.battle?.message || '',
      settled: window.__game.state.battle ? true : false,
      inBattle: !!window.__game.state.battle
    }));
    msgs.push(`#${attempt + 1} fx=${fxNow} ball ${before}->${st.ball} msg=${st.msg}`);
    if (st.ball < before) ballsAfterFail = st.ball;
    if (st.msg.includes('挣脱')) {
      failedOnce = true;
      // 失败后应立即能再投：检查主操作态恢复
      const canRetry = await page.evaluate(() => {
        const btns = [...document.querySelectorAll('.actbtn')].map(x => x.textContent || '');
        return btns.some(t => t.includes('精灵球'));
      });
      check(`第 ${attempt + 1} 次捕获失败后精灵球按钮仍可用`, canRetry);
      check(`第 ${attempt + 1} 次失败提示含"再掷一颗"`, st.msg.includes('再掷一颗'), { msg: st.msg });
    }
    if (!st.inBattle) break; // 捕获成功战斗结束
    // 失败后下一轮前，若敌方回合把 mode 改了，确保回到 main
    await page.evaluate(() => { const b = window.__game.state.battle; if (b) b.mode = 'main'; });
  }

  check('至少出现过一次捕获失败（挣脱）', failedOnce, { msgs });
  check('失败后再次投球有反馈（ballFx 触发）', retryTriggered, { msgs });
  check('每次投球球数正确递减', ballsAfterFail < ballsBefore, { ballsBefore, ballsAfterFail });
  check('服务端所有 capture 请求均非幂等拒绝(3003)', captureCodes.length > 0 && captureCodes.every(c => c === 0), { captureCodes });
  check('零页面错误', errors.length === 0, errors.slice(0, 4));

  const passed = R.filter(r => r.pass).length;
  console.log('\n---- 投球轨迹 ----');
  msgs.forEach(m => console.log(' ', m));
  console.log(`\n=== CAPTURE RETRY E2E ${passed}/${R.length} PASS ===`);
  await browser.close();
  process.exit(passed === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
