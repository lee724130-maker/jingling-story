/* 第六世代素材生成：10 只精灵单图（纯白底、居中）+ 4 张主题场景图。
 * 复用 _gen_spirit_cells.js 的成熟并发模式：generate + download 直接下到指定目录，
 * 双站容灾（auto → cn → intl），4 并发，单张失败自动切站。
 * 精灵图输出到 docs/spirit_cells_gen6/，由 _assemble_gen6.js 拼成第 6 张图集。 */
const path = require('path');
const fs = require('fs');
const { generate, download } = require('./_agnes_dual');

const CELLS = path.join(__dirname, 'spirit_cells_gen6');
fs.mkdirSync(CELLS, { recursive: true });

const STYLE = 'Modern anime game art style, clean cel shading, crisp linework, soft vibrant colors, ' +
  'cute chibi fantasy creature, full body, centered composition, sitting or standing pose, ' +
  'pure white background, no shadow on ground, no gradient, single character, no text, no watermark.';

// [文件名, 物种描述] —— 顺序对应 SPIRIT_CELL sheet5：每列一条链，行0/1/2 = 一/二/三形态，行3 = 馆主
const SPIRITS = [
  // 霜寒极光链（水/冰/风）
  ['g01_frost_cub',    'a small cute ice-blue fox cub with crystalline frost horns and a translucent icy tail, gentle big eyes, faint aurora glow'],
  ['g02_glacier_beast','a medium elegant ice-blue beast with tall jagged ice crystal spikes along its back and flowing frost mane, calm wise eyes'],
  ['g03_aurora_king',  'a majestic regal ice king creature with a crown of shimmering aurora horns, flowing polar-light cape and crystalline armor, noble eyes'],
  // 幽夜星陨链（岩/雷）
  ['g04_meteor_cub',   'a small adorable round gray meteor cub with glowing golden mineral veins and a tiny star-shaped marking, cute big eyes'],
  ['g05_star_guard',   'a medium dark stone guardian beast with meteor-iron armor plates and glowing thunder veins in the cracks, determined eyes'],
  ['g06_meteor_titan', 'a huge majestic stone and meteor-iron titan beast with a falling-star halo and crackling lightning around its massive body, fierce noble eyes'],
  // 曦光圣羽链（火/风）
  ['g07_dawn_chick',   'a small cute golden-orange bird chick with dawn-colored flame feathers on its wings and a tiny sun crest, bright big eyes'],
  ['g08_cloud_wing',   'a young graceful sun-bird with layered golden flame wings and cloud-like tail feathers, radiant determined eyes'],
  ['g09_dawn_pegasus', 'a majestic divine fire pegasus with a burning golden mane like a sun crown, radiant flame wings and a flowing tail of light, noble fierce eyes'],
  // 馆主专属：三辉圣兽（融合霜寒/星陨/曦光）
  ['g10_trinity',      'a majestic legendary guardian beast combining ice crystals, meteor stone armor and golden sun flames, three-colored mane of frost blue, stone gray and dawn gold, a halo of aurora and starlight, wise powerful eyes, premium legendary design']
];

const SCENES = [
  ['scene_frost.png', 'Modern anime game art style background, cel shading, clean painterly rendering. An EMPTY frozen aurora sanctuary on a glacial plateau, towering ice crystals, shimmering polar light in the night sky, snow-covered ground, cold blue and teal palette, magical frost particles. ABSOLUTELY NO animals, NO creatures, NO monsters, NO characters, NO people anywhere. The entire center and lower-middle area is completely empty flat snow, nothing but open space. No text, no watermark, wide landscape composition.', '1248x832'],
  ['scene_meteor.png', 'Modern anime game art style background, cel shading, clean painterly rendering. An EMPTY ancient meteor crater ruins at dusk, scattered glowing meteor stones and cracked stone pillars, a starry night sky with a falling star, dark purple and amber palette, faint lightning in the clouds. ABSOLUTELY NO animals, NO creatures, NO monsters, NO characters, NO people anywhere. The entire center and lower-middle area is completely empty flat ground, nothing but open space. No text, no watermark, wide landscape composition.', '1248x832'],
  ['scene_dawn.png', 'Modern anime game art style background, cel shading, clean painterly rendering. An EMPTY sunlit sky temple on a floating cloud platform at sunrise, golden light beams, white marble pillars, warm golden and orange palette, floating light feathers and magical particles. ABSOLUTELY NO animals, NO creatures, NO monsters, NO characters, NO people anywhere. The entire center and lower-middle area is completely empty flat marble floor, nothing but open space. No text, no watermark, wide landscape composition.', '1248x832'],
  ['scene_trinity.png', 'Modern anime game art style background, cel shading, clean painterly rendering. An EMPTY grand legendary arena hall of a third dojo, three thematic zones blended together - frozen crystals on the left, meteor stones on the right, golden dawn light from above, ornate ancient architecture, epic and harmonious, blue gray and gold palette. ABSOLUTELY NO animals, NO creatures, NO monsters, NO characters, NO people anywhere. The entire center and lower-middle area is completely empty flat floor, nothing but open space. No text, no watermark, wide landscape composition.', '1248x832']
];

async function genToFile(prompt, dest, size) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 10000) { console.log('SKIP', path.basename(dest)); return { ok: true, cached: true }; }
  let lastErr;
  // 国内站优先：本会话国际站持续 ETIMEDOUT（300s 超时），国内站稳定；auto 内部仍 intl→cn 兜底
  for (const line of ['cn', 'auto', 'intl']) {
    try {
      const t0 = Date.now();
      const r = await generate(prompt, { line, size });
      await download(r.url, dest);
      console.log(`  OK ${path.basename(dest)} [${r.line}] ${((Date.now()-t0)/1000).toFixed(1)}s ${(fs.statSync(dest).size/1024).toFixed(0)}KB`);
      return { ok: true, line: r.line };
    } catch (e) { lastErr = e; console.log(`  RETRY ${path.basename(dest)} [${line}] ${e.message}`); }
  }
  return { ok: false, error: lastErr && lastErr.message };
}

(async () => {
  console.log(`生成 10 只精灵（双站并发，白底 1024²）...`);
  let idx = 0;
  const results = new Array(SPIRITS.length);
  async function worker() {
    while (idx < SPIRITS.length) {
      const my = idx++;
      const [file, desc] = SPIRITS[my];
      results[my] = await genToFile(STYLE + ' Subject: ' + desc + '.', path.join(CELLS, file + '.png'), '1024x1024');
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  const ok = results.filter(r => r && r.ok).length;
  console.log(`精灵图完成 ${ok}/${SPIRITS.length}`);
  results.forEach((r, i) => { if (!r || !r.ok) console.log('FAILED', SPIRITS[i][0], r && r.error); });
  if (ok < SPIRITS.length) process.exit(1);

  console.log(`生成 4 张主题场景图（1248×832）...`);
  for (const [filename, prompt, size] of SCENES) {
    const r = await genToFile(prompt, path.join(__dirname, filename), size);
    if (!r.ok) { console.log('FAILED', filename, r.error); process.exit(1); }
  }
  console.log('全部素材生成完成');
})().catch(e => { console.error(e); process.exit(1); });
