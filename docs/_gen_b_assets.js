/* B方案核心素材生成（一次性脚本）
 * 走用户既定 Agnes 流程（_agnes_dual.js，agnes-image-2.5-flash）
 * 输出到 docs/ 临时目录先预览，确认后再接入 web/public/art。
 * 用法：node docs/_gen_b_assets.js
 */
const path = require('path');
const { generate, download } = require('./_agnes_dual');

const TASKS = [
  {
    file: 'b_male.png',
    size: '1024x1536',
    prompt: [
      'Full-body anime-style character illustration of a young male trainer for a creature-collection RPG.',
      'Warm brown slightly spiky hair, bright brown eyes, gentle confident smile.',
      'Wearing a blue hooded jacket over a cream shirt with a green neckerchief, brown backpack strap,',
      'casual adventure outfit. Polished modern anime game art style with soft cel shading,',
      'clean confident linework, detailed fabric folds, soft rim light, standing pose facing viewer.',
      'Pure white background, no text, no watermark, no logo, single character only.'
    ].join(' ')
  },
  {
    file: 'b_female.png',
    size: '1024x1536',
    prompt: [
      'Full-body anime-style character illustration of a young female trainer for a creature-collection RPG.',
      'Long wavy chestnut brown hair with a light blue ribbon, warm brown eyes, cheerful gentle smile.',
      'Wearing a green vest over a cream blouse and blue denim skirt, brown shoulder bag,',
      'casual adventure outfit. Polished modern anime game art style with soft cel shading,',
      'clean confident linework, detailed fabric folds, soft rim light, standing pose facing viewer.',
      'Pure white background, no text, no watermark, no logo, single character only.'
    ].join(' ')
  },
  {
    file: 'b_companion.png',
    size: '1024x1024',
    prompt: [
      'A single cute small fox-like spirit creature, orange fur with cream chest and fluffy tail,',
      'large expressive anime eyes, tiny leaf sprout on its head, friendly curious expression.',
      'Polished modern anime game art style with soft cel shading and clean linework,',
      'consistent with a cozy creature-collection RPG, full body, sitting pose.',
      'Pure white background, no text, no watermark, no logo, single creature only.'
    ].join(' ')
  },
  {
    file: 'b_bg.png',
    size: '1024x1024',
    prompt: [
      'Anime-style game background of a peaceful countryside village square at golden hour,',
      'a wooden notice board, a stone fountain, flower beds, a winding path, green hills and warm sky.',
      'Painterly anime background art with soft depth of field, gentle warm lighting,',
      'the center area kept simple and slightly darker so foreground characters stand out.',
      'No characters, no text, no watermark, no UI elements.'
    ].join(' ')
  }
];

async function runTask(task) {
  const dest = path.join(__dirname, task.file);
  try {
    let url;
    try {
      const r = await generate(task.prompt, { line: 'cn', size: task.size });
      url = r.url;
    } catch (e) {
      const r = await generate(task.prompt, { line: 'auto', size: task.size });
      url = r.url;
    }
    await download(url, dest);
    console.log(`OK ${task.file} -> ${dest}`);
    return { file: task.file, ok: true };
  } catch (e) {
    console.log(`FAIL ${task.file}: ${e.message}`);
    return { file: task.file, ok: false, error: e.message };
  }
}

(async () => {
  const results = await Promise.all(TASKS.map(runTask));
  console.log('DONE', results.filter(r => r.ok).length + '/' + results.length);
})();
