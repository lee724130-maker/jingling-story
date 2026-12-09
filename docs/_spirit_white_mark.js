/* 在放大审计图上用红框标出「内部纯白块」区域，人工区分背景白 vs 本体白。
 * 运行：node docs/_spirit_white_mark.js（需 5180） */
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');
const fs = require('fs');
const { PNG } = require('pngjs');
const { chromium } = require('../tools/playwright-core');

function loadGamedata() {
  const r = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'shared', 'gamedata.ts')], bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent' });
  const m = new Module('gd', module);
  m.filename = path.join(__dirname, '_gd.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(r.outputFiles[0].text, m.filename);
  return m.exports;
}

function regions(png, x0, y0, cw, ch) {
  const { width: W, data } = png, N = cw * ch;
  const white = new Uint8Array(N);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = ((y0 + y) * W + (x0 + x)) * 4;
    if (data[i+3] > 128 && Math.min(data[i],data[i+1],data[i+2]) > 246 && Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2]) < 10) white[y*cw+x]=1;
  }
  const seen = new Uint8Array(N), out = [];
  for (let s=0;s<N;s++) {
    if (!white[s]||seen[s]) continue;
    const st=[s]; seen[s]=1; let n=0,minX=cw,maxX=0,minY=ch,maxY=0;
    while(st.length){const i=st.pop(),x=i%cw,y=(i/cw)|0;n++;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
      for(const j of [x>0?i-1:-1,x<cw-1?i+1:-1,y>0?i-cw:-1,y<ch-1?i+cw:-1]) if(j>=0&&white[j]&&!seen[j]){seen[j]=1;st.push(j);}}
    if (minX===0||maxX===cw-1||minY===0||maxY===ch-1) continue;
    if (n>=300) out.push({n,x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1});
  }
  return out.sort((a,b)=>b.n-a.n).slice(0,4);
}

(async () => {
  const gd = loadGamedata();
  const art = path.join(__dirname,'..','web','public','art');
  const cache = {};
  const ids = Object.keys(gd.MONSTERS).map(Number);
  const marks = {};
  for (const id of ids) {
    const [col,row,sheet=0]=gd.SPIRIT_CELL[id], file=gd.SPIRIT_SHEETS[sheet].split('/').pop();
    if(!cache[file]) cache[file]=PNG.sync.read(fs.readFileSync(path.join(art,file)));
    const p=cache[file], {cols,rows}=gd.SPIRIT_LAYOUT[sheet], cw=Math.floor(p.width/cols), ch=Math.floor(p.height/rows);
    const rs=regions(p,col*cw,row*ch,cw,ch);
    if(rs.length) marks[id]=rs.map(r=>({left:+(r.x/cw*100).toFixed(1),top:+(r.y/ch*100).toFixed(1),w:+(r.w/cw*100).toFixed(1),h:+(r.h/ch*100).toFixed(1),n:r.n}));
  }
  fs.writeFileSync(path.join(__dirname,'_white_marks.json'),JSON.stringify(marks,null,2));

  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:1200,height:900},deviceScaleFactor:2});
  await page.goto('http://localhost:5180/',{waitUntil:'domcontentloaded'});
  for(let part=0;part<4;part++){
    const chunk=ids.slice(part*12,part*12+12);
    const html=`<!doctype html><meta charset="utf-8"><style>
      body{margin:0;background:#14141c;font:14px sans-serif;color:#eee;padding:14px}
      .g{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
      .c{position:relative;display:flex;flex-direction:column;align-items:center;background:repeating-conic-gradient(#26263a 0% 25%,#33334a 0% 50%) 0 0/20px 20px;outline:1px solid #555}
      .art{width:260px;height:260px;background-repeat:no-repeat;background-color:transparent}
      .mark{position:absolute;border:2px solid #ff3344;box-sizing:border-box;pointer-events:none}
      .tag{position:absolute;background:#ff3344;color:#fff;font-size:10px;padding:0 3px}
      .lbl{background:#14141c;padding:2px 8px;color:#ffcc66;font-weight:bold}
    </style><div class="g">${chunk.map(id=>{
      const [col,row,sheet=0]=gd.SPIRIT_CELL[id],{cols,rows}=gd.SPIRIT_LAYOUT[sheet];
      const px=cols>1?(col/(cols-1)*100).toFixed(4):'0', py=rows>1?(row/(rows-1)*100).toFixed(4):'0';
      const file=gd.SPIRIT_SHEETS[sheet].split('/').pop();
      const ms=marks[id]||[];
      return `<div class="c"><div class="art" style="background-image:url('/art/${file}');background-size:${cols*100}% ${rows*100}%;background-position:${px}% ${py}%"></div>
        ${ms.map((m,i)=>`<div class="mark" style="left:${m.left}%;top:${m.top}%;width:${m.w}%;height:${m.h}%"></div><div class="tag" style="left:${m.left}%;top:${m.top}%">${m.n}</div>`).join('')}
        <div class="lbl">#${id} ${gd.MONSTERS[id].name}</div></div>`;
    }).join('')}</div>`;
    await page.setContent(html,{waitUntil:'load'}); await page.waitForTimeout(350);
    await page.screenshot({path:path.join(__dirname,`_spirit_mark_${part+1}.png`),fullPage:true});
  }
  await browser.close();
  console.log('MARKS SAVED docs/_spirit_mark_1..4.png + _white_marks.json');
})().catch(e=>{console.error(e);process.exit(1);});
