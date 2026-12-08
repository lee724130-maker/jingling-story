/* 视觉收尾：逐只生成二次元赛璐璐风精灵（纯白底、居中），输出到 docs/spirit_cells/ 预览。
 * 之后由 _assemble_spirit_sheets.js 程序化拼成 5 张精确网格图集。
 * 走 Agnes 双站（generate + download），并发池限流，单张失败自动切站。 */
const path = require('path');
const fs = require('fs');
const { generate, download } = require('./_agnes_dual');

const OUT = path.join(__dirname, 'spirit_cells');
fs.mkdirSync(OUT, { recursive: true });

// 统一风格锚点：与 B 方案角色立绘同一套美术语汇
const STYLE = 'Modern anime game art style, clean cel shading, crisp linework, soft vibrant colors, ' +
  'cute chibi fantasy creature, full body, centered composition, sitting or standing pose, ' +
  'pure white background, no shadow on ground, no gradient, single character, no text, no watermark.';

// [文件名, 物种描述] —— 顺序对应 SPIRIT_CELL，保留每只精灵的物种识别特征
const TASKS = [
  // sheet 0: spirits.png (3x2)
  ['s01_flamefox',  'a small orange fox with gentle flame flames on its tail and forehead, big bright eyes'],
  ['s02_waterturtle','a small turquoise turtle with a translucent water bubble shell, cute big eyes'],
  ['s03_leaffdeer', 'a small tan deer with green leaf antlers and mossy hooves, gentle big eyes'],
  ['s04_thunderfox','a small dark-blue fox with crackling yellow lightning markings, bright eyes'],
  ['s05_rockgolem', 'a small round gray stone golem with simple cute face and moss patches'],
  ['s06_windbird',  'a small white feathered bird spirit with wind swirls around it, cute big eyes'],
  // sheet 1: spirits2.png (3x2) 上排基础 / 下排进化
  ['s07_emberfox',  'a small orange fox with a bright flame-tipped tail, cute big eyes'],
  ['s08_iceturtle', 'a small ice-blue turtle with crystalline ice spikes on its back, big eyes'],
  ['s09_shadowfox', 'a small deep-green fox with leaf ears and shadowy tail, clever big eyes'],
  ['s10_firelion',  'a majestic young lion with a flowing fiery orange mane, warm big eyes'],
  ['s11_glacierturtle','a large ice-blue turtle with towering glacier spikes, calm big eyes'],
  ['s12_ancienttree','a wise ancient tree spirit with a leafy crown and gentle face in the trunk'],
  // sheet 2: spirits_fairy.png (3x3) 每列一条进化链
  ['s13_bud_fairy', 'a tiny cute flower fairy girl with a closed pink lotus bud hat, green petal dress, big eyes'],
  ['s14_bloom_fairy','a cute flower fairy girl with a flower crown, pink petal dress, gentle smile'],
  ['s15_flower_goddess','a graceful flower fairy goddess with a blooming lotus crown and layered pink flower gown'],
  ['s16_dew_fairy', 'a tiny cute water fairy girl with a blue dewdrop dress and moon theme, big eyes'],
  ['s17_moon_fairy','a cute moon fairy girl with silver hair, crescent moon hairpin and flowing blue dress'],
  ['s18_moon_goddess','a graceful moon goddess fairy with silver hair, full moon halo and starry silver gown'],
  ['s19_star_child','a tiny cute star fairy child with a golden star hat and sparkling eyes'],
  ['s20_star_fairy','a cute star fairy girl with a radiant star crown and starry purple dress'],
  ['s21_star_goddess','a graceful star goddess fairy with a golden star crown and galaxy-trailing gown'],
  // sheet 3: spirits_dojo.png (3x1)
  ['s22_pebble_child','a small adorable round pebble spirit with cute big eyes and tiny limbs'],
  ['s23_rock_guard', 'a medium gray rock golem warrior with glowing blue lightning veins in its stone armor'],
  ['s24_thunder_king','a majestic dark stone and gold armored king surrounded by crackling lightning and storm clouds'],
  // sheet 4: spirits_flame.png (3x1)
  ['s25_flame_chick','a small round orange flame bird chick with a cute big eyes and tiny flame crest'],
  ['s26_flame_wing', 'a young phoenix bird with layered flame wings and bright determined eyes'],
  ['s27_flame_emperor','a majestic fiery phoenix emperor with fully spread blazing wings, fierce noble eyes'],
];

async function genOne(task, attempt = 0) {
  const [file, desc] = task;
  const dest = path.join(OUT, file + '.png');
  if (fs.existsSync(dest) && fs.statSync(dest).size > 10000) { console.log('SKIP', file); return { file, ok: true, line: 'cached' }; }
  const prompt = STYLE + ' Subject: ' + desc + '.';
  const lines = attempt === 0 ? ['auto'] : ['cn', 'intl'];
  let lastErr;
  for (const line of lines) {
    try {
      const t0 = Date.now();
      const r = await generate(prompt, { line, size: '1024x1024' });
      await download(r.url, dest);
      console.log(`OK ${file} [${r.line}] ${((Date.now()-t0)/1000).toFixed(1)}s`);
      return { file, ok: true, line: r.line };
    } catch (e) { lastErr = e; console.log(`RETRY ${file} [${line}] ${e.message}`); }
  }
  return { file, ok: false, error: lastErr && lastErr.message };
}

(async () => {
  const CONC = 4;
  const results = new Array(TASKS.length);
  let idx = 0;
  async function worker() {
    while (idx < TASKS.length) {
      const my = idx++;
      results[my] = await genOne(TASKS[my]);
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  const ok = results.filter(r => r && r.ok).length;
  console.log(`SPRITE CELLS DONE ${ok}/${TASKS.length}`);
  results.filter(r => !r || !r.ok).forEach(r => console.log('FAILED', r && r.file, r && r.error));
})().catch(e => { console.error(e); process.exit(1); });
