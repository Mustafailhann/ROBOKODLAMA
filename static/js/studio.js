const TYPES={cube:['Kutu','#ef6268'],cylinder:['Silindir','#42b4b0'],sphere:['Küre','#f6a842'],cone:['Koni','#9673df'],roof:['Çatı','#e98245'],wedge:['Rampa','#65a5e7'],tube:['Halka','#7f89d9'],battery:['Pil','#344661'],led:['LED','#f04b5c'],resistor:['Direnç','#d8ab71'],switch:['Anahtar','#8996a8']};
const electronic=t=>['battery','led','resistor','switch'].includes(t),uid=()=>Math.random().toString(36).slice(2)+Date.now().toString(36);let elev=.61,zoom=1,mode='move',undoStack=[],redoStack=[],catalog='shape',drag=null,camPan=[0,0],faceHits=[];
function empty(){return {id:null,title:'Yeni icadım',content:{objects:[],wires:[],switchOn:false}}}function obj(id){return project.content.objects.find(o=>o.id===id)}function dims(o){return [o.w??o.size??2,o.d??o.size??2,o.h??(electronic(o.type)?(o.size??1)*.55:o.size??2)]}function pos(o){let p=o.parent&&obj(o.parent);if(!p)return [o.x,o.y,o.z];let a=(p.rot||0)*Math.PI/180;return [p.x+o.x*Math.cos(a)-o.y*Math.sin(a),p.y+o.x*Math.sin(a)+o.y*Math.cos(a),p.z+dims(p)[2]+o.z]}
function checkpoint(){undoStack.push(JSON.stringify(project.content));if(undoStack.length>40)undoStack.shift();redoStack=[];dirty=true;historyButtons()}
function historyButtons(){if($('#undo')){$('#undo').disabled=!undoStack.length;$('#redo').disabled=!redoStack.length}}
function history(back){let from=back?undoStack:redoStack,to=back?redoStack:undoStack;if(!from.length)return;to.push(JSON.stringify(project.content));project.content=JSON.parse(from.pop());if(!obj(selected))selected=null;wireStart=null;dirty=true;studio()}
function make(t,x=0,y=0,z=0,opts={}){let ds={battery:[1.7,.9,.65],led:[.65,.65,.8],resistor:[1.25,.4,.35],switch:[1.2,.85,.45]}[t]||[2,2,2];return {id:uid(),type:t,x,y,z,w:ds[0],d:ds[1],h:ds[2],rot:0,color:TYPES[t][1],parent:null,...(t==='switch'?{on:false}:{}),...opts}}
function add(t,location){checkpoint();let p=obj(selected),attach=electronic(t)&&p&&!electronic(p.type)&&!location;let o=make(t,location?.[0]??(attach?0:((project.content.objects.length%5)-2)*1.1),location?.[1]??0,0,{parent:attach?p.id:null});project.content.objects.push(o);selected=o.id;studio()}
function demo(kind='lamp'){if(project.content.objects.length&&!confirm('Mevcut çizim yerine örnek proje açılsın mı?'))return;checkpoint();project.title=kind==='lamp'?'Akıllı gece lambası':kind==='house'?'Işıklı ev':'Trafik lambası';let body=make('cube',0,0,0,{w:kind==='house'?4:kind==='traffic'?1.8:3.8,d:kind==='house'?3:2.8,h:kind==='traffic'?3.8:1.1,color:'#5976c8'}),bat=make('battery',-3.4,-1,0),r=make('resistor',-.9,-.65,0,{parent:body.id}),led=make('led',.65,0,0,{parent:body.id,color:'#ff545a'}),sw=make('switch',0,.75,0,{parent:body.id});project.content.objects=[body,bat,r,led,sw];if(kind==='house'){body.h=2.5;project.content.objects.push(make('roof',0,0,2.5,{w:4.4,d:3.4,h:1.6,color:'#ed9351'}));led.parent=null;led.x=2.4;led.y=0;led.z=1.8;r.parent=null;r.x=2.5;r.y=-1;r.z=0;sw.parent=null;sw.x=2.8;sw.y=1;sw.z=0}if(kind==='traffic'){body.h=1.5;let pole=make('cylinder',0,0,1.5,{w:.45,d:.45,h:2.6,color:'#75869c'}),head=make('cube',0,0,4.1,{w:1.35,d:1.25,h:1.7,color:'#26374b'});project.content.objects.push(pole,head);led.parent=head.id;led.x=0;led.y=0;led.z=0;r.parent=body.id;sw.parent=body.id;project.content.objects.push(make('led',.48,0,0,{parent:head.id,color:'#ffce40'}),make('led',-.48,0,0,{parent:head.id,color:'#38ce82'}))}project.content.wires=[[bat.id+':+',sw.id+':a'],[sw.id+':b',r.id+':a'],[r.id+':b',led.id+':+'],[led.id+':-',bat.id+':-']];project.content.switchOn=false;selected=body.id;wireStart=null;studio()}
function iconShape(t){let c=TYPES[t][1];let v={cube:`<path d="M12 23 48 8 80 24 45 42Z" fill="${c}"/><path d="M12 23V59L45 76V42Z" fill="${c}" opacity=".68"/><path d="M45 42 80 24V60L45 76Z" fill="${c}" opacity=".87"/>`,cylinder:`<path d="M20 24V61C20 79 72 79 72 61V24" fill="${c}"/><ellipse cx="46" cy="24" rx="26" ry="13" fill="${c}" stroke="#fff" stroke-opacity=".6"/>`,sphere:`<circle cx="46" cy="43" r="30" fill="${c}"/><circle cx="35" cy="31" r="11" fill="white" opacity=".35"/>`,cone:`<path d="M46 7 18 62Q46 87 74 62Z" fill="${c}"/><path d="M46 7 46 73 74 62Z" fill="#000" opacity=".12"/>`,roof:`<path d="M10 53 37 12 63 52 38 75Z" fill="${c}"/><path d="M37 12 64 7 84 43 63 52Z" fill="${c}" opacity=".75"/>`,wedge:`<path d="M14 65 14 26 76 65Z" fill="${c}"/><path d="M14 26 36 15 88 51 76 65Z" fill="${c}" opacity=".7"/>`,tube:`<ellipse cx="46" cy="44" rx="31" ry="26" fill="none" stroke="${c}" stroke-width="14"/>`,battery:`<rect x="20" y="18" width="52" height="52" rx="6" fill="${c}"/><path d="M32 12V18M60 12V18" stroke="#b9c8d7" stroke-width="8"/><text x="46" y="52" font-size="22" text-anchor="middle" fill="white">+ −</text>`,led:`<path d="M38 49V77M56 49V69" stroke="#8193a5" stroke-width="5"/><path d="M28 49V32a19 19 0 0 1 38 0V49Z" fill="${c}"/><ellipse cx="47" cy="48" rx="23" ry="5" fill="${c}"/>`,resistor:`<path d="M7 44H85" stroke="#8599a9" stroke-width="4"/><rect x="24" y="31" width="44" height="26" rx="9" fill="${c}"/><path d="M35 32V56M45 32V56M55 32V56" stroke="#a54c38" stroke-width="4"/>`,switch:`<rect x="17" y="29" width="58" height="35" rx="5" fill="${c}"/><path d="M32 48 57 19" stroke="#36475a" stroke-width="10" stroke-linecap="round"/>`}[t];return `<svg viewBox="0 0 92 84" aria-hidden="true">${v}</svg>`}
function studioSwitchOn(part){
 return part.on??project.content.switchOn;
}
function studioSwitchColor(on){
 return on?'#38d5a9':'#ffb757';
}
function studioSwitchTargets(){
 const part=obj(selected);
 return part?.type==='switch'?[part]:project.content.objects.filter(o=>o.type==='switch');
}
function refreshStudioSwitch(){
 const button=$('#switch');
 const targets=studioSwitchTargets();
 const count=targets.filter(studioSwitchOn).length;
 const allOn=targets.length>0&&count===targets.length;
 const label=targets.length>1?'Tüm anahtarlar':'Anahtar';
 button.disabled=!targets.length;
 button.classList.toggle('green',allOn);
 button.setAttribute('aria-pressed',allOn?'true':count?'mixed':'false');
 button.textContent=targets.length?label+': '+(allOn?'AÇIK':count?'KARMA':'KAPALI'):'Anahtar yok';
}
function toggleStudioSwitch(id){
 const targets=id===undefined?studioSwitchTargets():[obj(id)].filter(o=>o?.type==='switch');
 if(!targets.length)return;
 const on=!targets.every(studioSwitchOn);
 checkpoint();
 for(const part of targets)part.on=on;
 if(project.content.objects.filter(o=>o.type==='switch').length===targets.length)project.content.switchOn=on;
 refreshStudioSwitch();
 $('#circuitstatus').textContent=circuit().message;
 drawScene();
}
function studio(){for(let o of project.content.objects){if(o.w===undefined){let [w,d,h]=dims(o);if(o.parent&&obj(o.parent))o.z=Math.max(0,o.z-dims(obj(o.parent))[2]);Object.assign(o,{w,d,h,rot:0})}}app.innerHTML=`<div class="edithead"><div><div class="eyebrow">ROBO LAB / TASARIM STÜDYOSU</div><input id="title" aria-label="Proje adı" class="projectname" maxlength="100" value="${esc(project.title)}"></div><div class="row"><button id="new">＋ Yeni</button><button id="save" class="green">💾 Kaydet</button><button id="saveCopy">Kopya kaydet</button></div></div><div class="studio2"><aside class="toolpanel"><div class="panelheading">Parça kütüphanesi</div><div class="tabs"><button id="shapes" class="${catalog==='shape'?'active':''}">Şekiller</button><button id="parts" class="${catalog==='electronic'?'active':''}">Devre</button></div><p class="tiny">Tıkla veya çalışma alanına sürükle.</p><div class="catalog">${Object.keys(TYPES).filter(t=>electronic(t)===(catalog==='electronic')).map(t=>`<button draggable="true" data-add="${t}">${iconShape(t)}<span>${TYPES[t][0]}</span></button>`).join('')}</div><div class="panelheading examples">Hazır projeler</div><button class="template" data-template="lamp">💡 Gece lambası</button><button class="template" data-template="house">🏠 Işıklı ev</button><button class="template" data-template="traffic">🚦 Trafik lambası</button><div class="tiny">Örnekler düzenlenebilir. Trafik lambasında tek LED bağlıdır; diğerleri alıştırma içindir.</div></aside><section class="workspace"><div class="toolbar"><button id="move" title="Parça taşı" class="${mode==='move'?'active':''}">✥ Taşı</button><button id="orbitmode" class="${mode==='orbit'?'active':''}">◉ Döndür</button><button id="wiremode" class="${mode==='wire'?'active':''}">⌁ Kablo</button><span class="toolsep"></span><button id="undo" title="Geri al">↶</button><button id="redo" title="Yinele">↷</button><button id="dup" title="Kopyala">▣</button><button id="del" title="Sil">⌫</button></div><div class="canvaswrap"><canvas class="scene" id="scene" width="1100" height="700" aria-label="3B çalışma düzlemi"></canvas><div class="views"><button data-view="iso">3B</button><button data-view="top">Üst</button><button data-view="front">Ön</button><button data-view="side">Yan</button><button data-view="back">Arka</button><button id="zin">＋</button><button id="zout">−</button><button id="fit">⌂</button></div><div class="canvaslabel">ÇALIŞMA DÜZLEMİ <span>• 1 kare = 10 mm</span></div></div><div class="simulation"><div class="row"><button id="test" class="primary">▶ Devreyi test et</button><button type="button" id="switch" aria-pressed="false">Anahtar</button><button id="unwire">Kabloları sil</button></div><div id="circuitstatus" class="status" role="status">${mode==='wire'?'İki bağlantı ucuna sırayla tıkla.': 'Bir parça seçip sürükle. Anahtarı açmak veya kapatmak için üzerindeki renkli kola dokun.'}</div></div></section><aside class="toolpanel inspector"><div class="panelheading">Parça özellikleri</div><div id="props"></div><div class="panelheading examples">Modeldeki parçalar</div><div id="objects"></div><div class="tiny help">Devre: pil, direnç ve LED bağla. Kablo modunda + / − uçlarını seç. Bu temel devre modeli gerçek elektrik hesaplamaz.</div></aside></div>`;$('#title').oninput=e=>{project.title=e.target.value;dirty=true};on('#save',save);on('#saveCopy',()=>{project.id=null;delete project.version;dirty=true;save()});on('#new',()=>{if(dirty&&!confirm('Kaydedilmemiş değişiklikler silinsin mi?'))return;project=empty();dirty=false;selected=null;wireStart=null;undoStack=[];redoStack=[];studio()});on('#shapes',()=>{catalog='shape';studio()});on('#parts',()=>{catalog='electronic';studio()});document.querySelectorAll('[data-add]').forEach(b=>{b.onclick=()=>add(b.dataset.add);b.ondragstart=e=>e.dataTransfer.setData('text/plain',b.dataset.add)});document.querySelectorAll('[data-template]').forEach(b=>b.onclick=()=>demo(b.dataset.template));for(let [id,m] of [['move','move'],['orbitmode','orbit'],['wiremode','wire']])on('#'+id,()=>{mode=m;wireStart=null;studio()});on('#undo',()=>history(true));on('#redo',()=>history(false));on('#dup',duplicate);on('#del',removeSelected);on('#test',()=>{$('#circuitstatus').textContent=circuit().message;drawScene()});on('#switch',()=>toggleStudioSwitch());on('#unwire',()=>{if(project.content.wires.length){checkpoint();project.content.wires=[];wireStart=null;drawScene()}});document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{let v=b.dataset.view;[angle,elev]=v==='top'?[0,Math.PI/2]:v==='front'?[0,0]:v==='side'?[Math.PI/2,.08]:v==='back'?[Math.PI,.2]:[.65,.61];drawScene()});on('#zin',()=>{zoom=Math.min(2.5,zoom*1.15);drawScene()});on('#zout',()=>{zoom=Math.max(.45,zoom/1.15);drawScene()});on('#fit',()=>{zoom=1;camPan=[0,0];angle=.65;elev=.61;drawScene()});let c=$('#scene');c.ondragover=e=>e.preventDefault();c.ondrop=e=>{e.preventDefault();let t=e.dataTransfer.getData('text/plain');if(TYPES[t])add(t,unproject(point(e),0))};c.onpointerdown=pointerDown;c.onpointermove=pointerMove;c.onpointerup=pointerUp;c.onpointercancel=e=>{if(drag?.pointerId===e.pointerId){drag=null;c.style.cursor=''}};c.onwheel=e=>{e.preventDefault();zoom=Math.max(.45,Math.min(2.5,zoom*(e.deltaY>0?.92:1.08)));drawScene()};c.oncontextmenu=e=>e.preventDefault();props();objectList();historyButtons();drawScene()}
function duplicate(){let o=obj(selected);if(!o)return;checkpoint();let n={...o,id:uid(),x:o.x+.7,y:o.y+.7};project.content.objects.push(n);selected=n.id;studio()}
function removeSelected(){let o=obj(selected);if(!o)return;checkpoint();let ids=[o.id,...project.content.objects.filter(x=>x.parent===o.id).map(x=>x.id)];project.content.objects=project.content.objects.filter(x=>!ids.includes(x.id));project.content.wires=project.content.wires.filter(w=>w.every(t=>!ids.includes(t.split(':')[0])));selected=null;wireStart=null;studio()}
function objectList(){if(!$('#objects'))return;$('#objects').innerHTML=project.content.objects.map(o=>`<button class="objectrow ${selected===o.id?'chosen':''}" data-obj="${o.id}"><i style="background:${o.color}"></i>${TYPES[o.type][0]} ${o.parent?'↳':''}</button>`).join('')||'<p class="tiny">Henüz parça yok.</p>';document.querySelectorAll('[data-obj]').forEach(b=>b.onclick=()=>{selected=b.dataset.obj;props();objectList();drawScene()});$('#dup').disabled=$('#del').disabled=!obj(selected);refreshStudioSwitch()}
function props(){let o=obj(selected);$('#props').innerHTML=o?`<div class="selectedname">${iconShape(o.type)}<b>${TYPES[o.type][0]}</b></div><label>Renk <input type="color" id="color" value="${o.color}"></label><div class="panelheading smallhead">Boyut (mm)</div><div class="dimgrid">${['w','d','h'].map((k,i)=>`<label>${['Genişlik','Derinlik','Yükseklik'][i]}<input type="number" data-prop="${k}" data-scale="10" min="2" max="100" step="1" value="${Math.round(dims(o)[i]*10)}"></label>`).join('')}</div><div class="panelheading smallhead">Konum (mm)</div><div class="dimgrid">${['x','y','z'].map((k,i)=>`<label>${['X','Y','Z'][i]}<input type="number" data-prop="${k}" data-scale="10" step="5" min="${k==='z'?0:-100}" max="100" value="${Math.round(o[k]*10)}"></label>`).join('')}</div><label>Döndür (°)<input type="number" data-prop="rot" data-scale="1" min="-360" max="360" step="15" value="${o.rot||0}"></label><button id="turn90">↻ 90° döndür</button><button id="ground">↓ Zemine indir</button>${electronic(o.type)?`<label>Gövdeye bağla<select id="parent"><option value="">Bağımsız parça</option>${project.content.objects.filter(x=>!electronic(x.type)).map(x=>`<option value="${x.id}" ${o.parent===x.id?'selected':''}>${TYPES[x.type][0]} (${project.content.objects.indexOf(x)+1})</option>`).join('')}</select></label>`:''}`:'<div class="emptyprop">✥<p>Bir parçaya tıkla. Boyutunu, rengini ve konumunu burada değiştir.</p></div>';if(!o)return;document.querySelectorAll('[data-prop]').forEach(el=>el.onchange=()=>{if(!Number.isFinite(el.valueAsNumber)){props();return}checkpoint();o[el.dataset.prop]=Math.min(+el.max,Math.max(+el.min,el.valueAsNumber))/+el.dataset.scale;props();drawScene()});$('#color').onchange=e=>{checkpoint();o.color=e.target.value;objectList();drawScene()};on('#turn90',()=>{checkpoint();o.rot=((o.rot||0)+90)%360;props();drawScene()});on('#ground',()=>{checkpoint();o.z=0;o.parent=null;props();objectList();drawScene()});if($('#parent'))$('#parent').onchange=e=>{checkpoint();let old=pos(o);o.parent=e.target.value||null;if(o.parent){o.x=0;o.y=0;o.z=0}else [o.x,o.y,o.z]=old;props();objectList();drawScene()}}
function point(e){let c=$('#scene'),r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height]}
function project3(x,y,z){let u=x*Math.cos(angle)-y*Math.sin(angle),v=x*Math.sin(angle)+y*Math.cos(angle),s=47*zoom;return [550+camPan[0]+u*s,375+camPan[1]+(v*Math.sin(elev)-z*Math.cos(elev))*s,v*Math.cos(elev)+z*Math.sin(elev)]}
function unproject(p,z){let s=47*zoom,u=(p[0]-550-camPan[0])/s,v=((p[1]-375-camPan[1])/s+z*Math.cos(elev))/Math.max(.12,Math.sin(elev));return [Math.round((u*Math.cos(angle)+v*Math.sin(angle))*2)/2,Math.round((-u*Math.sin(angle)+v*Math.cos(angle))*2)/2]}
function mesh(t,w,d,h){let faces=[],ring=(z,rx,ry,n=24)=>Array.from({length:n},(_,i)=>[Math.cos(i*2*Math.PI/n)*rx,Math.sin(i*2*Math.PI/n)*ry,z]);function side(a,b){for(let i=0;i<a.length;i++)faces.push([a[i],a[(i+1)%a.length],b[(i+1)%b.length],b[i]])}let base=[[-w/2,-d/2,0],[w/2,-d/2,0],[w/2,d/2,0],[-w/2,d/2,0]];if(['cube','battery','resistor','switch'].includes(t)){let top=base.map(p=>[p[0],p[1],h]);side(base,top);faces.push(top,base)}else if(t==='cylinder'||t==='cone'||t==='tube'){let a=ring(0,w/2,d/2),b=ring(h,t==='cone'?0:w/2,t==='cone'?0:d/2);side(a,b);if(t==='tube'){let c=ring(0,w*.28,d*.28),e=ring(h,w*.28,d*.28);side(c,e);side(b,e);side(a,c)}else faces.push(b,a)}else if(t==='sphere'||t==='led'){let last;for(let i=0;i<=10;i++){let a=-Math.PI/2+i*Math.PI/10,rr=Math.cos(a),z=(Math.sin(a)+1)*h/2;let r=ring(z,w/2*rr,d/2*rr,20);if(last)side(last,r);last=r}}else if(t==='roof'||t==='wedge'){let a=t==='roof'?[[-w/2,-d/2,0],[w/2,-d/2,0],[0,-d/2,h]]:[[-w/2,-d/2,0],[w/2,-d/2,0],[-w/2,-d/2,h]],b=a.map(p=>[p[0],d/2,p[2]]);side(a,b);faces.push(a,b)}return faces}
function drawScene(){let c=$('#scene');if(!c)return;let ctx=c.getContext('2d'),lit=circuit().lit;ctx.clearRect(0,0,c.width,c.height);hit=[];pins=[];faceHits=[];let P=project3;function line(a,b,col,w=1){ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.strokeStyle=col;ctx.lineWidth=w;ctx.stroke()}function poly(pts,fill,stroke){ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke()}}function circle(p,r,col){ctx.beginPath();ctx.arc(p[0],p[1],r,0,2*Math.PI);ctx.fillStyle=col;ctx.fill()}function shade(hex,k){return '#'+[1,3,5].map(i=>Math.max(0,Math.min(255,Math.round(parseInt(hex.slice(i,i+2),16)*k))).toString(16).padStart(2,'0')).join('')}poly([P(-7,-7,0),P(7,-7,0),P(7,7,0),P(-7,7,0)],'#e8f6fb','#82b2c7');for(let i=-7;i<=7;i++){line(P(i,-7,0),P(i,7,0),i===0?'#71b9d1':'#b6d9e5',i===0?1.7:1);line(P(-7,i,0),P(7,i,0),i===0?'#71b9d1':'#b6d9e5',i===0?1.7:1)}let faces=[];for(let o of project.content.objects){let [x,y,z]=pos(o),[w,d,h]=dims(o),a=((o.rot||0)+(o.parent?(obj(o.parent)?.rot||0):0))*Math.PI/180;let transform=p=>[x+p[0]*Math.cos(a)-p[1]*Math.sin(a),y+p[0]*Math.sin(a)+p[1]*Math.cos(a),z+p[2]];for(let f of mesh(o.type,w,d,h)){let q=f.map(transform),p=q.map(v=>P(...v)),depth=p.reduce((s,v)=>s+v[2],0)/p.length;let u=q[1].map((v,i)=>v-q[0][i]),v=q[2].map((v,i)=>v-q[0][i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],nn=Math.hypot(...n)||1,light=.72+.28*Math.abs((n[0]*.4-n[1]*.5+n[2]*.78)/nn);faces.push({p,depth,id:o.id,color:shade(lit.includes(o.id)?'#fff28a':o.color,light)})}let top=P(x,y,z+h);hit.push({id:o.id,p:top});
 if(o.type==='switch'){
  const on=studioSwitchOn(o),rise=Math.min(h*.24,w*.12);
  const rocker=[[-w*.34,-d*.34],[w*.34,-d*.34],[w*.34,d*.34],[-w*.34,d*.34]].map(([u,v])=>
   P(...transform([u,v,h+.08+rise*(on?u:-u)/(w*.34)+rise])));
  faces.push({p:rocker,depth:rocker.reduce((sum,v)=>sum+v[2],0)/4,id:o.id,
   control:'switch',color:studioSwitchColor(on)});
 }
 if(electronic(o.type)){let labels=['battery','led'].includes(o.type)?['+','-']:['a','b'];labels.forEach((l,i)=>pins.push({id:o.id+':'+l,p:P(...transform([(i?1:-1)*(w/2+.13),0,h*.22])),label:l}))}}
faces.sort((a,b)=>a.depth-b.depth);for(let f of faces){poly(f.p,f.color, f.id===selected?'#5274cd66':'#34496118');faceHits.push(f)}let o=obj(selected);if(o){let [x,y,z]=pos(o),[w,d,h]=dims(o),a=((o.rot||0)+(o.parent?(obj(o.parent)?.rot||0):0))*Math.PI/180,cp=(i,j,k)=>P(x+i*Math.cos(a)-j*Math.sin(a),y+i*Math.sin(a)+j*Math.cos(a),z+k),b=[cp(-w/2,-d/2,0),cp(w/2,-d/2,0),cp(w/2,d/2,0),cp(-w/2,d/2,0)],t=[cp(-w/2,-d/2,h),cp(w/2,-d/2,h),cp(w/2,d/2,h),cp(-w/2,d/2,h)];ctx.setLineDash([5,4]);for(let i=0;i<4;i++){line(b[i],b[(i+1)%4],'#2769d9',1.5);line(t[i],t[(i+1)%4],'#2769d9',1.5);line(b[i],t[i],'#2769d9',1.5)}ctx.setLineDash([]);for(let p of t){ctx.fillStyle='white';ctx.fillRect(p[0]-4,p[1]-4,8,8);ctx.strokeStyle='#2769d9';ctx.strokeRect(p[0]-4,p[1]-4,8,8)}ctx.fillStyle='#234a89';ctx.font='bold 14px system-ui';ctx.textAlign='center';let label=P(x,y,z+h+.35);ctx.fillText(`${Math.round(w*10)} × ${Math.round(d*10)} × ${Math.round(h*10)} mm`,label[0],label[1]-8)}for(let [a,b] of project.content.wires){let p=pins.find(t=>t.id===a),q=pins.find(t=>t.id===b);if(p&&q){let col=a.endsWith(':-')||b.endsWith(':-')?'#364b63':'#e65350';ctx.beginPath();ctx.moveTo(p.p[0],p.p[1]);ctx.bezierCurveTo(p.p[0],p.p[1]+34,q.p[0],q.p[1]+34,q.p[0],q.p[1]);ctx.strokeStyle=col;ctx.lineWidth=3;ctx.stroke()}}for(let pin of pins){circle(pin.p,mode==='wire'?9:6,pin.id===wireStart?'#f8c945':'#fff');ctx.strokeStyle='#324762';ctx.lineWidth=1.5;ctx.stroke();if(mode==='wire'){ctx.fillStyle='#243b54';ctx.font='bold 11px system-ui';ctx.textAlign='center';ctx.fillText(pin.label,pin.p[0],pin.p[1]+4)}}for(let id of lit){let h=hit.find(v=>v.id===id);if(h){ctx.shadowColor='#ffd348';ctx.shadowBlur=24;circle(h.p,8,'#fff6a0');ctx.shadowBlur=0}}}
function inside(p,vs){let yes=false;for(let i=0,j=vs.length-1;i<vs.length;j=i++){let a=vs[i],b=vs[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes}return yes}
function studioTargetAt(canvas,p){
 if(canvas.dataset.renderer==='webgl')return window.Robo3D?.pickStudio(canvas,p)??{};
 if(mode==='wire'){
  const pin=pins.findLast(t=>Math.hypot(t.p[0]-p[0],t.p[1]-p[1])<14);
  if(pin)return {terminal:pin.id};
 }
 const face=faceHits.findLast(v=>inside(p,v.p));
 return face?{objectId:face.id,control:face.control}:{};
}

function pointerDown(e){
 if(!e.isPrimary)return;
 const p=point(e),canvas=$('#scene');
 const {terminal,objectId,control}=studioTargetAt(canvas,p);
 if(mode==='wire'&&terminal&&e.button===0){
  if(wireStart&&wireStart!==terminal){
   if(!project.content.wires.some(w=>w.includes(wireStart)&&w.includes(terminal))){
    checkpoint();
    project.content.wires.push([wireStart,terminal]);
   }
   wireStart=null;
   $('#circuitstatus').textContent='Kablo bağlandı.';
  }else{
   wireStart=terminal;
   $('#circuitstatus').textContent='Diğer bağlantı ucunu seç.';
  }
  drawScene();
  return;
 }
 const gesture={p,client:[e.clientX,e.clientY],pointerId:e.pointerId,
  switchId:control==='switch'&&e.button===0?objectId:undefined,moved:false};
 if(mode==='orbit'||e.button===2||(!objectId&&(mode!=='wire'||canvas.dataset.renderer==='webgl'))){
  drag={...gesture,kind:'orbit',a:angle,e:elev};
 }else{
  selected=objectId??null;
  props();objectList();drawScene();
  if(mode==='move'&&selected){
   const part=obj(selected);
   drag={...gesture,kind:'move',x:part.x,y:part.y,z:pos(part)[2],id:part.id};
  }else if(gesture.switchId){
   drag={...gesture,kind:'orbit',a:angle,e:elev};
  }
 }
 if(drag)canvas.setPointerCapture(e.pointerId);
}

function pointerMove(e){
 if(!e.isPrimary)return;
 const p=point(e),canvas=$('#scene');
 if(!drag){
  if(project.content.objects.some(part=>part.type==='switch')){
   canvas.style.cursor=studioTargetAt(canvas,p).control==='switch'?'pointer':'';
  }
  return;
 }
 if(drag.pointerId!==e.pointerId)return;
 const moved=Math.hypot(e.clientX-drag.client[0],e.clientY-drag.client[1])>=5;
 if(!drag.moved&&!moved)return;
 if(drag.kind==='orbit'){
  drag.moved=true;
  angle=drag.a+(p[0]-drag.p[0])*.006;
  elev=Math.min(Math.PI/2,Math.max(.08,drag.e+(p[1]-drag.p[1])*.004));
  drawScene();
  return;
 }
 const part=obj(drag.id);
 if(!part)return;
 if(!drag.moved){checkpoint();drag.moved=true;}
 const a=unproject(drag.p,drag.z),b=unproject(p,drag.z);
 let dx=b[0]-a[0],dy=b[1]-a[1];
 if(part.parent){
  const rot=-(obj(part.parent)?.rot||0)*Math.PI/180;
  [dx,dy]=[dx*Math.cos(rot)-dy*Math.sin(rot),dx*Math.sin(rot)+dy*Math.cos(rot)];
 }
 part.x=Math.max(-10,Math.min(10,drag.x+dx));
 part.y=Math.max(-10,Math.min(10,drag.y+dy));
 drawScene();
}

function pointerUp(e){
 if(drag?.pointerId!==e.pointerId)return;
 const gesture=drag,canvas=$('#scene');
 drag=null;
 canvas.style.cursor='';
 if(gesture.switchId&&!gesture.moved&&Math.hypot(e.clientX-gesture.client[0],e.clientY-gesture.client[1])<5){
  const target=studioTargetAt(canvas,point(e));
  if(target.control==='switch'&&target.objectId===gesture.switchId){
   toggleStudioSwitch(gesture.switchId);
   return;
  }
 }
 if(gesture.kind==='move')props();
}
function circuit(){let os=project.content.objects,w=project.content.wires,graph={};function edge(a,b){(graph[a]??=[]).push(b);(graph[b]??=[]).push(a)}w.forEach(([a,b])=>edge(a,b));let batteries=os.filter(o=>o.type==='battery'),leds=os.filter(o=>o.type==='led'),res=os.filter(o=>o.type==='resistor');os.filter(o=>o.type==='switch'&&studioSwitchOn(o)).forEach(o=>edge(o.id+':a',o.id+':b'));function reach(a,b){let seen=new Set([a]),q=[a];while(q.length){let n=q.shift();if(n===b)return true;for(let t of graph[n]||[])if(!seen.has(t)){seen.add(t);q.push(t)}}return false}let lit=[];for(let b of batteries){if(reach(b.id+':+',b.id+':-'))return {lit:[],message:'⚠️ Kısa devre: pilin iki ucunu doğrudan bağlama.'};for(let l of leds){if(reach(b.id+':+',l.id+':+')&&reach(l.id+':-',b.id+':-'))return {lit:[],message:'⚠️ LED önünde direnç yok. Bağlantıyı düzelt.'};for(let r of res){for(let [a,z] of [['a','b'],['b','a']])if((reach(b.id+':+',r.id+':'+a)&&reach(r.id+':'+z,l.id+':+')&&reach(l.id+':-',b.id+':-'))||(reach(b.id+':+',l.id+':+')&&reach(l.id+':-',r.id+':'+a)&&reach(r.id+':'+z,b.id+':-')))lit.push(l.id)}}}return {lit,message:lit.length?'💡 Başarılı! LED yanıyor.':'Devre açık veya bağlantı eksik. Pil, direnç, LED ve anahtarı kontrol et.'}}
