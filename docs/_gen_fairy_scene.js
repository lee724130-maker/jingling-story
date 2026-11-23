/* 妖精族专属地图场景图生成（双线并发）
 * 产出：web/public/art/scene_fairy.png —— 妖精森林秘境，供新增副本 bg 使用
 * 运行：node docs/_gen_fairy_scene.js   （LINE=intl|cn 强制单站）
 * 凭证：server/.env 的 AGNES_* / AGNES_CN_* */
const { generateBatch, LINES } = require('./_agnes_dual');
const forced = process.env.LINE;
const lines = forced ? [forced] : ['intl', 'cn'].filter(id => LINES[id] && LINES[id].key);
console.log('妖精地图生图线路:', lines.map(l => LINES[l].name).join(' + '));

const tasks = [{
  file: 'scene_fairy.png', size: '1536x864',
  prompt: 'Panoramic fantasy game environment, an enchanted fairy forest glade, giant glowing mushrooms, sparkling flowers, floating luminous petals and fireflies, a crystal-clear moonlit stream, soft emerald and lavender palette, delicate vine arches, ethereal magical atmosphere, cheerful anime game art style, soft cel shading, no characters, no buildings, wide landscape composition, high detail'
}];

(async () => {
  const results = await generateBatch(tasks, { lines });
  const failed = results.filter(r => !r || !r.ok);
  if (failed.length) { console.error('失败:', failed.map(f => f.file + ' (' + f.error + ')').join(', ')); process.exit(1); }
  console.log('妖精地图生成完成：web/public/art/scene_fairy.png');
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
