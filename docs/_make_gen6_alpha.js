/* 第六世代：10 张白底单图 → 逐只抠透明 → 稀疏拼成第 6 张透明底图集 spirits_astral.png。
 * 算法与 _make_spirit_alpha.js 完全一致（边缘连通 flood-fill + 抗锯齿羽化，保留内部白），
 * 输出严格符合 SPIRIT_LAYOUT[5]={cols:3,rows:4} 与 SPIRIT_CELL sheet5 映射，覆盖生产 art。 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const CELLS = path.join(__dirname, 'spirit_cells_gen6');
const PROD = path.join(__dirname, '..', 'web', 'public', 'art', 'spirits_astral.png');
const PREVIEW = path.join(__dirname, 'spirits_astral_preview.png');

const NAMES = [
  'g01_frost_cub', 'g02_glacier_beast', 'g03_aurora_king',
  'g04_meteor_cub', 'g05_star_guard', 'g06_meteor_titan',
  'g07_dawn_chick', 'g08_cloud_wing', 'g09_dawn_pegasus',
  'g10_trinity'
];
const CELLS_POS = [
  [0,0], [0,1], [0,2],
  [1,0], [1,1], [1,2],
  [2,0], [2,1], [2,2],
  [0,3]
];
const COLS = 3, ROWS = 4, W = 1024, H = 1364;

/** 边缘连通去白底 + 羽化（与生产脚本同算法；不清理底部，冰/岩/火/传说系脚部是本体） */
function toAlpha(png) {
  const { width: w, height: h, data } = png;
  const lum = i => Math.min(data[i], data[i+1], data[i+2]);
  const isNeutral = i => Math.max(data[i],data[i+1],data[i+2]) - Math.min(data[i],data[i+1],data[i+2]) < 18;
  const visited = new Uint8Array(w*h);
  const q = [];
  const isBg = i => lum(i*4) > 232 && isNeutral(i*4);
  const seed = (x,y) => { const i=y*w+x; if(!visited[i] && isBg(i)){ visited[i]=1; q.push(i); } };
  for(let x=0;x<w;x++){ seed(x,0); seed(x,h-1); }
  for(let y=0;y<h;y++){ seed(0,y); seed(w-1,y); }
  let head=0;
  while(head<q.length){
    const i=q[head++], x=i%w, y=(i/w)|0;
    const nb=[x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1];
    for(const j of nb) if(j>=0 && !visited[j] && isBg(j)){ visited[j]=1; q.push(j); }
  }
  for(const i of q) data[i*4+3]=0;
  const fade = new Uint8Array(w*h);
  for(const i of q){
    const x=i%w, y=(i/w)|0;
    const nb=[x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1];
    for(const j of nb) if(j>=0 && !visited[j]) fade[j]=1;
  }
  for(let i=0;i<w*h;i++){
    if(!fade[i] || visited[i]) continue;
    const o=i*4, l=lum(o);
    if(l>205 && isNeutral(o) && data[o+3]>0){
      data[o+3] = Math.round(data[o+3] * Math.max(0, (255-l)/50));
    }
  }
  return png;
}

function subjectBBox(png){
  const { width:w, height:h, data }=png;
  let minX=w,minY=h,maxX=-1,maxY=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const o=(y*w+x)*4;
    if(data[o+3]>28){ if(x<minX)minX=x; if(x>maxX)maxX=x; if(y<minY)minY=y; if(y>maxY)maxY=y; }
  }
  if(maxX<0) return {x:0,y:0,w,h};
  return {x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1};
}

function compose(){
  const sheet=new PNG({width:W,height:H});
  sheet.data.fill(0);
  const cw=Math.floor(W/COLS), ch=Math.floor(H/ROWS);
  const pad=0.04;
  NAMES.forEach((name,k)=>{
    const srcPath=path.join(CELLS,name+'.png');
    if(!fs.existsSync(srcPath)){ console.log('MISSING',srcPath); return; }
    const src=toAlpha(PNG.sync.read(fs.readFileSync(srcPath)));
    const bb=subjectBBox(src);
    const [col,row]=CELLS_POS[k];
    const availW=cw*(1-2*pad), availH=ch*(1-2*pad);
    const scale=Math.min(availW/bb.w, availH/bb.h);
    const dw=Math.round(bb.w*scale), dh=Math.round(bb.h*scale);
    const dx=Math.round((cw-dw)/2), dy=Math.round((ch-dh)/2);
    const baseX=col*cw+dx, baseY=row*ch+dy;
    for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){
      const sx=bb.x+(x+0.5)/scale-0.5, sy=bb.y+(y+0.5)/scale-0.5;
      const x0=Math.max(0,Math.min(src.width-1,Math.floor(sx))), y0=Math.max(0,Math.min(src.height-1,Math.floor(sy)));
      const x1=Math.min(src.width-1,x0+1), y1=Math.min(src.height-1,y0+1);
      const fx=sx-x0, fy=sy-y0;
      const di=((baseY+y)*W+(baseX+x))*4;
      const p00=(y0*src.width+x0)*4, p10=(y0*src.width+x1)*4, p01=(y1*src.width+x0)*4, p11=(y1*src.width+x1)*4;
      for(let c=0;c<4;c++){
        const v00=src.data[p00+c],v10=src.data[p10+c],v01=src.data[p01+c],v11=src.data[p11+c];
        const top=v00*(1-fx)+v10*fx, bot=v01*(1-fx)+v11*fx;
        sheet.data[di+c]=Math.round(top*(1-fy)+bot*fy);
      }
    }
    console.log(`  cell ${k} ${name}: bbox ${bb.w}x${bb.h} -> ${dw}x${dh} @ [${col},${row}]`);
  });
  // 二次精修：清理腿间/缝隙等「与边缘不连通」的内部白底块（见 _polish_spirit_alpha.js）
  const { polishCell } = require('./_polish_spirit_alpha');
  let cleared=0;
  for(let row=0;row<ROWS;row++)for(let col=0;col<COLS;col++)
    cleared += polishCell(sheet.data,W,col*cw,row*ch,cw,ch);
  console.log('INNER WHITE CLEARED',cleared,'px');

  const buf=PNG.sync.write(sheet);
  fs.writeFileSync(PREVIEW,buf);
  fs.writeFileSync(PROD,buf);
  console.log('WROTE',PROD,(buf.length/1024).toFixed(0)+'KB');
}
compose();
