/* 熔火道馆素材生成脚本（双线并发版）
 * 产出：
 *   web/public/art/spirits_flame.png —— 第五世代 3 只精灵（sheet4，3列×1行裁切）
 *   web/public/art/scene_flame.png   —— 熔火道馆战斗场景背景
 * 运行：node docs/_gen_flame.js （LINE=intl|cn 可强制单站，默认双站并发）
 * 凭证：server/.env 的 AGNES_* / AGNES_CN_*（gitignore 忽略） */
const { generateBatch, LINES } = require('./_agnes_dual');

const forced = process.env.LINE;
const lines = forced ? [forced] : ['intl', 'cn'].filter(id => LINES[id] && LINES[id].key);
console.log('熔火道馆生图线路:', lines.map(l => LINES[l].name).join(' + '), '（跨站并行）');

const SPIRITS_PROMPT = 'A single wide grid image of THREE cute monster creatures arranged in a strict 1 row by 3 columns layout (3 equal cells side by side), each creature fully inside its own cell, generous white gaps between cells, pure white background. Consistent chibi anime game art style, soft cel shading, clean crisp outlines, large expressive eyes, soft ground shadow, original monster designs, all clearly separated and evenly sized, no text, no labels, no borders, no watermark. LEFT cell: a tiny adorable baby phoenix chick, round fluffy body, small flame crest on head, soft orange-red feathers, tiny wings, big innocent eyes, gentle and cute. MIDDLE cell: a medium majestic fire bird creature, elegant winged body with layered flame feathers, blazing tail plumes, fierce determined eyes, warm coral and gold color scheme, graceful powerful stance. RIGHT cell: a magnificent giant fire phoenix boss, huge spread wings made of living flames, crown of fire, radiant golden-orange plumage with glowing ember patterns, intense noble eyes, epic and imposing, clearly the most powerful final evolution. The three forms show a clear evolution progression from small cute chick to giant epic phoenix.';

const SCENE_PROMPT = 'A dramatic game battle background scene of an ancient volcanic fire temple arena, no characters, wide landscape composition. Glowing lava rivers and molten cracks across a dark obsidian stone floor, towering volcanic rock pillars, flowing magma waterfalls in the distance, orange and crimson firelight, drifting embers and sparks in the air, heat haze, cinematic lighting, anime game art style, soft cel shading, rich detail, high contrast between dark rock and bright lava, no text, no watermark, no people.';

const tasks = [
  { file: 'spirits_flame.png', size: '1536x1024', prompt: SPIRITS_PROMPT },
  { file: 'scene_flame.png', size: '1536x1024', prompt: SCENE_PROMPT }
];

(async () => {
  const results = await generateBatch(tasks, { lines });
  const failed = results.filter(r => !r || !r.ok);
  if (failed.length) {
    console.error('失败任务:', failed.map(f => f.file + ' (' + f.error + ')').join(', '));
    process.exit(1);
  }
  console.log('熔火道馆素材生成完成：spirits_flame.png + scene_flame.png');
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
