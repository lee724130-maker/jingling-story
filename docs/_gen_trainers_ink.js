/* 男女主立绘重做：统一「墨海手记」国风绘本风格
 * 使用项目自有 Agnes 平台模型（docs/_agnes_dual.js / agnes-image-2.5-flash）
 * 运行：node docs/_gen_trainers_ink.js
 * 规格：1024x1024 方形、米白宣纸底、半身居中，与旧图同构图便于无缝替换 */
const { generateBatch } = require('./_agnes_dual');

const base = 'Chinese ink wash storybook illustration of a young spirit creature trainer, traditional Chinese painting meets modern game character art, half-body portrait from waist up, centered composition, plain warm cream rice-paper background with subtle paper grain, no scenery, no gradient, delicate ink brush linework with soft watercolor washes, muted indigo and celadon green palette with small vermilion seal-red accents, elegant and gentle expression, clean edges suitable for a small round avatar and a dialog portrait, no text, no words, no logo, square composition, upper body occupies most of the frame with some breathing room at top';

const tasks = [
  {
    file: 'trainer_male_ink.png',
    size: '1024x1024',
    prompt: base + ', male, mid-teens, short tousled chestnut brown hair, warm amber eyes, gentle confident smile, wearing a celadon green cross-collar hanfu robe layered over an indigo inner garment, a vermilion red sash and small jade pendant, a dark indigo cloak draped over one shoulder, a simple leather belt with a small spirit-ball pouch, youthful adventurous spirit, ink-wash storybook hero'
  },
  {
    file: 'trainer_female_ink.png',
    size: '1024x1024',
    prompt: base + ', female, mid-teens, long wavy chestnut brown hair tied partly with a vermilion red ribbon, warm amber eyes, soft thoughtful smile, wearing a celadon green and indigo layered hanfu dress with wide sleeves, a slender vermilion sash, small jade hair ornament, a light indigo shawl, a small spirit-ball pouch at her waist, graceful and spirited, ink-wash storybook heroine'
  }
];

(async () => {
  const results = await generateBatch(tasks);
  for (const r of results) console.log(JSON.stringify(r));
  if (results.some(r => !r.ok)) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
