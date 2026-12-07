/**
 * 对战页精灵遮挡审计
 * ---------------------------------------------------------------
 * 目标：量化精灵立绘（.fighter）与其它元素（信息框/消息框/技能面板/
 * 环境 chip/技能表头/指令栏）的矩形重叠面积，找出真实遮挡。
 * 输出：docs/_battle_overlap.json + 每视口截图
 */
const { chromium } = require('../tools/playwright-core');
const fs = require('fs');
const path = require('path');

const EXEC = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const VIEWPORTS = [
  { key: 'desktop1920', w: 1920, h: 1080 },
  { key: 'laptop1440', w: 1440, h: 900 },
  { key: 'laptop1280', w: 1280, h: 720 },
  { key: 'tablet768', w: 768, h: 1024 },
  { key: 'phone390', w: 390, h: 844 },
  { key: 'landscape812', w: 812, h: 375 },
  { key: 'small375', w: 375, h: 667 },
];

const TARGETS = {
  enemyInfo: '.enemy-info',
  allyInfo: '.ally-info',
  msgbox: '.battle-msgbox',
  controls: '.battle-controls',
  skillbar: '.battle-skillbar',
  rail: '.battle-rail',
  skillHead: '.skillbar-head',
  envChips: '.env-chip-stack',
};

async function enterBattle(page, tag) {
  await page.goto('http://localhost:5180/?autostart=1');
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await sleep(600);
  await page.fill('.login-input', tag + Date.now());
  await page.click('.bigbtn.primary');
  await sleep(400);
  const btns = await page.$$('.bigbtn.primary');
  if (btns.length) await btns[btns.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 14; i++) {
    if (await page.$('.starter-box')) break;
    await page.keyboard.press('Enter');
    await sleep(130);
  }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => document.querySelector('.starter-card')?.click());
    await sleep(250);
    await page.evaluate(() => document.querySelector('.starter-confirm')?.click());
  }
  await sleep(800);
  for (let i = 0; i < 14; i++) {
    const d = await page.$('.dialog-box');
    if (!d) break;
    await page.keyboard.press('Enter');
    await sleep(110);
  }
  await page.evaluate(() => {
    const g = window.__game;
    const m = g.save.team[0];
    m.level = 30; m.hp = m.maxHp = 300; m.atk = 80;
    g.startBattle(2, 25);
  });
  await sleep(700);
}

(async () => {
  const browser = await chromium.launch({ executablePath: EXEC, headless: true, args: ['--no-sandbox'] });
  const report = [];

  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
    const errs = [];
    page.on('pageerror', e => errs.push(String(e)));
    try {
      await enterBattle(page, '遮挡' + vp.key);
      const m = await page.evaluate((targets) => {
        const rect = (el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
                   r: Math.round(r.right), b: Math.round(r.bottom) };
        };
        const overlap = (a, b) => {
          if (!a || !b) return 0;
          const ox = Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x));
          const oy = Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y));
          return ox * oy;
        };
        const out = { fighters: {}, targets: {}, overlaps: {}, scene: null, frame: null, spriteCount: 0, canvasDrawsSprite: false };
        out.scene = rect(document.querySelector('.battle-scene'));
        out.frame = rect(document.querySelector('.frame'));
        // 精灵图集元素应恰好 3 个：2 个立绘 + 1 个消息框头像；canvas 不再绘制旧精灵
        out.spriteCount = document.querySelectorAll('.spirit-art').length;
        const ef = document.querySelector('.fighter-enemy');
        const af = document.querySelector('.fighter-ally');
        out.fighters.enemy = rect(ef);
        out.fighters.ally = rect(af);
        for (const [k, sel] of Object.entries(targets)) {
          out.targets[k] = rect(document.querySelector(sel));
        }
        for (const [side, fr] of Object.entries(out.fighters)) {
          for (const [k, tr] of Object.entries(out.targets)) {
            const area = overlap(fr, tr);
            if (area > 0) {
              const frArea = fr.w * fr.h;
              out.overlaps[side + '<>' + k] = {
                area,
                pctOfFighter: Math.round(area / frArea * 100),
              };
            }
          }
        }
        return out;
      }, TARGETS);

      await page.screenshot({ path: `docs/_battle_overlap_${vp.key}.png` });
      report.push({ key: vp.key, viewport: { w: vp.w, h: vp.h }, ...m, errors: errs.length });
    } catch (e) {
      report.push({ key: vp.key, viewport: { w: vp.w, h: vp.h }, error: String(e), errors: errs.length });
    }
    await page.close();
  }

  await browser.close();
  fs.writeFileSync(path.join(__dirname, '_battle_overlap.json'), JSON.stringify(report, null, 2));

  let pass = 0, fail = 0;
  const check = (label, ok, detail) => {
    if (ok) { pass++; } else { fail++; console.log(`  FAIL ${label}`, detail !== undefined ? JSON.stringify(detail) : ''); }
  };
  console.log('=== BATTLE OVERLAP AUDIT ===');
  for (const r of report) {
    if (r.error) { fail++; console.log(`\n${r.key} ERROR: ${r.error}`); continue; }
    console.log(`\n${r.key} (${r.viewport.w}x${r.viewport.h})`);
    check(r.key + ' 精灵图集元素恰好 3 个（2 立绘 + 1 消息头像，无 canvas 双份）', r.spriteCount === 3, { spriteCount: r.spriteCount });
    check(r.key + ' 敌我立绘均已渲染', !!r.fighters.enemy && !!r.fighters.ally && r.fighters.enemy.w > 0 && r.fighters.ally.w > 0);
    check(r.key + ' 精灵与信息框/消息框/技能面板/图标无遮挡', Object.keys(r.overlaps || {}).length === 0, r.overlaps);
    check(r.key + ' 立绘在场景内', !!r.scene && !!r.fighters.enemy && !!r.fighters.ally
      && r.fighters.enemy.y >= r.scene.y - 2 && r.fighters.ally.y + r.fighters.ally.h <= r.scene.y + r.scene.h + 2,
      { scene: r.scene, enemy: r.fighters.enemy, ally: r.fighters.ally });
    check(r.key + ' 零 JS 错误', r.errors === 0, r.errors);
    console.log(`  scene h=${r.scene ? r.scene.h : '?'} frame h=${r.frame ? r.frame.h : '?'} sprites=${r.spriteCount}`);
    console.log(`  enemy ${JSON.stringify(r.fighters.enemy)} ally ${JSON.stringify(r.fighters.ally)}`);
    const ov = Object.entries(r.overlaps || {});
    console.log(`  overlaps: ${ov.length ? ov.map(([k, v]) => `${k}=${v.area}px²(${v.pctOfFighter}%)`).join(', ') : '无'}`);
  }
  console.log(`\n=== BATTLE OVERLAP ${pass}/${pass + fail} PASS ===`);
  fs.writeFileSync(path.join(__dirname, '_battle_overlap_result.json'), JSON.stringify({ pass, fail }, null, 2));
  process.exit(fail === 0 ? 0 : 1);
})();
