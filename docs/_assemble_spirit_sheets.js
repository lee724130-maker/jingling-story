/* 把 27 张单只精灵图程序化拼成 5 张精确网格图集。
 * 关键约束（来自 spiritCanvas.ts / SpiritArt.tsx）：
 *   1) 纯白背景（>238 中性白会被 flood-fill 抠掉）——生成图可能有近白噪点，统一净化为 255 纯白；
 *   2) 精灵居中、不越格、四周留白；
 *   3) 网格结构与原图集一致：sheet0/1/2 = 3列，sheet2 3行，sheet3/4 = 3列1行；
 *   4) 输出尺寸与原图集完全一致（CSS 百分比裁切 + canvas naturalWidth/cols 双重依赖）。 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const CELLS = path.join(__dirname, 'spirit_cells');
const OUT = path.join(__dirname, 'sheet_new');
fs.mkdirSync(OUT, { recursive: true });

// [输出文件, 列, 行, 宽, 高, [单图文件名按从左到右、从上到下]]
const SHEETS = [
  ['spirits.png', 3, 2, 1024, 1024, [
    's01_flamefox','s02_waterturtle','s03_leaffdeer',
    's04_thunderfox','s05_rockgolem','s06_windbird']],
  ['spirits2.png', 3, 2, 1024, 1024, [
    's07_emberfox','s08_iceturtle','s09_shadowfox',
    's10_firelion','s11_glacierturtle','s12_ancienttree']],
  ['spirits_fairy.png', 3, 3, 1024, 1024, [
    's13_bud_fairy','s14_bloom_fairy','s15_flower_goddess',
    's16_dew_fairy','s17_moon_fairy','s18_moon_goddess',
    's19_star_child','s20_star_fairy','s21_star_goddess']],
  ['spirits_dojo.png', 3, 1, 1248, 832, [
    's22_pebble_child','s23_rock_guard','s24_thunder_king']],
  ['spirits_flame.png', 3, 1, 1248, 832, [
    's25_flame_chick','s26_flame_wing','s27_flame_employer']],
];
// 修正一个文件名拼写（下方与实际生成保持一致）
SHEETS[4][5][2] = 's27_flame_emperor';

/** 边缘连通 flood-fill：把与边界连通的近白像素净化成纯白，内部白（羽毛/衬衫）保留 */
function purifyWhite(png) {
  const { width: w, height: h, data } = png;
  const visited = new Uint8Array(w * h);
  const q = [];
  const isNearWhite = o => data[o] > 232 && data[o+1] > 232 && data[o+2] > 232 &&
    (Math.max(data[o],data[o+1],data[o+2]) - Math.min(data[o],data[o+1],data[o+2])) < 16;
  const seed = (x, y) => {
    const i = y * w + x;
    if (visited[i]) return;
    if (isNearWhite(i*4)) { visited[i] = 1; q.push(i); }
  };
  for (let x=0;x<w;x++){ seed(x,0); seed(x,h-1); }
  for (let y=0;y<h;y++){ seed(0,y); seed(w-1,y); }
  let head = 0;
  while (head < q.length) {
    const i = q[head++], x = i % w, y = (i / w) | 0;
    const nb = [ x>0?i-1:-1, x<w-1?i+1:-1, y>0?i-w:-1, y<h-1?i+w:-1 ];
    for (const j of nb) if (j>=0 && !visited[j] && isNearWhite(j*4)) { visited[j]=1; q.push(j); }
  }
  for (const i of q) { const o=i*4; data[o]=255; data[o+1]=255; data[o+2]=255; data[o+3]=255; }
  return png;
}

/** 求非白主体 bbox（用于等比缩放居中） */
function subjectBBox(png) {
  const { width:w, height:h, data } = png;
  let minX=w, minY=h, maxX=-1, maxY=-1;
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const o=(y*w+x)*4;
    // 明显非白（含灰影），阈值保守
    if (data[o]<230 || data[o+1]<230 || data[o+2]<230) {
      if(x<minX)minX=x; if(x>maxX)maxX=x; if(y<minY)minY=y; if(y>maxY)maxY=y;
    }
  }
  if (maxX<0) return { x:0,y:0,w,h };
  return { x:minX, y:minY, w:maxX-minX+1, h:maxY-minY+1 };
}

function compose() {
  for (const [file, cols, rows, W, H, names] of SHEETS) {
    const sheet = new PNG({ width: W, height: H });
    // 全白初始化
    sheet.data.fill(255);
    const cw = Math.floor(W / cols), ch = Math.floor(H / rows);
    const pad = 0.06; // 四周留白比例，避免主体贴边被裁剪
    for (let k=0;k<names.length;k++) {
      const srcPath = path.join(CELLS, names[k] + '.png');
      if (!fs.existsSync(srcPath)) { console.log('MISSING', srcPath); continue; }
      let src = PNG.sync.read(fs.readFileSync(srcPath));
      purifyWhite(src);
      const bb = subjectBBox(src);
      const col = k % cols, row = Math.floor(k / cols);
      const cellX = col*cw, cellY = row*ch;
      const availW = cw*(1-2*pad), availH = ch*(1-2*pad);
      const scale = Math.min(availW/bb.w, availH/bb.h);
      const dw = Math.round(bb.w*scale), dh = Math.round(bb.h*scale);
      const dx = cellX + Math.round((cw-dw)/2), dy = cellY + Math.round((ch-dh)/2);
      // 双线性采样
      for (let y=0;y<dh;y++) for (let x=0;x<dw;x++) {
        const sx = bb.x + (x+0.5)/scale - 0.5, sy = bb.y + (y+0.5)/scale - 0.5;
        const x0=Math.max(0,Math.min(src.width-1,Math.floor(sx))), y0=Math.max(0,Math.min(src.height-1,Math.floor(sy)));
        const x1=Math.min(src.width-1,x0+1), y1=Math.min(src.height-1,y0+1);
        const fx=sx-x0, fy=sy-y0;
        const px=cellX+dx-cellX+x, py=cellY+dy-cellY+y; // = dx+x, dy+y
        const di=((py)*W+(px))*4;
        const p00=(y0*src.width+x0)*4, p10=(y0*src.width+x1)*4, p01=(y1*src.width+x0)*4, p11=(y1*src.width+x1)*4;
        for (let c=0;c<3;c++) {
          const a=src.data[p00+c]*(1-fx)+src.data[p10+c]*fx;
          const b=src.data[p01+c]*(1-fx)+src.data[p11+c]*fx;
          sheet.data[di+c]=Math.round(a*(1-fy)+b*fy);
        }
        sheet.data[di+3]=255;
      }
      console.log(`  ${file} cell ${k} ${names[k]}: bbox ${bb.w}x${bb.h} -> ${dw}x${dh}`);
    }
    const dest = path.join(OUT, file);
    fs.writeFileSync(dest, PNG.sync.write(sheet));
    console.log('WROTE', file, (fs.statSync(dest).size/1024).toFixed(0)+'KB');
  }
}
compose();
