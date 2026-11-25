/* 极简 POC：真实浏览器性能采样
 * 目的：回答"游戏卡不卡、吃不吃内存"——用真实 Chrome 跑现有 Web Demo，
 *       测量主面板/探索/战斗三个场景的 FPS、JS 堆内存、长任务、DOM 节点数。
 * 这是无 GUI 自动化环境下可完成、且对微信小游戏性能有直接参考价值的验证。
 * 运行：node docs/_perf_probe.js   （需 web 服务在 5180、api 在 3001）*/
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function sample(page, label, ms = 3000) {
  // 注入 rAF 计数器 + PerformanceObserver 长任务，采样 ms 毫秒
  const result = await page.evaluate(async (duration) => {
    return await new Promise(resolve => {
      let frames = 0, longTasks = 0, longTaskMs = 0;
      const po = (typeof PerformanceObserver !== 'undefined') && PerformanceObserver.supportedEntryTypes.includes('longtask')
        ? new PerformanceObserver(list => { for (const e of list.getEntries()) { longTasks++; longTaskMs += e.duration; } })
        : null;
      if (po) { try { po.observe({ entryTypes: ['longtask'] }); } catch (_) {} }
      const heap0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
      const t0 = performance.now();
      function tick() {
        frames++;
        const el = performance.now() - t0;
        if (el >= duration) {
          if (po) { try { po.disconnect(); } catch (_) {} }
          const heap1 = performance.memory ? performance.memory.usedJSHeapSize : 0;
          resolve({
            fps: +(frames / (el / 1000)).toFixed(1),
            frames,
            elapsedMs: Math.round(el),
            longTasks,
            longTaskMs: Math.round(longTaskMs),
            heapStartMB: +(heap0 / 1048576).toFixed(2),
            heapEndMB: +(heap1 / 1048576).toFixed(2),
            heapDeltaMB: +((heap1 - heap0) / 1048576).toFixed(2),
            domNodes: document.querySelectorAll('*').length,
            canvasCount: document.querySelectorAll('canvas').length
          });
          return;
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }, ms);
  console.log(`\n[${label}]`);
  console.log('  FPS          :', result.fps, `(${result.frames} 帧 / ${result.elapsedMs}ms)`);
  console.log('  长任务       :', result.longTasks, '个 /', result.longTaskMs, 'ms');
  console.log('  JS堆(起→末)  :', result.heapStartMB, '→', result.heapEndMB, 'MB (Δ', result.heapDeltaMB, 'MB)');
  console.log('  DOM节点      :', result.domNodes, ' canvas:', result.canvasCount);
  return result;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-precise-memory-info']
  });
  const results = {};
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 950 } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
    await sleep(500);

    const user = '性能采样' + Date.now() + Math.random().toString(36).slice(2, 6);
    await page.fill('.login-input', user);
    await page.click('.bigbtn.primary'); await sleep(300);
    const enters = await page.$$('.bigbtn.primary');
    if (enters.length) await enters[enters.length - 1].click();
    await sleep(1000);

    // 新用户引导
    let starterOpen = null;
    for (let i = 0; i < 14; i++) {
      starterOpen = await page.$('.starter-box');
      if (starterOpen) break;
      await page.keyboard.press('Enter'); await sleep(140);
    }
    if (starterOpen) {
      await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
      await sleep(150);
      await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
    }
    await sleep(700);
    for (let i = 0; i < 12; i++) {
      const dlg = await page.$('.dialog-box');
      if (!dlg) break;
      await page.keyboard.press('Enter'); await sleep(100);
    }
    await sleep(400);

    // 场景1：主面板
    results.home = await sample(page, '主面板(村庄场景)', 3000);

    // 场景2：探索（点击第一个副本热点后进入探索状态，若结构未知则退化为点击第一个 scene-spot）
    const spots = await page.$$('.scene-spot');
    if (spots.length) {
      await page.evaluate(() => { const s = document.querySelector('.scene-spot'); if (s) s.click(); });
      await sleep(600);
    }
    results.afterSpot = await sample(page, '点击地标后', 2500);

    // 场景3：持续运行 10 秒堆内存稳定性（观察是否持续增长=泄漏）
    results.stability = await sample(page, '持续运行10s(内存稳定性)', 10000);

    console.log('\n===== 页面错误 =====', errors.length, errors.slice(0, 5));
    console.log('\n===== 汇总 =====');
    console.log(JSON.stringify({
      homeFps: results.home.fps,
      afterSpotFps: results.afterSpot.fps,
      stabilityFps: results.stability.fps,
      heapStartMB: results.home.heapStartMB,
      heapAfter10sMB: results.stability.heapEndMB,
      totalHeapGrowthMB: +(results.stability.heapEndMB - results.home.heapStartMB).toFixed(2),
      longTasks: results.stability.longTasks,
      longTaskMs: results.stability.longTaskMs,
      domNodes: results.home.domNodes,
      canvasCount: results.home.canvasCount,
      pageErrors: errors.length
    }, null, 2));
  } finally {
    await browser.close();
  }
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
