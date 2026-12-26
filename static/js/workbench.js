// Board coordinates are shared by the two renderers. The original geometry never
// changes, so turning a component repeatedly cannot accumulate pin drift.
const rfootprints={
 battery:[1.34,1.4], res:[1.1,.33], led:[.71,.46], switch:[1.1,.69],
 house:[1.91,1.65], traffic:[1.2,1.27], sensor:[.96,.81], control:[1.24,.87], actuator:[.96,.81]
};
function rsize(part){
 const [x,y]=rfootprints[part.type];
 const a=part.deg*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
 return [x*c+y*s,y*c+x*s];
}
function rtransform(part,[x,y,z]){
 const dx=x-part.origin.x,dy=y-part.origin.y;
 const c=Math.cos(part.angle),s=Math.sin(part.angle);
 return [part.x+dx*c-dy*s,part.y+dx*s+dy*c,z];
}
function rplace(part,[x,y,deg]){
 Object.assign(part,{x,y,deg,angle:deg*Math.PI/180});
 for(const id of part.terminals){
  const port=rconf.ports[id];
  port.p=rtransform(part,rconf.base.ports[id].p);
  port.angle=part.angle;
 }
}
function rinitBoard(saved){
 const base={...rconf};
 rconf.base=base;
 rconf.ports={};
 rconf.parts=base.parts.map(origin=>{
  const {id,type}=origin,key=id||type;
  const terminals=origin.pins||({
   battery:rpowerPorts,res:[id+'a',id+'b'],led:[id+'+',id+'-'],switch:['sa','sb'],
   house:['l1+','l1-'],traffic:base.branches.flatMap(({l})=>[l+'+',l+'-'])
  })[type];
  const part={...origin,key,origin,terminals};
  for(const pin of terminals)rconf.ports[pin]={...base.ports[pin],owner:key};
  const pose=type==='battery'?null:saved?.layout?.[key];
  rplace(part,pose??[origin.x,origin.y,0]);
  return part;
 });
 rr.selected=rconf.parts.find(p=>p.type!=='battery').key;
 rr.colors={...saved?.colors};
 rr.paint='';
}
function rlayout(){
 const result={};
 for(const {key,x,y,deg,origin} of rconf.parts){
  if(key!=='battery'&&(x!==origin.x||y!==origin.y||deg))result[key]=[x,y,deg];
 }
 return result;
}
function ractivePart(){
 return rconf.parts.find(p=>p.key===rr.selected&&p.type!=='battery');
}
function ravailable(part,x,y,deg){
 // Test along both components' local axes, including diagonal orientations.
 const angle=deg*Math.PI/180;
 const extent=(type,a)=>{
  const [w,d]=rfootprints[type];
  return Math.abs(w*Math.cos(a))+Math.abs(d*Math.sin(a));
 };
 return rconf.parts.every(other=>{
  if(other===part)return true;
  return [angle,angle+Math.PI/2,other.angle,other.angle+Math.PI/2].some(axis=>{
   const gap=Math.abs((x-other.x)*Math.cos(axis)+(y-other.y)*Math.sin(axis));
   return gap>=extent(part.type,angle-axis)+extent(other.type,other.angle-axis)+.03;
  });
 });
}
function rmovePart(part,x,y,deg){
 if(!part||part.type==='battery')return false;
 const [w,d]=rsize({...part,deg});
 const clamp=(n,min,max)=>Math.round(Math.min(max,Math.max(min,n))*100)/100;
 x=clamp(x,w-5.85,5.85-w);
 y=clamp(y,d+(rconf.automation?-.86:-3.8),3.8-d);
 const allowed=ravailable(part,x,y,deg);
 $('#rmoveHint').textContent=allowed?rmoveHelp:'Burada başka bir parça var. Boş bir yer seç.';
 $('#rmoveHint').classList.toggle('blocked',!allowed);
 if(!allowed||x===part.x&&y===part.y&&deg===part.deg)return false;
 rplace(part,[x,y,deg]);
 return true;
}
function rcommitAppearance(){
 rsaveLevel();
 rrefresh();
 rdraw();
}
function rturn(step){
 const part=ractivePart();
 if(rr.drag||repairBusy||rr.mode!=='move'||!part)return;
 if(rmovePart(part,part.x,part.y,(part.deg+360+step)%360))rcommitAppearance();
}
function rpaintWire(i,color=rr.paint){
 if(!rr.w[i]||repairBusy)return;
 const key=rwireKey(rr.w[i]);
 if(color)rr.colors[key]=color;
 else delete rr.colors[key];
 rcommitAppearance();
}
const rmoveHelp='Parçayı sürükle. Oklarla döndür. Pil sabit.';
const rcolors=[
 ['Otomatik',''],['Kırmızı','#e53b48'],['Turuncu','#ff862f'],['Sarı','#ffcf30'],['Yeşil','#13b876'],
 ['Mavi','#288aff'],['Mor','#9358ef'],['Pembe','#ff61bc'],['Beyaz','#f8fafc'],['Siyah','#263246']
];
function rtoolsMarkup(plans){
 const modeButton=(id,text,short,path,hide=false)=>`<button type="button" class="rl-btn rl-btn-sm rl-btn-ghost" id="${id}" aria-label="${text}" title="${text}" ${hide?'hidden':''}>
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${path}"/></svg><span class="rmode-label">${text}</span><span class="rmode-short" aria-hidden="true">${short}</span></button>`;
 return `<div class="rbench" id="rbench">
  <div class="rwiring" role="group" aria-label="Atölye araçları">
   ${modeButton('rmode','Kablo bağla','Bağla','M3 9V5h6v4zM6 9v6a3 3 0 0 0 6 0V9a3 3 0 0 1 6 0v6M15 15h6v4h-6z',plans)}
   ${modeButton('rremove','Kablo çıkar','Çıkar','M5 4l14 16M5 20L19 4',plans)}
   ${modeButton('rpaint','Kablo rengi','Renk','M12 3a9 9 0 1 0 0 18c4 0 1-5 4-5h2c5 0 4-13-6-13zM7 12h1M10 8h1M15 9h1')}
   ${modeButton('rmove','Taşı ve döndür','Taşı','M3 12h18M12 3v18M9 6l3-3 3 3M6 9l-3 3 3 3M18 9l3 3-3 3M9 18l3 3 3-3')}
  </div>
  <button id="rOpenConnections" type="button" class="rl-btn rl-btn-sm rl-btn-outline" aria-haspopup="dialog" data-rdialog="rConnections">Bağlantılar <span id="rwireCount"></span></button>
  <div class="rpaintTools" id="rpaintTools" role="group" aria-label="Kablo renkleri">
   ${rcolors.map(([label,color])=>`<button type="button" class="rchip" title="${label}" aria-label="${label}" data-paint="${color}" style="--swatch:${color||'transparent'}">${color?'':'Oto'}</button>`).join('')}
   <label class="rcustom" title="Özel renk"><input id="rcustom" aria-label="Özel kablo rengi" type="color" value="#0eb3b7"></label>
  </div>
  <div class="rmoveTools" id="rmoveTools" hidden>
   <select id="rpartChoice" aria-label="Taşınacak parça">${rconf.parts.filter(p=>p.type!=='battery').map(p=>`<option value="${p.key}">${esc(rpartName(p))}</option>`).join('')}</select>
   <button type="button" class="rl-btn rl-btn-sm" id="rleft" title="Sola döndür (Shift + R)" aria-label="90 derece sola döndür">↶</button>
   <output id="rdegrees" aria-live="polite"></output>
   <button type="button" class="rl-btn rl-btn-sm" id="rright" title="Sağa döndür (R)" aria-label="90 derece sağa döndür">↷</button>
   <button type="button" class="rl-btn rl-btn-sm rl-btn-ghost" id="rrestore" title="Yalnızca parça konumlarını ve açılarını geri al">İlk yerleşim</button>
  </div>
  <p id="rmoveHint" role="status"></p>
 </div>`;
}
function rrefreshTools(){
 const moving=rr.mode==='move',painting=rr.mode==='paint';
 $('#rmoveTools').hidden=!moving;
 $('#rhandle').hidden=!moving;
 const sceneHint=$('#rsceneHint');
 sceneHint.textContent=moving?'Ok tuşlarıyla taşı · R ile döndür · Boş alanda kamerayı çevir':painting?'Birden fazla kabloyu aynı renge boyayabilirsin.':sceneHint.dataset.regular;
 $('#rpaintTools').hidden=!painting&&(rr.mode!=='connect'||RL[rr.i].activity?.kind==='plans');
 $('#rscene').parentElement.classList.toggle('moving',moving);
 const hint=$('#rmoveHint');
 hint.hidden=rr.mode==='connect';
 hint.classList.remove('blocked');
 hint.textContent=moving?rmoveHelp:painting?'Bir renk seç, sonra kabloya dokun.':'Çıkarmak istediğin kabloya dokun.';
 $('#rpartChoice').value=rr.selected;
 $('#rdegrees').textContent=ractivePart().deg+'°';
 $('#rrestore').disabled=!Object.keys(rlayout()).length;
 for(const button of document.querySelectorAll('[data-paint]'))button.setAttribute('aria-pressed',rr.paint===button.dataset.paint);
 const custom=$('.rcustom');
 custom.classList.toggle('active',!rcolors.some(([,c])=>c===rr.paint));
 custom.style.setProperty('--chosen',rr.paint||'transparent');
}
function rbindTools(cv,plans){
 const choose=mode=>{
  if(repairBusy||rr.drag||rr.mode===mode)return;
  rr.mode=mode;
  rr.pick=null;
  if(mode==='paint'&&!rr.paint)rr.paint=rcolors[4][1];
  rrefresh();rdraw();
 };
 for(const [id,mode] of [['#rmode','connect'],['#rremove','delete'],['#rmove','move'],['#rpaint','paint']]){
  $(id).onclick=()=>choose(plans&&rr.mode===mode?'connect':mode);
 }
 for(const b of document.querySelectorAll('[data-paint]'))b.onclick=()=>{rr.paint=b.dataset.paint;rrefreshTools()};
 $('#rcustom').oninput=e=>{rr.paint=e.target.value;rrefreshTools()};
 $('#rpartChoice').onchange=e=>{
  rr.selected=e.target.value;
  rrefreshTools();rdraw();cv.focus({preventScroll:true});
 };
 rbindHandle();
 $('#rleft').onclick=()=>rturn(-90);
 $('#rright').onclick=()=>rturn(90);
 $('#rrestore').onclick=()=>{
  if(rr.drag||repairBusy)return;
  for(const p of rconf.parts)rplace(p,[p.origin.x,p.origin.y,0]);
  if(rr.focus)$('#rfit').click();
  rcommitAppearance();
 };
 $('.rwork').onkeydown=e=>{
  if(rr.mode!=='move'||repairBusy||rr.drag||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('select,input,textarea'))return;
  const part=ractivePart(),step=e.shiftKey ? .5 : .1;
  const delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key];
  if(delta){
   e.preventDefault();
   const c=Math.cos(rr.theta),s=Math.sin(rr.theta);
   if(rmovePart(part,part.x+c*delta[0]+s*delta[1],part.y-s*delta[0]+c*delta[1],part.deg))rcommitAppearance();
  }else if(e.key.toLowerCase()==='r'){e.preventDefault();rturn(e.shiftKey?-90:90)}
  else if(e.key==='Escape')choose('connect');
 };
}

// Pick the actual mesh in WebGL. In the canvas fallback use its projected
// footprint at several heights, including the pins of thin components.
function rpartAt(cv,p){
 if(cv.dataset.renderer==='webgl')return window.Robo3D.pickPart(cv,p);
 let closest,dist=Infinity;
 for(const part of rconf.parts){
  const [w,d]=rfootprints[part.type],height=repairParts[part.type].height;
  const c=Math.cos(part.angle),s=Math.sin(part.angle);
  for(let z=.42;z<height+.12;z+=.18){
   const [x,y]=rr.plane(p,z);
   const dx=Math.abs((x-part.x)*c+(y-part.y)*s),dy=Math.abs((y-part.y)*c-(x-part.x)*s);
   if(dx>w+.06||dy>d+.08)continue;
   const score=Math.hypot(dx/w,dy/d);
   if(score<dist){closest={key:part.key,z};dist=score}
  }
 }
 return closest;
}
function rbeginMove(cv,p){
 const hit=rpartAt(cv,p);
 if(!hit)return;
 if(hit.key==='battery'){
  $('#rmoveHint').textContent='Pil sabit. Diğer parçaları taşıyabilirsin.';
  return {locked:true};
 }
 rr.selected=hit.key;
 const part=ractivePart();
 const start=rr.plane(p,hit.z);
 rrefreshTools();
 rdraw();
 cv.focus({preventScroll:true});
 return {part,z:hit.z,start,pose:[part.x,part.y,part.deg]};
}
function rdragMove(drag,p){
 const {part,z,start,pose}=drag;
 if(!part)return;
 const q=rr.plane(p,z);
 const snap=n=>Math.round(n*20)/20;
 const x=snap(pose[0]+q[0]-start[0]),y=snap(pose[1]+q[1]-start[1]);
 if(rmovePart(part,x,y,part.deg)){
  drag.changed=true;
  if(!rr.drawFrame){
   const scene=rr;
   scene.drawFrame=requestAnimationFrame(()=>{
    scene.drawFrame=null;
    if(rr===scene&&$('#rscene'))rdraw();
   });
  }
 }
}
function rendMove(drag,cancel=false){
 if(!drag?.changed)return;
 if(cancel)rplace(drag.part,drag.pose);
 else rsaveLevel();
 rrefresh();rdraw();
}
function rselection(canvas,project){
 const outline=$('#rselection');
 if(!outline)return;
 const part=ractivePart();
 outline.style.display=rr.mode==='move'?'block':'none';
 if(rr.mode!=='move')return;
 const [w,d]=rfootprints[part.type];
 outline.setAttribute('viewBox',`0 0 ${canvas.width} ${canvas.height}`);
 const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>
  project(rtransform(part,[part.origin.x+a*(w+.09),part.origin.y+b*(d+.09),.38])).slice(0,2));
 outline.querySelector('polygon').setAttribute('points',points.map(p=>p.join(',')).join(' '));
 const handle=$('#rhandle'),line=outline.querySelector('line');
 const [x,y]=project([part.x,part.y,.38]);
 const scale=canvas.width/canvas.clientWidth;
 let hx=x,hy=Math.max(...points.map(p=>p[1]))+30*scale;
 if(hy>canvas.height-20*scale){
  hx=Math.min(canvas.width-20*scale,Math.max(...points.map(p=>p[0]))+30*scale);
  hy=Math.min(y,canvas.height-20*scale);
 }
 if(rr.drag?.turn){
  [hx,hy]=rr.drag.pointer;
 }
 handle.style.left=hx/canvas.width*100+'%';
 handle.style.top=hy/canvas.height*100+'%';
 for(const [key,n] of Object.entries({x1:x,y1:y,x2:hx,y2:hy}))line.setAttribute(key,n);
 rr.pivot=[x,y];
}

function rbindHandle(){
 const handle=$('#rhandle'),cv=$('#rscene');
 const point=e=>{
  const rect=cv.getBoundingClientRect();
  return [(e.clientX-rect.left)*cv.width/rect.width,(e.clientY-rect.top)*cv.height/rect.height];
 };
 const angle=([x,y],[cx,cy])=>Math.atan2(y-cy,x-cx)*180/Math.PI;
 handle.onpointerdown=e=>{
  if(rr.drag||repairBusy||e.button!==0||!e.isPrimary||!rr.pivot)return;
  const part=ractivePart(),start=point(e);
  rr.drag={turn:true,id:e.pointerId,pivot:rr.pivot,start,pointer:start,
   placement:{part,pose:[part.x,part.y,part.deg]}};
  handle.setPointerCapture(e.pointerId);
 };
 handle.onpointermove=e=>{
  const drag=rr.drag;
  if(!drag?.turn||drag.id!==e.pointerId)return;
  const pointer=point(e),{start,placement,pivot}=drag;
  if(!drag.move&&Math.hypot(pointer[0]-start[0],pointer[1]-start[1])<5)return;
  drag.pointer=pointer;
  drag.move=true;
  const [x,y,deg]=placement.pose;
  const delta=angle(pointer,pivot)-angle(start,pivot);
  const target=(Math.round((deg+delta)/15)*15+360)%360;
  if(rmovePart(placement.part,x,y,target))placement.changed=true;
  $('#rdegrees').textContent=placement.part.deg+'°';
  rdraw();
 };
 handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=e=>{
  const drag=rr.drag;
  if(!drag?.turn||drag.id!==e.pointerId)return;
  rr.drag=null;
  if(e.type==='pointerup'&&!drag.move)rturn(90);
  else if(drag.placement.changed)rendMove(drag.placement,e.type!=='pointerup');
  else rdraw();
 };
 handle.onclick=e=>{if(!e.detail)rturn(90)};
}
