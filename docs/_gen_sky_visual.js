/* 视觉 3.0 · 晴空绘本素材：入口背景 + 战斗背景
 * 使用项目自有 Agnes 平台模型（docs/_agnes_dual.js / agnes-image-2.5-flash）
 * 运行：node docs/_gen_sky_visual.js
 * 风格：呼应已有吉卜力手绘村庄场景与日系萌系精灵，明亮蓝天绿草暖阳 */
const { generateBatch } = require('./_agnes_dual');

const tasks = [
  {
    file: 'title_bg_sky.png',
    size: '1536x1024',
    prompt: 'Bright hand-painted storybook illustration, Ghibli-inspired fantasy village in spring, clear azure blue sky with fluffy white clouds, lush green grassy hills, a charming red-roofed cottage, wildflowers in the meadow, warm sunshine, a crystal stream, gentle and cozy atmosphere, soft watercolor gouache texture, cel-shaded storybook game art style, cheerful celadon green and sky blue palette with warm orange and cream accents, no text, no words, no characters, wide cinematic composition, central area kept open and slightly soft for a title card overlay'
  },
  {
    file: 'battle_bg_sky.png',
    size: '1536x1024',
    prompt: 'Bright hand-painted storybook illustration of a fantasy battle clearing, Ghibli-inspired, a wide open grassy arena in the center foreground for two cute creatures to face each other, clear azure sky with fluffy white clouds, green rolling hills, wildflowers and a few trees around the edges, warm sunlight, cheerful and gentle atmosphere, soft watercolor gouache texture, cel-shaded storybook game art style, sky blue and grass green palette with warm accents, no text, no words, no characters, no creatures, wide landscape composition, center kept clear and open for battle sprites, upper area airy for UI panels'
  }
];

(async () => {
  const results = await generateBatch(tasks);
  for (const r of results) console.log(JSON.stringify(r));
  if (results.some(r => !r.ok)) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
