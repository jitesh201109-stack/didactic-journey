const $=id=>document.getElementById(id),cv=$('c'),g=cv.getContext('2d');
const W=1000,H=1400,uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const TOOLS={pencil:['✏️',3],pen:['🖊️',4],marker:['🖍️',14],hl:['🟨',28],eraser:['🧽',20],line:['╱',4],rect:['▭',4],oval:['◯',4],text:['T',6],hand:['✋',0]};
const sizes=Object.fromEntries(Object.entries(TOOLS).map(([k,v])=>[k,v[1]]));
let db,book,p=0,tool='pencil',undo=[],redo=[],cur=null,view={s:1,x:0,y:0},pen=false,pinch=null;
const pts=new Map(),pics={};

/* Storage */
const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const store=mode=>db.transaction('books',mode).objectStore('books');
const save=()=>{book.time=Date.now();return req(store('readwrite').put(book)).catch(()=>alert('Save nahi hua. Phone ki storage check karein.'))};

/* Drawing */
function image(src){
  if(!pics[src]){pics[src]=new Image();pics[src].onload=render;pics[src].src=src}
  return pics[src];
}
function stroke(x,o){
  x.save();x.strokeStyle=x.fillStyle=o.c;x.lineWidth=o.s;x.lineCap=x.lineJoin='round';
  const P=o.p||[],a=P[0],b=P[P.length-1];
  const path=()=>{x.beginPath();P.forEach((q,i)=>i?x.lineTo(q[0],q[1]):x.moveTo(q[0],q[1]));if(P.length===1)x.lineTo(a[0]+.1,a[1])};
  if(o.t==='img'){const im=image(o.src);if(im.complete)x.drawImage(im,o.x,o.y,o.w,o.h)}
  else if(o.t==='text'){x.font=o.s*6+'px system-ui';x.fillText(o.text,a[0],a[1])}
  else if(o.t==='line'){x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(b[0],b[1]);x.stroke()}
  else if(o.t==='rect')x.strokeRect(a[0],a[1],b[0]-a[0],b[1]-a[1]);
  else if(o.t==='oval'){x.beginPath();x.ellipse((a[0]+b[0])/2,(a[1]+b[1])/2,Math.abs(b[0]-a[0])/2,Math.abs(b[1]-a[1])/2,0,0,7);x.stroke()}
  else if(o.t==='hl'){x.globalAlpha=.35;path();x.stroke()}
  else if(o.t==='marker'){path();x.stroke()}
  else{ /* pen aur pencil: pressure se motai */
    const pencil=o.t==='pencil';
    (P.length>1?P.slice(1):P).forEach((q,i)=>{
      const s=P[i],w=o.s*(.4+1.2*q[2]);
      for(let j=0;j<(pencil?3:1);j++){
        const d=pencil?(j-1)*w*.3:0;
        x.globalAlpha=pencil?.3+.25*((i*7+j*3)%5)/5:1;x.lineWidth=pencil?w*.55:w;
        x.beginPath();x.moveTo(s[0]+d,s[1]-d);x.lineTo(q[0]+d+.1,q[1]-d);x.stroke();
      }
    });
  }
  x.restore();
}
function paper(x,type){
  x.fillStyle='#fff';x.fillRect(0,0,W,H);x.fillStyle='#cfd8e3';
  for(let i=50;i<H;i+=50){
    if(type==='lines'||type==='grid')x.fillRect(0,i,W,1.5);
    for(let j=50;j<W;j+=50){
      if(type==='dots')x.fillRect(j-2,i-2,4,4);
      if(type==='grid'&&i===50)x.fillRect(j,0,1.5,H);
    }
  }
}
function page(x,n){
  paper(x,book.paper);
  /* strokes alag layer par, taaki eraser kagaz ki lines na mitaye */
  const l=document.createElement('canvas');l.width=W;l.height=H;
  const y=l.getContext('2d');book.pages[n].forEach(o=>{
    if(o.t==='eraser'){y.save();y.globalCompositeOperation='destination-out';stroke(y,{...o,t:'marker',c:'#000'});y.restore()}
    else stroke(y,o);
  });
  if(cur&&n===p){
    if(cur.t==='eraser'){y.globalCompositeOperation='destination-out';stroke(y,{...cur,t:'marker'})}
    else stroke(y,cur);
  }
  x.drawImage(l,0,0);
}
let queued=false;
function render(){
  if(queued||!book)return;queued=true;
  requestAnimationFrame(()=>{
    queued=false;if(!book)return;
    g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,cv.width,cv.height);
    const d=devicePixelRatio;g.setTransform(view.s*d,0,0,view.s*d,view.x*d,view.y*d);
    page(g,p);
    $('pno').textContent=p+1+' / '+book.pages.length;
  });
}
function fit(){
  if(!cv.clientWidth)return;
  cv.width=cv.clientWidth*devicePixelRatio;cv.height=cv.clientHeight*devicePixelRatio;
  const s=Math.min(cv.clientWidth/W,cv.clientHeight/H)*.96;
  view={s,x:(cv.clientWidth-W*s)/2,y:(cv.clientHeight-H*s)/2};render();
}

/* Touch: ungli ya stylus se likhein, do ungliyon se zoom */
const screen=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
const world=e=>{const[x,y]=screen(e);return[(x-view.x)/view.s,(y-view.y)/view.s,e.pointerType==='pen'?e.pressure:.5]};
function commit(o){undo.push([p,book.pages[p]]);book.pages[p]=[...book.pages[p],o];redo=[];save();render()}
cv.onpointerdown=e=>{
  cv.setPointerCapture(e.pointerId);
  if(e.pointerType==='pen')pen=true;
  pts.set(e.pointerId,screen(e));
  if(pts.size>1){cur=null;pinch=null;render();return}
  if(tool==='hand'||(pen&&e.pointerType==='touch'))return;
  const q=world(e);
  if(tool==='text'){
    pts.clear();const text=prompt('Text likhein');
    if(text)commit({t:'text',text,p:[q],c:$('color').value,s:sizes.text});
    return;
  }
  cur={t:tool,p:[q],c:$('color').value,s:sizes[tool],id:e.pointerId};
  render();
};
cv.onpointermove=e=>{
  if(!pts.has(e.pointerId))return;
  const old=pts.get(e.pointerId),now=screen(e);pts.set(e.pointerId,now);
  if(pts.size===2){
    const[a,b]=[...pts.values()],mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2,d=Math.hypot(a[0]-b[0],a[1]-b[1])||1;
    if(pinch){
      const s=Math.max(.2,Math.min(6,view.s*d/pinch.d)),k=s/view.s;
      view={s,x:mx-(pinch.x-view.x)*k,y:my-(pinch.y-view.y)*k};
    }
    pinch={x:mx,y:my,d};
  }else if(cur&&cur.id===e.pointerId)cur.p.push(world(e));
  else if(!cur&&!pinch){view.x+=now[0]-old[0];view.y+=now[1]-old[1]}
  render();
};
cv.onpointerup=cv.onpointercancel=e=>{
  pts.delete(e.pointerId);
  if(cur&&cur.id===e.pointerId){const{id,...o}=cur;cur=null;commit(o)}
  if(!pts.size)pinch=null;
};

/* Home */
async function home(){
  if(book){
    const t=document.createElement('canvas');t.width=250;t.height=350;
    const x=t.getContext('2d');x.scale(.25,.25);page(x,0);book.thumb=t.toDataURL('image/jpeg',.7);
    await save();book=null;
  }
  $('editor').hidden=true;$('home').hidden=false;
  const list=(await req(store('readonly').getAll())).sort((a,b)=>b.time-a.time);
  const add=document.createElement('button');add.className='new cover';add.textContent='＋';add.setAttribute('aria-label','Naya notebook');
  add.onclick=()=>open({id:uid(),title:'Nayi notebook',paper:'plain',pages:[[]]});
  $('books').replaceChildren(add,...list.map(b=>{
    const d=document.createElement('div');d.className='book';
    d.innerHTML='<button class="cover"></button><p></p><button class="del" aria-label="Hatao">🗑</button>';
    const c=d.querySelector('.cover');if(b.thumb)c.style.backgroundImage=`url(${b.thumb})`;
    c.onclick=()=>open(b);d.querySelector('p').textContent=b.title;
    d.querySelector('.del').onclick=async()=>{if(confirm(b.title+' hata dein?')){await req(store('readwrite').delete(b.id));home()}};
    return d;
  }));
}
function open(b){
  book=b;p=0;undo=[];redo=[];cur=null;pts.clear();
  $('title').value=b.title;$('paper').value=b.paper;
  $('home').hidden=true;$('editor').hidden=false;save();fit();
}

/* Controls */
function pick(t){
  tool=t;$('size').value=sizes[t]||1;
  [...$('tools').children].forEach(b=>b.classList.toggle('on',b.dataset.t===t));
}
Object.entries(TOOLS).forEach(([t,[icon]])=>{
  const b=document.createElement('button');b.textContent=icon;b.dataset.t=t;b.setAttribute('aria-label',t);
  b.onclick=()=>pick(t);$('tools').append(b);
});
['#20242c','#d33b3b','#e8871e','#f2c500','#2e8b57','#2467c9','#7a48b8'].forEach(c=>{
  const b=document.createElement('button');b.style.background=c;b.setAttribute('aria-label',c);
  b.onclick=()=>$('color').value=c;$('colors').append(b);
});
function step(from,to){
  const h=from.pop();if(!h)return;
  to.push([h[0],book.pages[h[0]]]);p=h[0];book.pages[p]=h[1];save();render();
}
$('undo').onclick=()=>step(undo,redo);
$('redo').onclick=()=>step(redo,undo);
$('size').oninput=e=>sizes[tool]=+e.target.value;
$('title').onchange=e=>{book.title=e.target.value||'Notebook';save()};
$('paper').onchange=e=>{book.paper=e.target.value;save();render()};
$('back').onclick=home;
$('prev').onclick=()=>{if(p){p--;render()}};
$('next').onclick=()=>{if(p<book.pages.length-1){p++;render()}};
$('add').onclick=()=>{book.pages.splice(++p,0,[]);undo=[];redo=[];save();render()};
$('imp').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{
    const im=new Image();im.src=URL.createObjectURL(f);await im.decode();
    const k=Math.min(900/im.width,1300/im.height,1),c=document.createElement('canvas');
    c.width=im.width*k;c.height=im.height*k;c.getContext('2d').drawImage(im,0,0,c.width,c.height);
    commit({t:'img',src:c.toDataURL(),x:50,y:50,w:c.width,h:c.height});
  }catch{alert('Ye photo nahi khuli. JPG ya PNG chunein.')}
};
$('png').onclick=()=>{
  const c=document.createElement('canvas');c.width=W;c.height=H;page(c.getContext('2d'),p);
  const a=document.createElement('a');a.href=c.toDataURL();a.download=book.title+'-'+(p+1)+'.png';a.click();
};

/* Install aur offline */
let prompter;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompter=e;$('install').hidden=false});
$('install').onclick=()=>{prompter.prompt();$('install').hidden=true};
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
new ResizeObserver(()=>{if(book)fit()}).observe(cv);
const r=indexedDB.open('sketchleaf',1);
r.onupgradeneeded=()=>r.result.createObjectStore('books',{keyPath:'id'});
r.onsuccess=()=>{db=r.result;pick('pencil');home()};
