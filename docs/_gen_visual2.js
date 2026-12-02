/* 视觉 2.0 素材生成：统一「墨海手记」国风绘本风格底图
 * 使用项目自有 Agnes 平台模型（docs/_agnes_dual.js / agnes-image-2.5-flash）
 * 运行：node docs/_gen_visual2.js
 */
const { generateBatch } = require('./_agnes_dual');

const tasks = [
  {
    file: 'battle_bg_ink.png',
    size: '1536x1024',
    prompt: 'Chinese ink wash storybook illustration of a fantasy battle arena, soft rice paper texture, a clear circular grassy platform in the center foreground for two small creatures to face each other, misty celadon green mountains and distant pine trees in background, gentle morning sunlight, delicate botanical details, muted indigo and celadon green palette with subtle vermilion seal-red accents, elegant brush strokes, traditional Chinese painting meets modern game art, no text, no words, no characters, no creatures, wide landscape composition, upper area airy for UI panels'
  },
  {
    file: 'title_bg_ink.png',
    size: '1536x1024',
    prompt: 'Chinese ink wash storybook illustration, fantasy world of spirit creatures, an ancient mossy stone arch on the left, floating islands and distant waterfalls, a calm misty lake reflecting the sky, warm rice-paper sky fading into indigo mountains, delicate brush strokes and watercolor washes, celadon green and indigo color palette with small vermilion seal-red accents, dreamy peaceful atmosphere, elegant traditional Chinese painting style with modern game art polish, no text, no words, no characters, wide cinematic composition, central area open for a title card'
  }
];

(async () => {
  const results = await generateBatch(tasks);
  for (const r of results) console.log(JSON.stringify(r));
  if (results.some(r => !r.ok)) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
