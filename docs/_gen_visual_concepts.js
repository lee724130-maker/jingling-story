/* 一次性脚本：生成 A/B 两套视觉方案的登录页 + 主页风格预览图
 * 输出到 docs/ 目录，不写入生产 art 目录。
 * 调用用户既定的 Agnes 流程（_agnes_dual.js），模型 agnes-image-2.5-flash。
 * 用法：node docs/_gen_visual_concepts.js
 */
const path = require('path');
const { generate, download } = require('./_agnes_dual');

const TASKS = [
  {
    file: '_concept_A_login.png',
    line: 'intl',
    prompt: [
      'Game UI concept art mockup of a login screen for a cozy watercolor fairytale creature-collection RPG.',
      'Full screen background: idyllic watercolor countryside, blue sky, fluffy white clouds, green rolling hills,',
      'a red-roof cottage and a clear stream, painted in soft storybook watercolor, gently blurred to serve as backdrop.',
      'Center foreground: a hand-crafted wooden signboard and parchment panel used as the account login form,',
      'with an ornate fantasy title plaque above it. A young anime-style watercolor trainer silhouette stands on each side,',
      'a small cute fox companion beside each. Warm cream, sky blue and soft green palette, painterly brush texture,',
      'gentle lighting, immersive fairytale atmosphere. Clean game interface layout, no readable text, no watermark.'
    ].join(' ')
  },
  {
    file: '_concept_A_home.png',
    line: 'cn',
    prompt: [
      'Game UI concept art mockup of a main hub screen for a cozy watercolor fairytale creature-collection RPG.',
      'Bright watercolor village square: a wooden notice board, a stone fountain, flower beds, a winding path,',
      'soft blue sky and green hills, painterly storybook style.',
      'Functional game entries are integrated into scene objects: notice board for quests, fountain for team,',
      'a small market stall for shop, the winding path for exploration, a stone monument for the encyclopedia,',
      'each marked with a subtle glowing spirit-ball badge and a tiny label.',
      'A young anime watercolor trainer with a small fox companion stands in the scene giving a sense of presence.',
      'A top bar shows the current chapter objective and reward hints. Warm cream, sky blue and soft green palette,',
      'soft lighting, clean readable game UI, no readable text, no watermark.'
    ].join(' ')
  },
  {
    file: '_concept_B_login.png',
    line: 'cn',
    prompt: [
      'Game UI concept art mockup of a title and login screen for an anime-style creature-collection RPG.',
      'Large detailed anime character illustrations of a young male trainer and a young female trainer as the main visual focus,',
      'half-body, expressive eyes, polished modern anime painting with soft cel shading.',
      'A bold decorative fantasy game logo plaque overlaid across the characters.',
      'Background: a watercolor countryside scene heavily faded and darkened into a soft atmospheric backdrop,',
      'so the characters clearly dominate the composition. Dynamic layout, strong character presence,',
      'crisp modern game interface, cool blue-green with warm accents, no readable text, no watermark.'
    ].join(' ')
  },
  {
    file: '_concept_B_home.png',
    line: 'intl',
    prompt: [
      'Game UI concept art mockup of a main hub interface for an anime-style creature-collection RPG.',
      'A large anime trainer character illustration standing on the left side of the screen, detailed half-body',
      'polished anime art, confident pose, accompanied by one cute spirit creature.',
      'The rest of the interface: semi-transparent glassmorphism floating panels and rounded buttons on the right side,',
      'showing a quest list, team slots and exploration entries, with a watercolor village scene softly blurred behind.',
      'Modern clean anime game interface, strong character anchor, cool blue-green palette with warm highlights,',
      'high detail, no readable text, no watermark.'
    ].join(' ')
  }
];

async function runTask(task) {
  const dest = path.join(__dirname, task.file);
  try {
    let url;
    try {
      const r = await generate(task.prompt, { line: task.line, size: '1024x1024' });
      url = r.url;
    } catch (e) {
      const r = await generate(task.prompt, { line: 'auto', size: '1024x1024' });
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
