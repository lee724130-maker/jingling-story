/* 雷霆道馆素材生成脚本（双线并发版）
 * 产出：
 *   web/public/art/spirits_dojo.png —— 道馆世代 3 只精灵（sheet3，3列×1行裁切）
 *   web/public/art/scene_dojo.png   —— 雷霆道馆战斗场景背景
 * 运行：node docs/_gen_dojo.js （LINE=intl|cn 可强制单站，默认双站并发）
 * 凭证：server/.env 的 AGNES_* / AGNES_CN_*（gitignore 忽略） */
const { generateBatch, LINES } = require('./_agnes_dual');

const forced = process.env.LINE;
const lines = forced ? [forced] : ['intl', 'cn'].filter(id => LINES[id] && LINES[id].key);
console.log('雷霆道馆生图线路:', lines.map(l => LINES[l].name).join(' + '), '（跨站并行）');

// 3 只一横排：磐石童(小岩兽) / 岩雷卫(中形态) / 霆岳王(最终BOSS)，纯白底留白，风格对齐现有图集
const SPIRITS_PROMPT = 'A single wide grid image of THREE cute monster creatures arranged in a strict 1 row by 3 columns layout (3 equal cells side by side), each creature fully inside its own cell, generous white gaps between cells, pure white background. Consistent chibi anime game art style, soft cel shading, clean crisp outlines, large expressive eyes, soft ground shadow, original monster designs, all clearly clearly separated and evenly sized, no text, no labels, no borders, no watermark. LEFT cell: a small adorable baby rock creature, round pebble body, tiny stubby legs, big innocent eyes, a small stone crack pattern, gentle and timid. MIDDLE cell: a medium guardian rock creature, sturdy armored boulder body with glowing blue electric veins running through cracks, strong stance, determined eyes, cracks sparking with faint lightning. RIGHT cell: a majestic powerful boss creature, tall towering stone-king with dark granite armor plates, dramatic crackling thunder clouds and vivid golden-blue lightning bolts wrapping around its body, glowing fierce eyes, crown of jagged rocks, epic and imposing, clearly the most powerful evolution form. The three forms show a clear evolution progression from small cute to large epic.';

const SCENE_PROMPT = 'A dramatic game battle background scene of an ancient thunder dojo arena, no characters, wide landscape composition. Massive stone pillars and cracked stone floor in a circular fighting ring, storm clouds swirling overhead, brilliant golden lightning bolts striking in the distance, floating rock debris, electric blue energy glowing in the cracks of the floor, mist and rain atmosphere, cinematic lighting, anime game art style, soft cel shading, rich detail, high contrast between dark storm and bright lightning, no text, no watermark, no people.';

const tasks = [
  { file: 'spirits_dojo.png', size: '1536x1024', prompt: SPIRITS_PROMPT },
  { file: 'scene_dojo.png', size: '1536x1024', prompt: SCENE_PROMPT }
];

(async () => {
  const results = await generateBatch(tasks, { lines });
  const failed = results.filter(r => !r || !r.ok);
  if (failed.length) {
    console.error('失败任务:', failed.map(f => f.file + ' (' + f.error + ')').join(', '));
    process.exit(1);
  }
  console.log('雷霆道馆素材生成完成：spirits_dojo.png + scene_dojo.png');
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
