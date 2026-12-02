/* 男女主立绘重做：晴空绘本 · 日系手绘便装冒险家
 * 使用项目自有 Agnes 平台模型（docs/_agnes_dual.js / agnes-image-2.5-flash）
 * 运行：node docs/_gen_trainers_sky.js
 * 规格：1024x1024 方形、米白纯色底、半身居中，与现有立绘引用规格一致便于无缝替换 */
const { generateBatch } = require('./_agnes_dual');

const base = 'Bright hand-painted Japanese anime character portrait, Ghibli-inspired storybook illustration style of a young spirit trainer adventurer, soft cel-shaded rendering with gentle watercolor gouache texture, cheerful and warm expression, big friendly anime eyes, plain warm cream solid background with very subtle paper grain, no scenery, no gradient, no shadow on background, half-body portrait from waist up, centered composition, upper body occupies most of the frame with some breathing room at top, clean edges suitable for a small round avatar and a dialog portrait, matching a cute chibi fox-like spirit creature art style, sky blue and grass green and cream palette with warm orange accents, no text, no words, no logo, square composition';

const tasks = [
  {
    file: 'trainer_male_sky.png',
    size: '1024x1024',
    prompt: base + ', male, mid-teens, short tousled chestnut brown hair, bright amber eyes, warm confident smile, wearing a sky-blue casual adventure jacket over a cream shirt with a grass-green neckerchief and a small leather daypack, simple comfortable travel outfit, youthful and energetic, hand-drawn storybook hero'
  },
  {
    file: 'trainer_female_sky.png',
    size: '1024x1024',
    prompt: base + ', female, mid-teens, long wavy chestnut brown hair tied partly with a sky-blue ribbon, bright amber eyes, soft cheerful smile, wearing a cream blouse with a grass-green vest and a light denim-blue skirt, a small crossbody pouch, simple comfortable travel outfit, graceful and spirited, hand-drawn storybook heroine'
  }
];

(async () => {
  const results = await generateBatch(tasks);
  for (const r of results) console.log(JSON.stringify(r));
  if (results.some(r => !r.ok)) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
