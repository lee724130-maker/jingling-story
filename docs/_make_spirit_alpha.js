/* 把 27 张白底单只精灵转成透明底，再拼成 5 张透明底图集（覆盖生产 art）。
 * 算法：边缘连通 flood-fill 找背景（近白/中性白），alpha 置 0；
 *       边缘羽化——半白像素按亮度给半透明，避免锯齿白边；
 *       内部被包围的白（白肚子/白羽毛/高光）因不与边缘连通而保留。
 * 输出严格保持原图集文件名/尺寸/网格，兼容 SpiritArt CSS 裁切与 spiritCanvas cropCell。 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const CELLS = path.join(__dirname, 'spirit_cells');
const OUT = path.join(__dirname, 'sheet_alpha');
fs.mkdirSync(OUT, { recursive: true });

// [文件, 列, 行, 宽, 高, 单图列表, 是否清理底部地面投影]
const SHEETS = [
  ['spirits.png', 3, 2, 1024, 1024, ['s01_flamefox','s02_waterturtle','s03_leaffdeer','s04_thunderfox','s05_rockgolem','s06_windbird'], true],
  ['spirits2.png', 3, 2, 1024, 1024, ['s07_emberfox','s08_iceturtle','s09_shadowfox','s10_firelion','s11_glacierturtle','s12_ancienttree'], true],
  ['spirits_fairy.png', 3, 3, 1024, 1024, ['s13_bud_fairy','s14_bloom_fairy','s15_flower_goddess','s16_dew_fairy','s17_moon_fairy','s18_moon_goddess','s19_star_child','s20_star_fairy','s21_star_goddess'], false],
  ['spirits_dojo.png', 3, 1, 1248, 832, ['s22_pebble_child','s23_rock_guard','s24_thunder_king'], false],
  ['spirits_flame.png', 3, 1, 1248, 832, ['s25_flame_chick','s26_flame_wing','s27_flame_emperor'], false],
];

/** 边缘连通去白底 + 羽化。返回带 alpha 的 PNG。
 *  clearFootPad: 动物系精灵底部有渐变椭圆投影，需额外清理；岩石/妖精/炎凤系底部是本体，不清理。 */
function toAlpha(png, clearFootPad) {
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
  // 连通背景全透明
  for(const i of q) data[i*4+3]=0;
  // 边缘羽化：与透明背景相邻、但未判为背景的像素，按亮度渐降 alpha，消除白描边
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
      // 越接近白越透明；205→255 映射到 alpha 1→0
      data[o+3] = Math.round(data[o+3] * Math.max(0, (255-l)/50));
    }
  }
  // 底部地面投影清理：脚垫是渐变椭圆，中心是低饱和暖灰(lum≈182)，第一轮阈值232没抠到。
  // 只对底部 18% 区域的"低饱和暖灰"降 alpha；精灵主体(白肚子/羽毛)在中部/上部，不受影响。
  // 注：曾尝试底部脚垫强清理，但会误伤浅色脚爪/鹿腿（缺脚缺腿更糟），已回退。
  // 脚垫改由战斗页 .fighter-platform 深色椭圆阴影覆盖弱化。
  void clearFootPad;
  return png;
}

/** 求非透明主体 bbox */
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
  for(const [file,cols,rows,W,H,names,clearFootPad] of SHEETS){
    const sheet=new PNG({width:W,height:H});
    sheet.data.fill(0); // 全透明初始化
    const cw=Math.floor(W/cols), ch=Math.floor(H/rows);
    const pad=0.04;
    for(let k=0;k<names.length;k++){
      const srcPath=path.join(CELLS,names[k]+'.png');
      if(!fs.existsSync(srcPath)){ console.log('MISSING',srcPath); continue; }
      const src=toAlpha(PNG.sync.read(fs.readFileSync(srcPath)), clearFootPad);
      const bb=subjectBBox(src);
      const col=k%cols,row=Math.floor(k/cols);
      const availW=cw*(1-2*pad),availH=ch*(1-2*pad);
      const scale=Math.min(availW/bb.w,availH/bb.h);
      const dw=Math.round(bb.w*scale),dh=Math.round(bb.h*scale);
      const dx=Math.round((cw-dw)/2),dy=Math.round((ch-dh)/2);
      const baseX=col*cw+dx,baseY=row*ch+dy;
      for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){
        const sx=bb.x+(x+0.5)/scale-0.5, sy=bb.y+(y+0.5)/scale-0.5;
        const x0=Math.max(0,Math.min(src.width-1,Math.floor(sx))),y0=Math.max(0,Math.min(src.height-1,Math.floor(sy)));
        const x1=Math.min(src.width-1,x0+1),y1=Math.min(src.height-1,y0+1);
        const fx=sx-x0,fy=sy-y0;
        const di=((baseY+y)*W+(baseX+x))*4;
        const p00=(y0*src.width+x0)*4,p10=(y0*src.width+x1)*4,p01=(y1*src.width+x0)*4,p11=(y1*src.width+x1)*4;
        let a=0;
        for(let c=0;c<4;c++){
          const v00=src.data[p00+c],v10=src.data[p10+c],v01=src.data[p01+c],v11=src.data[p11+c];
          const top=v00*(1-fx)+v10*fx, bot=v01*(1-fx)+v11*fx;
          sheet.data[di+c]=Math.round(top*(1-fy)+bot*fy);
        }
      }
      console.log(`  ${file} cell ${k} ${names[k]}: bbox ${bb.w}x${bb.h} -> ${dw}x${dh}`);
    }
    const dest=path.join(OUT,file);
    fs.writeFileSync(dest,PNG.sync.write(sheet));
    console.log('WROTE',file,(fs.statSync(dest).size/1024).toFixed(0)+'KB');
  }
  // 二次精修：清理腿间/缝隙等「与边缘不连通」的内部白底块（见 _polish_spirit_alpha.js）
  const { polishCell } = require('./_polish_spirit_alpha');
  let cleared = 0;
  for (const [file,cols,rows] of SHEETS) {
    const fp = path.join(OUT,file);
    const png = PNG.sync.read(fs.readFileSync(fp));
    const cw=Math.floor(png.width/cols), ch=Math.floor(png.height/rows);
    for(let row=0;row<rows;row++)for(let col=0;col<cols;col++)
      cleared += polishCell(png.data,png.width,col*cw,row*ch,cw,ch);
    fs.writeFileSync(fp,PNG.sync.write(png));
  }
  console.log('INNER WHITE CLEARED',cleared,'px');
}
compose();
