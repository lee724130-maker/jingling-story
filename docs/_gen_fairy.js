/* 妖精族精灵图集生成脚本（双线并发版）· 三形态版
 * 产出：web/public/art/spirits_fairy.png
 * 布局：3 列 × 3 行 —— 每列一条进化链，从上到下依次为 一形态 / 二形态 / 三形态，
 *       每格一只，纯白底、留白充足（与现有图集风格一致，接入时 sheet=2、按 3×3 裁切）。
 * 风格：拟人化妖精（人形小精灵，面容精致、有情绪表情、精灵耳、裙装、薄翼），
 *       chibi 二次元赛璐璐风，区别于现有兽形灵兽。
 * 9 只 = 3 条进化链（每链 3 形态）：
 *   ① 花链：花苞仙 → 花冠仙 → 花神（wood）
 *   ② 月链：月露灵 → 月华灵 → 月神（water）
 *   ③ 星链：星砂童 → 星辉仙 → 星神（thunder）
 * 运行：node docs/_gen_fairy.js  （LINE=intl|cn 可强制单站，默认双站并发）
 * 凭证：server/.env 的 AGNES_* / AGNES_CN_*（gitignore 忽略） */
const { generateBatch, LINES } = require('./_agnes_dual');

const forced = process.env.LINE;
const lines = forced ? [forced] : ['intl', 'cn'].filter(id => LINES[id] && LINES[id].key);
console.log('妖精族三形态图集生图线路:', lines.map(l => LINES[l].name).join(' + '), '（跨站并行）');

const FAIRY_PROMPT = 'A single grid image of NINE cute anthropomorphic fairy creatures arranged in a strict 3 columns by 3 rows layout (9 equal cells), each fairy fully inside its own cell, generous white gaps between cells, pure white background. Consistent chibi anime game art style, soft cel shading, clean crisp outlines, large sparkling expressive eyes, delicate feminine faces with emotions, elf-like pointed ears, tiny translucent wings, soft ground shadow, original character designs, all clearly humanlike mini fairies rather than animals. Each COLUMN is one evolution lineage, evolving from TOP to BOTTOM (top = first/base form, middle = second form, bottom = third/final most magnificent form). COLUMN 1 flower lineage (green-pink, nature/wood): TOP small flower-bud fairy girl with closed pink lotus bud hat; MIDDLE graceful flower-crown fairy girl with blooming floral crown and petal dress; BOTTOM majestic flower goddess with large ornate blooming flower crown, flowing layered petal gown, radiating elegance. COLUMN 2 moon lineage (pale blue-silver, water): TOP tiny dew-drop fairy girl with translucent blue water-drop dress; MIDDLE ethereal moonlight fairy girl with crescent moon hair ornament and silky gradient gown; BOTTOM radiant moon goddess with full moon halo, long silver hair, luminous flowing gown and starlit aura. COLUMN 3 star lineage (gold-violet, thunder/star): TOP small star-sand fairy child with star-shaped hat and tiny glittering particles; MIDDLE dazzling starlight fairy girl with sparkling star tiara and cosmic dress; BOTTOM glorious star goddess with radiant star crown, flowing galaxy gown and bright stardust trail. Third forms must look clearly more mature, powerful and ornate than second forms while staying chibi cute. All nine are clearly separated, evenly sized, no text, no labels, no borders, no watermark.';

const tasks = [
  { file: 'spirits_fairy.png', size: '1024x1024', prompt: FAIRY_PROMPT }
];

(async () => {
  const results = await generateBatch(tasks, { lines });
  const failed = results.filter(r => !r || !r.ok);
  if (failed.length) {
    console.error('失败任务:', failed.map(f => f.file + ' (' + f.error + ')').join(', '));
    process.exit(1);
  }
  console.log('妖精族三形态图集生成完成：web/public/art/spirits_fairy.png');
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
