/* 视觉收尾：生成二次元赛璐璐风战斗背景（黄昏竞技场），输出到 docs 预览。
 * 与 B 方案主页 bg_home_b 同色调，中心区域简洁留白给对战精灵。 */
const path = require('path');
const { generate, download } = require('./_agnes_dual');

const PROMPT = 'Modern anime game art style background, cel shading, clean painterly rendering. ' +
  'An EMPTY fantasy battle arena on a wide grassy plateau at golden dusk, warm amber and teal color palette, ' +
  'distant rolling hills and soft clouds, two ancient stone pillars standing at the far left and right edges, ' +
  'subtle magical particles floating in the air, short grass and a few rocks in the foreground. ' +
  'ABSOLUTELY NO animals, NO creatures, NO monsters, NO characters, NO people anywhere in the image. ' +
  'The entire center and lower-middle area is completely empty flat grass, nothing but open space. ' +
  'No text, no watermark, wide landscape composition.';

(async () => {
  const dest = path.join(__dirname, 'battle_bg_anime.png');
  let lastErr;
  for (const line of ['auto', 'cn', 'intl']) {
    try {
      const t0 = Date.now();
      const r = await generate(PROMPT, { line, size: '1248x832' });
      await download(r.url, dest);
      console.log(`OK battle_bg_anime [${r.line}] ${((Date.now()-t0)/1000).toFixed(1)}s`);
      return;
    } catch (e) { lastErr = e; console.log(`FAIL [${line}] ${e.message}`); }
  }
  throw lastErr;
})().catch(e => { console.error(e); process.exit(1); });
