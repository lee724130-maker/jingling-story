/* 第六世代：10 张白底单图 → 程序化拼成第 6 张图集 spirits_astral.png（3列×4行）。
 * 关键约束（与 _assemble_spirit_sheets.js 一致）：
 *   1) 纯白背景（>232 中性白净化为 255，供后续 flood-fill 抠图）；
 *   2) 精灵居中、不越格、四周留白；
 *   3) 网格 3×4：列 0/1/2 = 霜寒/星陨/曦光链，行 0/1/2 = 一/二/三形态，行 3 = 馆主；
 *   4) 输出 1024×1365（3 列宽 341，4 行高 341），CSS 百分比裁切 + canvas naturalWidth/cols 双重依赖。 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const CELLS = path.join(__dirname, 'spirit_cells_gen6');
const OUT = path.join(__dirname, 'sheet_gen6');
fs.mkdirSync(OUT, { recursive: true });

const COLS = 3, ROWS = 4, W = 1024, H = 1364;
const NAMES = [
  'g01_frost_cub', 'g02_glacier_beast', 'g03_aurora_king',
  'g04_meteor_cub', 'g05_star_guard', 'g06_meteor_titan',
  'g07_dawn_chick', 'g08_cloud_wing', 'g09_dawn_pegasus',
  'g10_trinity'
];
// 稀疏布局：SPIRIT_CELL 定义的 [col,row] 与 NAMES 顺序一致
const CELLS_POS = [
  [0,0], [0,1], [0,2],
  [1,0], [1,1], [1,2],
  [2,0], [2,1], [2,2],
  [0,3]
];

function purifyWhite(png) {
  const { width: w, height: h, data } = png;
  const visited = new Uint8Array(w * h);
  const q = [];
  const isNearWhite = o => data[o] > 232 && data[o+1] > 232 && data[o+2] > 232 &&
    (Math.max(data[o],data[o+1],data[o+2]) - Math.min(data[o],data[o+1],data[o+2])) < 16;
  const seed = (x, y) => { const i = y*w+x; if (visited[i]) return; if (isNearWhite(i*4)) { visited[i]=1; q.push(i); } };
  for (let x=0;x<w;x++){ seed(x,0); seed(x,h-1); }
  for (let y=0;y<h;y++){ seed(0,y); seed(w-1,y); }
  let head=0;
  while (head<q.length) {
    const i=q[head++], x=i%w, y=(i/w)|0;
    const nb=[ x>0?i-1:-1, x<w-1?i+1:-1, y>0?i-w:-1, y<h-1?i+w:-1 ];
    for (const j of nb) if (j>=0 && !visited[j] && isNearWhite(j*4)) { visited[j]=1; q.push(j); }
  }
  for (const i of q) { const o=i*4; data[o]=255; data[o+1]=255; data[o+2]=255; data[o+3]=255; }
  return png;
}

function subjectBBox(png) {
  const { width:w, height:h, data } = png;
  let minX=w, minY=h, maxX=-1, maxY=-1;
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const o=(y*w+x)*4;
    if (data[o]<230 || data[o+1]<230 || data[o+2]<230) {
      if(x<minX)minX=x; if(x>maxX)maxX=x; if(y<minY)minY=y; if(y>maxY)maxY=y;
    }
  }
  if (maxX<0) return { x:0,y:0,w,h };
  return { x:minX, y:minY, w:maxX-minX+1, h:maxY-minY+1 };
}

function compose() {
  const sheet = new PNG({ width: W, height: H });
  sheet.data.fill(255);
  const cw = Math.floor(W / COLS), ch = Math.floor(H / ROWS);
  const pad = 0.06;
  NAMES.forEach((name, k) => {
    const srcPath = path.join(CELLS, name + '.png');
    if (!fs.existsSync(srcPath)) { console.log('MISSING', srcPath); return; }
    const src = PNG.sync.read(fs.readFileSync(srcPath));
    purifyWhite(src);
    const bb = subjectBBox(src);
    const [col, row] = CELLS_POS[k];
    const cellX = col*cw, cellY = row*ch;
    const availW = cw*(1-2*pad), availH = ch*(1-2*pad);
    const scale = Math.min(availW/bb.w, availH/bb.h);
    const dw = Math.round(bb.w*scale), dh = Math.round(bb.h*scale);
    const dx = cellX + Math.round((cw-dw)/2), dy = cellY + Math.round((ch-dh)/2);
    for (let y=0;y<dh;y++) for (let x=0;x<dw;x++) {
      const sx = bb.x + (x+0.5)/scale - 0.5, sy = bb.y + (y+0.5)/scale - 0.5;
      const x0=Math.max(0,Math.min(src.width-1,Math.floor(sx))), y0=Math.max(0,Math.min(src.height-1,Math.floor(sy)));
      const x1=Math.min(src.width-1,x0+1), y1=Math.min(src.height-1,y0+1);
      const fx=sx-x0, fy=sy-y0;
      const px=dx+x, py=dy+y;
      const di=(py*W+px)*4;
      const p00=(y0*src.width+x0)*4, p10=(y0*src.width+x1)*4, p01=(y1*src.width+x0)*4, p11=(y1*src.width+x1)*4;
      for (let c=0;c<3;c++) {
        const a=src.data[p00+c]*(1-fx)+src.data[p10+c]*fx;
        const b=src.data[p01+c]*(1-fx)+src.data[p11+c]*fx;
        sheet.data[di+c]=Math.round(a*(1-fy)+b*fy);
      }
      sheet.data[di+3]=255;
    }
    console.log(`  cell ${k} ${name}: bbox ${bb.w}x${bb.h} -> ${dw}x${dh} @ [${col},${row}]`);
  });
  const dest = path.join(OUT, 'spirits_astral.png');
  fs.writeFileSync(dest, PNG.sync.write(sheet));
  console.log('WROTE', dest, (fs.statSync(dest).size/1024).toFixed(0)+'KB');
}
compose();
