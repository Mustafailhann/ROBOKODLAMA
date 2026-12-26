const RL=[];
const repairUnits=[];
const repairOrder=[];
let rtest;

function setRepairCurriculum(units){
 if(!Array.isArray(units)||!units.length)throw Error('Devre üniteleri yüklenemedi.');
 RL.length=0;
 repairUnits.length=0;
 repairOrder.length=0;
 for(const unit of units){
  const unitIndex=repairUnits.length;
  for(const [unitPosition,lesson] of unit.lessons.entries()){
   RL[lesson.id]={...lesson,unitIndex,unitPosition,position:repairOrder.length};
   repairOrder.push(lesson.id);
  }
  repairUnits.push({name:unit.name,ids:unit.lessons.map(lesson=>lesson.id)});
 }
}
const RC=['#ff657c','#63cfff','#ffcf64','#a68aff','#4ce0ad','#ff9d65','#c7d7ff'];
const rpowerPorts=['p+','p-'];
function rwireColor(wire,index){
 const chosen=rr.colors?.[rwireKey(wire)];
 if(chosen)return chosen;
 if(wire.includes('p+'))return '#df4650';
 if(wire.includes('p-'))return '#404b5d';
 return RC[index%RC.length];
}
const repairParts={
 battery:{name:'Pil',height:1.5,note:'Devreye elektrik enerjisi verir.'},
 res:{name:'Direnç',height:1,note:'Akımı sınırlar ve LED’i korur.'},
 led:{name:'LED',height:1.64,note:'Doğru yönde akım geçtiğinde ışık verir.'},
 switch:{name:'Anahtar',height:1.62,note:'Akım yolunu açar veya keser.'},
 sensor:{height:1.05,note:'Ortamı ölçer ve sonucu kontrol kartına gönderir.'},
 control:{height:1.05,note:'Hazır program ölçümü okur ve çıkış modülünü yönetir.'},
 actuator:{height:1.05,note:'Kontrol kartının komutunu harekete veya ışığa dönüştürür.'},
 house:{name:'Işıklı ev',height:4.05,note:'Evin penceresi, içindeki LED çalıştığında aydınlanır.'},
 traffic:{name:'Trafik lambası',height:4.74,note:'Kırmızı, sarı ve yeşil LED’ler ayrı devre kollarında çalışır.'}
};

function rpartName(part){
 return part.type==='res' ? 'Direnç '+part.id.toUpperCase() : part.name||repairParts[part.type].name;
}

function rmountPartLabels(){
 const layer=document.createElement('div');
 layer.id='rpartLabels';
 layer.className='rpart-labels';
 layer.setAttribute('aria-hidden','true');
 for(const part of rconf.parts){
  const name=rpartName(part);
  const label=document.createElement('span');
  label.className='rpart-label';
  label.textContent=name;
  layer.append(label);
 }
 for(const id of rpowerPorts){
  const label=document.createElement('span');
  label.className='rpart-label rpower-label';
  label.dataset.port=id;
  label.textContent=rconf.ports[id].label;
  layer.append(label);
 }
 $('#rscene').after(layer);
}

function rpositionParts(canvas,projectPoint,terminalLabels=[],wireSegments=[]){
 rselection(canvas,projectPoint);
 const layer=$('#rpartLabels');
 if(!layer)return;
 const width=canvas.clientWidth,height=canvas.clientHeight;
 if(!width||!height)return;
 const scaleX=width/canvas.width,scaleY=height/canvas.height;
 const occupied=terminalLabels.map(({point,labelWidth,labelHeight})=>{
  const x=point[0]*scaleX,y=point[1]*scaleY;
  return {left:x-labelWidth/2,right:x+labelWidth/2,top:y-labelHeight/2,bottom:y+labelHeight/2};
 });
 const wireBounds=wireSegments.map(({a,b})=>({
  left:Math.min(a[0],b[0])*scaleX-2,right:Math.max(a[0],b[0])*scaleX+2,
  top:Math.min(a[1],b[1])*scaleY-2,bottom:Math.max(a[1],b[1])*scaleY+2
 }));
 const overlaps=(a,b)=>a.left<b.right+4&&a.right>b.left-4&&a.top<b.bottom+4&&a.bottom>b.top-4;
 for(const [index,label] of Array.from(layer.children).entries()){
  const port=rconf.ports[label.dataset.port];
  const part=rconf.parts[index];
  label.classList.toggle('rchosen',rr.mode==='move'&&part?.key===rr.selected);
  const [px,py]=projectPoint(port?port.p:[part.x,part.y,repairParts[part.type].height]);
  const x=px*scaleX,y=py*scaleY;
  label.hidden=x<10||x>width-10||y<20||y>height-10;
  if(label.hidden)continue;
  const half=label.offsetWidth/2,labelHeight=label.offsetHeight;
  let position,fallback;
  // On busier boards a nearby position below the part keeps the wires visible.
  const gaps=port?[-14,14,-24,24,-40,40,-56,56,-72,72]:[24,-24,40,-40,56,-56,72,-72];
  for(const gap of gaps){
   const below=gap<0;
   const top=below ? y-gap : y-gap-labelHeight;
   const bottom=top+labelHeight;
   if(top<4||bottom>height-4)continue;
   for(const offset of [0,-24,24,-48,48]){
    const center=Math.max(half+6,Math.min(width-half-6,x+offset));
    const left=center-half,right=center+half;
    const candidate={center,left,right,top,bottom,below};
    if(occupied.some(rect=>overlaps(candidate,rect)))continue;
    if(port&&wireBounds.some(rect=>overlaps(candidate,rect))){fallback??=candidate;continue;}
    position=candidate;
    break;
   }
   if(position)break;
  }
  position??=fallback;
  if(!position){label.hidden=true;continue;}
  const {center,top,bottom,below}=position;
  const dx=x-center,dy=y-(below?top:bottom);
  label.style.left=center/width*100+'%';
  label.style.top=bottom/height*100+'%';
  label.style.setProperty('--part-x',dx+'px');
  label.style.setProperty('--part-y',dy+'px');
  label.style.setProperty('--part-leader-start',below?'0%':'100%');
  label.style.setProperty('--part-length',Math.hypot(dx,dy)+'px');
  label.style.setProperty('--part-angle',Math.atan2(dy,dx)+'rad');
  if(port)label.classList.toggle('selected',rr.pick===port.id);
  occupied.push(position);
 }
}
let rr={i:0,w:[],pick:null,mode:'connect',sw:false,solved:false,attempts:0,hints:0,theta:.58,elev:.65,zoom:1,view:'iso',drag:null,ports:[],wireHits:[],status:'',tone:'',lastTest:null,lit:[],visited:false};
function rload(){return {done:{},levels:{}}}
function rstore(){}
let rdata=rload();
function rnextLesson(){
 const upcoming=repairOrder[RL[rr.i].position+1];
 if(!rdata.done[rr.i])return null;
 if(rdata.available.includes(upcoming)&&!rdata.done[upcoming])return upcoming;
 return rdata.nextLesson;
}
function rconfig(index){
 const lesson=RL[index],ports={},parts=[],branches=[];
 const port=(id,label,p,back=false)=>{ports[id]={id,label,p,back};};
 if(lesson.automation){
  const machine=lesson.automation;
  parts.push({type:'battery',x:-4.3,y:1.15});
  port('p+',machine.ports['p+'],[-3.15,.50,.85]);
  port('p-',machine.ports['p-'],[-3.15,1.80,.85]);
  const modules=[
   ['sensor',machine.sensor,-1.55,['sv','sg','sd'],['S +','S −','S OUT']],
   ['control','Kontrol kartı',1.2,['cv','cg','ci','co'],['K +','K −','K IN','K OUT']],
   ['actuator',machine.output,4.05,['av','ag','ad'],['Ç +','Ç −','Ç IN']]
  ];
  for(const [type,name,x,pins,shortNames] of modules){
   parts.push({type,name,x,y:1.8,pins});
   pins.forEach((id,i)=>{
    port(id,machine.ports[id],[x+(i-(pins.length-1)/2)*.56,2.43,.68]);
    ports[id].short=shortNames[i];
   });
  }
  return {ports,parts,wires:lesson.initial,branches,outputs:[],hasSwitch:false,automation:machine};
 }
 const resistor=(id,x,y)=>{
  parts.push({type:'res',id,x,y});
  port(id+'a','Direnç '+id.slice(1)+' A',[x-.95,y,.62]);
  port(id+'b','Direnç '+id.slice(1)+' B',[x+.95,y,.62]);
 };
 const lamp=(id,x,y,col,colorName)=>{
  const label=colorName||'LED';
  parts.push({type:'led',id,x,y,col,name:colorName?colorName+' LED':null});
  port(id+'+',label+' +',[x-.55,y,.65]);
  port(id+'-',label+' −',[x+.55,y,.65]);
 };
 parts.push({type:'battery',x:-4.3,y:0});
 port('p+','Pil +',[-3.15,-.65,.85]);
 port('p-','Pil −',[-3.15,.65,.85]);

 if(lesson.kind==='traffic'){
  parts.push({type:'traffic',x:3.5,y:-.1});
  const colors=[['Kırmızı','#f34f5e'],['Sarı','#f6c443'],['Yeşil','#34d68b']];
  for(const [index,[name,col]] of colors.entries()){
   const r='r'+(index+1),l='l'+(index+1),z=4.1-index*.95;
   resistor(r,-.1,-2.35+index*2.25);
   port(l+'+',name+' +',[2.6,-1.05,z],true);
   port(l+'-',name+' −',[4.4,-1.05,z],true);
   branches.push({r,l,col,name});
  }
 }else if(lesson.kind==='pair'){
  const lanes=lesson.hasSwitch?[-1.85,.45]:[-1.55,1.55];
  resistor('r1',-.4,lesson.series?-.15:lanes[0]);
  if(!lesson.series)resistor('r2',-.4,lanes[1]);
  lamp('l1',3.13,lanes[0],'#f34f5e','Kırmızı');
  lamp('l2',3.13,lanes[1],'#34d68b','Yeşil');
 }else{
  resistor('r1',-.4,-.7);
  if(lesson.kind==='house'){
   parts.push({type:'house',x:3.3,y:0});
   port('l1+','LED +',[2.65,-1.48,1.6],true);
   port('l1-','LED −',[3.95,-1.48,1.6],true);
  }else lamp('l1',3.35,-.55,lesson.color||'#f7ce56');
 }
 if(lesson.hasSwitch){
  const [x,y]=lesson.kind==='lamp'?[-.3,2]:[-3.25,2.55];
  parts.push({type:'switch',x,y});
  port('sa','Anahtar A',[x-.95,y,.65]);
  port('sb','Anahtar B',[x+.95,y,.65]);
 }
 const outputs=branches.length?branches.map(({l,name,col})=>({id:l,name,col})):
  parts.flatMap(part=>part.type==='led'?[{id:part.id,name:rpartName(part),col:part.col}]:
   part.type==='house'?[{id:'l1',name:'Ev ışığı',col:'#ffd15b'}]:[]);
 return {ports,parts,wires:lesson.initial,branches,outputs,hasSwitch:lesson.hasSwitch};
}
let rconf=null;
function rstate(){
 const w=rr.w.map(wire=>wire.slice());
 const colors={};
 for(const wire of w){
  const key=rwireKey(wire);
  if(rr.colors[key])colors[key]=rr.colors[key];
 }
 return {w,sw:rr.sw,visited:rr.visited,answer:rr.activity.answer,layout:rlayout(),colors};
}
function rsaveLevel(){rdata.levels[rr.i]={...rstate(),activity:rr.activity,attempts:rr.attempts,hints:rr.hints,lastTest:rr.lastTest};rdata.last=rr.i;rstore()}
function rsetTest(result){
 rr.lastTest=result;
 rr.solved=result?.ok??false;
 rr.lit=result?.lit??[];
}
function rstart(i,reset=false,saveOnOpen=true){
 if(!RL[i]||!rdata.available.includes(i))return;
 rconf=rconfig(i);
 const saved=reset?null:rdata.levels[i];
 const activity=RL[i].activity;
 const lastTest=['switch','diagnosis','trace','plans'].includes(activity?.kind)&&!saved?.activity?null:saved?.lastTest??null;
 rr={i,w:(saved?.w??rconf.wires).map(wire=>[...wire]),pick:null,mode:'connect',sw:saved?.sw??false,
  attempts:saved?.attempts??0,hints:saved?.hints??0,theta:.54,elev:.65,zoom:rconf.automation?1.20:1,view:'iso',drag:null,ports:[],wireHits:[],
  status:lastTest?.msg??(activity?'Görev adımlarını izle.':'Kablo bağlamak için iki uç seç veya uçtan uca sürükle.'),
  tone:lastTest?.ok?'good':lastTest&&!lastTest.needsOpen&&!lastTest.pendingActivity?'bad':'',visited:saved?.visited??false,
  activity:saved?.activity??{answer:null,checked:[]},experiment:saved?.experiment??null,motion:null};
 rinitBoard(saved);
 rsetTest(lastTest);
 if(saveOnOpen)rsaveLevel();
 repair();
}
function rchange(keepTraceLight=false){
 const observed=rr.lastTest;
 const keepLight=keepTraceLight&&rr.lit.length&&(observed?.ok||observed?.traceStatus||observed?.pendingActivity);
 rsetTest(keepLight?{ok:false,lit:rr.lit,pendingActivity:true,traceStatus:'unverified',msg:rr.status}:null);
 rr.tone='';rsaveLevel();rrefresh();rdraw();
}
function rtoggleSwitch(){
 if(repairBusy||!rconf.hasSwitch)return;
 rr.sw=!rr.sw;
 rr.status=rr.sw?'Anahtar açıldı. Şimdi devreyi test et.':'Anahtar kapatıldı.';
 rchange();
}

function rwireEdited(){
 if(RL[rr.i].activity?.kind==='switch')rr.activity.checked=[];
 rr.experiment=null;
 rchange();
}

function rmachineScene(index=rr.experiment){
 const machine=rconf.automation;
 return index?machine.steps[index-1]:machine.start;
}

function rmachineFrame(){return rr.motion??rmachineScene().scene;}

function rmachineFanFrame(){
 if(rconf.automation?.kind!=='fan'||rr.motion||rr.fanFrame||!rmachineFrame().spin)return;
 const scene=rr;
 scene.fanFrame=requestAnimationFrame(()=>{
  scene.fanFrame=0;
  if(rr===scene&&$('#rscene')&&!rr.motion&&rmachineFrame().spin)rdraw();
 });
}

function rplayMachine(from,to){
 if(!rconf.automation||to===null||to<=0||from===to||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const previous=rmachineScene(from).scene,next=rmachineScene(to).scene,kind=rconf.automation.kind;
 const scene=rr, started=performance.now();
 return new Promise(resolve=>{
  function tick(now){
   const t=Math.min(1,(now-started)/1350);
   const phase=(begin,end)=>{
    const n=Math.min(1,Math.max(0,(t-begin)/(end-begin)));
    return n*n*(3-2*n);
   };
   const frame={};
   for(const [key,value] of Object.entries(next)){
    let amount=phase(0,1);
    if(kind==='gate')amount=key==='car'?phase(0,.7):phase(.7,1);
    if(kind==='gate'&&key==='signal')amount=Number(t>=.7);
    if(kind==='park'&&key==='signal')amount=Number(t>=.8);
    if(kind==='sort'&&key==='arm')amount=phase(.42,.54);
    if(kind==='sort'&&key.endsWith('Lane'))amount=phase(.54,.73);
    if(kind==='light'&&key==='lamp')amount=phase(.55,1);
    frame[key]=previous[key]+(value-previous[key])*amount;
   }
   if(kind==='water')frame.lamp=Number(frame.water>=.79);
   if(kind==='fan')frame.spin=Number(frame.heat>=.6);
   scene.motion=t<1?frame:null;
   if(rr!==scene||!$('#rscene')){resolve();return;}
   rdraw();
   if(t<1)requestAnimationFrame(tick);else resolve();
  }
  requestAnimationFrame(tick);
 });
}

function rrefreshMachine(){
 const machine=rconf.automation;
 const progress=rr.experiment;
 const step=progress===null?null:machine.steps[progress];
 const status=$('#rmachineStatus');
 status.hidden=progress===null;
 status.textContent=progress===null?'':`${progress}/${machine.steps.length} adım`;
 $('#rtest').hidden=progress!==null;
 const button=$('#rmachineStep');
 button.hidden=!step;
 if(step){button.textContent=step.button;button.onclick=()=>rtest(step.id);}
 const restart=$('#rmachineRestart');
 restart.hidden=progress===null||progress===0;
 restart.onclick=()=>rtest('restart');
}
function rvisible(p){return !p.back||Math.cos(rr.theta+(p.angle||0))<-.27||rr.elev>1.32}
function rselect(id){if(rr.mode==='move'||rr.mode==='paint')return;if(RL[rr.i].activity?.kind==='plans'||!rconf.ports[id]||!rvisible(rconf.ports[id]))return;if(rr.mode==='delete'){rr.status='Kablo silmek için kablonun üzerine ya da listede × simgesine tıkla.';rrefresh();return}if(!rr.pick){rr.pick=id;rr.status=rconf.ports[id].label+' seçildi. Şimdi ikinci bağlantı ucunu seç.'}else if(rr.pick===id){rr.pick=null;rr.status='Seçim kaldırıldı.'}else{let a=rr.pick;rr.pick=null;if(rr.w.some(w=>w.includes(a)&&w.includes(id))){rr.status='Bu iki uç zaten birbirine bağlı.'}else{rr.w.push([a,id]);if(rr.paint)rr.colors[rwireKey([a,id])]=rr.paint;playCitySound();rr.status='Kablo bağlandı. Devreyi test edebilirsin.';rwireEdited();return}}rrefresh();rdraw()}
function rdelete(i){if(RL[rr.i].activity?.kind==='plans'||i<0||i>=rr.w.length)return;delete rr.colors[rwireKey(rr.w[i])];rr.w.splice(i,1);rr.pick=null;rr.status='Kablo çıkarıldı.';rwireEdited()}
function rcam(v){
 const housing=rconf.parts.find(p=>p.type==='house'||p.type==='traffic');
 const angle=(v==='front'||v==='back')&&housing?housing.angle:0;
 const view={iso:[.54,.65],top:[0,Math.PI/2],front:[0,.2],side:[Math.PI/2,.32],back:[Math.PI,.48]}[v];
 if(!view)return;
 [rr.theta,rr.elev]=view;rr.theta-=angle;rr.view=v;rr.zoom=v==='iso'&&rconf.automation?1.20:1;
 if(v==='back'||v==='top')rr.visited=true;
 rr.pick=null;rsaveLevel();rrefresh();rdraw();
}
function rstarMarkup(stars){
 return `<span class="rstars" role="img" aria-label="${stars}/3 yıldız" title="${stars}/3 yıldız">${[1,2,3].map(rank=>
  `<span class="${rank<=stars?'earned':'unearned'}" aria-hidden="true">${rank<=stars?'★':'☆'}</span>`).join('')}</span>`;
}

function rrefreshOutputs(){
 if(rconf.automation){rrefreshMachine();return;}
 const readout=$('#rreadout');
 const result=rr.lastTest;
 readout.hidden=!result;
 $('#routputs').innerHTML=rconf.outputs.map(({id,name,col})=>{
  const on=rr.lit.includes(id);
  const state=result?(on?'Yanıyor':'Sönük'):'Bekliyor';
  return `<span class="routput${on?' on':''}" style="--lamp-color:${col}"><i aria-hidden="true"></i><span>${esc(name)}</span><strong>${state}</strong></span>`;
 }).join('');
 const showLights=$('#rshowLights');
 showLights.hidden=!rr.lit.length||!['house','traffic'].includes(RL[rr.i].kind);
}

const ractivityTitles={switch:'Anahtar deneyi',diagnosis:'Arızanın nedeni',preserve:'Kırmızı kol',
 trace:'Akım yolu',plans:'Planları karşılaştır',budget:'Kablo sınırı'};
const rwireKey=wire=>wire.slice().sort().join('|');

function ractivityMarkup(activity){
 if(!activity)return '';
 const {kind,options=[]}=activity;
 const buttons=options.map(option=>{
  const [id,label]=kind==='plans'?[option.id,option.label]:option;
  return `<button type="button" class="rl-btn rl-btn-sm rl-btn-outline" data-rchoice="${id}" aria-pressed="false">${esc(label)}</button>`;
 }).join('');
 if(kind==='trace')return `<section class="ractivity rtrace" aria-labelledby="ractivityTitle">
  <div class="rtrace-intro">
   <div class="rtrace-heading"><h3 id="ractivityTitle">Akım yolu</h3><span id="rtraceCount"></span></div>
   <p id="ractivityNote" aria-live="polite"></p>
  </div>
  <ol class="rtrace-slots" aria-label="Akım yoluna eklenen adımlar">
   ${options.map((_,i)=>`<li><b>${i+1}</b><span data-rslot></span></li>`).join('')}
  </ol>
  <div class="ractivity-options" role="group" aria-label="Akım yoluna ekle">${buttons}
   <button type="button" id="rclearTrace" class="rl-btn rl-btn-sm rl-btn-ghost" aria-label="Son adımı geri al">Geri al</button>
  </div>
 </section>`;
 return `<section class="ractivity" aria-labelledby="ractivityTitle">
  <h3 id="ractivityTitle">${ractivityTitles[kind]}</h3>
  ${buttons?`<div class="ractivity-options" role="group" aria-labelledby="ractivityTitle">${buttons}</div>`:''}
  <p id="ractivityNote" aria-live="polite"></p>
 </section>`;
}

function rrefreshActivity(lesson){
 const activity=lesson.activity;
 if(!activity)return;
 const {kind,options=[]}=activity;
 const {answer,checked}=rr.activity;
 const sequence=Array.isArray(answer)?answer:[];
 let selected=answer, note='';
 if(kind==='switch'){
  note=checked.includes('off')?'✓ Kapalı konum gözlemlendi.':'1. Kapalı konumu test et.';
  note+=rr.solved?' ✓ Açık konum gözlemlendi.':' 2. Açık konumu test et.';
 }else if(kind==='trace'){
  const names=Object.fromEntries(options);
  const total=options.length;
  $('#rtraceCount').textContent=`${sequence.length}/${total} adım`;
  document.querySelectorAll('[data-rslot]').forEach((slot,i)=>{
   const step=names[sequence[i]];
   slot.textContent=step??'Boş';
   slot.parentElement.classList.toggle('filled',Boolean(step));
  });
  if(rr.solved)note='Akım yolu doğrulandı.';
  else if(rr.lastTest?.traceStatus==='incorrect')note='Sıra uyuşmadı. Son adımları geri alıp kabloları yeniden takip et.';
  else if(!sequence.length)note='Pil + ile başla. Kabloları izle ve sıradaki parçayı seç.';
  else if(sequence.length<total)note='Sıradaki parçayı seç. Yol Pil − ucunda biter.';
  else note=rr.sw?'Sırayı doğrula düğmesine bas.':'Anahtarı aç, ardından Sırayı doğrula düğmesine bas.';
  $('#rclearTrace').disabled=!sequence.length;
 }else if(kind==='plans'){
  const actual=new Set(rr.w.map(rwireKey));
  selected=options.find(({wires})=>wires.length===actual.size&&wires.every(wire=>actual.has(rwireKey(wire))))?.id;
  note=`${checked.length}/${options.length} plan test edildi.`;
  if(checked.length===options.length&&!rr.solved)note+=' Güvenli planı seçip tekrar test et.';
 }else if(kind==='preserve'||kind==='budget'){
  const actual=new Set(rr.w.map(rwireKey));
  const original=kind==='preserve'?activity.wires:lesson.initial;
  const removed=original.filter(wire=>!actual.has(rwireKey(wire))).length;
  note=kind==='preserve'?`${original.length-removed}/${original.length} kırmızı kol kablosu yerinde.`:
   `Çıkarılan kablo ${removed}/${activity.removed}.`;
 }else{
  note=selected?'Teşhis seçildi. Onarımı yapıp devreyi test et.':'Modeli incele ve bir neden seç.';
 }
 $('#ractivityNote').textContent=note;
 document.querySelectorAll('[data-rchoice]').forEach(button=>{
  const id=button.dataset.rchoice;
  const pressed=kind==='trace'?sequence.includes(id):selected===id;
  button.setAttribute('aria-pressed',pressed);
  button.classList.toggle('ractive',pressed);
  if(kind==='trace')button.classList.toggle('rtrace-start',!sequence.length&&id==='p+');
  if(kind==='plans')button.textContent=options.find(option=>option.id===id).label+(checked.includes(id)?' ✓':'');
  button.onclick=()=>{
   if(pressed)return;
   if(kind==='plans')rr.w=options.find(option=>option.id===id).wires.map(wire=>wire.slice());
   else rr.activity.answer=kind==='trace'?[...sequence,id]:id;
   rr.status=kind==='plans'?'Hazır plan yüklendi. Devreyi test et.':'Seçim kaydedildi.';
   rchange(kind==='trace');
  };
 });
}

function rrenderUnits(map,unlocked){
 const unitsInMap=[...map.querySelectorAll('[data-unit]')];
 const openUnits=new Set(unitsInMap.filter(unit=>unit.open).map(unit=>Number(unit.dataset.unit)));
 if(!unitsInMap.length)openUnits.add(RL[rr.i].unitIndex);
 map.innerHTML=repairUnits.map((unit,unitIndex)=>{
  const completed=unit.ids.filter(id=>rdata.done[id]).length;
  const current=RL[rr.i].unitIndex===unitIndex;
  const locked=!unit.ids.some(id=>unlocked.has(id));
  return `<details class="runit${current?' current-unit':''}" data-unit="${unitIndex}" ${openUnits.has(unitIndex)?'open':''}>
    <summary><span><small>Ünite ${unitIndex+1}${locked?' · Kilitli':''}</small><b>${esc(unit.name)}</b></span><span class="rl-badge rl-badge-sm rl-badge-soft rl-badge-info runit-count" aria-label="${unit.ids.length} görevden ${completed} tamamlandı">${completed}/${unit.ids.length}</span></summary>
    <div class="runit-lessons">${unit.ids.map(id=>{
     const lesson=RL[id],stars=rdata.done[id]||0,locked=!unlocked.has(id);
     return `<button class="rlevel ${id===rr.i?'current':''}" data-rl="${id}" ${id===rr.i?'aria-current="step"':''} ${locked?'disabled':''}>
       <span class="rnum" aria-hidden="true">${esc(lesson.icon)}</span><span><small>Bölüm ${lesson.position+1}${locked?' · Kilitli':stars?' · Tamamlandı':''}</small><b>${esc(lesson.name)}</b>${stars?rstarMarkup(stars):`<small>${esc(lesson.sub)}</small>`}</span></button>`;
    }).join('')}</div></details>`;
 }).join('');
 map.querySelectorAll('[data-rl]').forEach(button=>button.onclick=()=>{
  const level=Number(button.dataset.rl);
  $('#rMissions').close();
  rstart(level);
  $('#rgoalTitle').focus({preventScroll:true});
 });
}

function rrefresh(){
 const map=$('#rlevels');
 if(!map)return;
 const completed=repairOrder.filter(id=>rdata.done[id]).length;
 const stars=repairOrder.reduce((sum,id)=>sum+(rdata.done[id]||0),0);
 const total=repairOrder.length;
 const lesson=RL[rr.i];
 const plans=lesson.activity?.kind==='plans';
 const next=rnextLesson();
 $('#rStars').textContent=`${stars}/${total*3} yıldız`;
 $('#rgoalStars').innerHTML=rstarMarkup(rdata.done[rr.i]||0);
 $('#rXP').textContent=`${completed*50} XP`;
 const mapState=JSON.stringify([rr.i,rdata.available,rdata.done]);
 if(map.dataset.state!==mapState){
  rrenderUnits(map,new Set(rdata.available));
  map.dataset.state=mapState;
 }
 $('#rprogress').max=total;
 $('#rprogress').value=completed;
 $('#rdone').textContent=`${completed}/${total} görev tamamlandı`;
 const status=$('#rstatus');
 status.dataset.tone=rr.tone;
 status.textContent=rr.status;
 $('#rConnectionStatus').textContent=rr.status;
 $('#rfeedback').hidden=Boolean(lesson.activity&&!rr.lastTest&&rr.status==='Görev adımlarını izle.');
 const faultBox=$('#rFaultAlert');
 const fault=rr.lastTest?.fault;
 if(faultBox){
  faultBox.hidden=!fault;
  if(fault){
   faultBox.dataset.severity=fault.severity||'warning';
   faultBox.innerHTML=`<span class="rfault-icon" aria-hidden="true">${fault.severity==='danger'?'⚡':'⚠️'}</span>
    <div class="rfault-body">
     <strong>${esc(fault.title)}</strong>
     <p>${esc(fault.physics)}</p>
     <p class="rfault-fix"><b>Çözüm:</b> ${esc(fault.fix)}</p>
    </div>`;
  }else{
   faultBox.innerHTML='';
  }
 }
 rrefreshOutputs();
 rrefreshActivity(lesson);
 const nextButton=$('#rnext');
 const routeComplete=completed===total;
 nextButton.hidden=next===null&&!routeComplete;
 if(!nextButton.hidden){
  const target=RL[next];
  const nextLabel=routeComplete?'Robotik Projeler':target.position<lesson.position?'Eksik göreve dön':
   target.unitIndex!==lesson.unitIndex?'Sonraki ünite':'Sonraki görev';
  nextButton.querySelector('span').textContent=nextLabel;
  nextButton.title=nextLabel;
  nextButton.setAttribute('aria-label',nextLabel);
 }
 rrefreshTools();
 for(const [id,mode] of [['#rmode','connect'],['#rremove','delete'],['#rpaint','paint'],['#rmove','move']]){
  $(id).classList.toggle('ractive',rr.mode===mode);
  $(id).setAttribute('aria-pressed',rr.mode===mode);
 }
 const switchButton=$('#rswitch');
 const switchLabel=rr.sw?'Anahtar açık':'Anahtar kapalı';
 switchButton.hidden=!rconf.hasSwitch;
 switchButton.querySelector('.rswitch-label').textContent=switchLabel;
 switchButton.querySelector('.rswitch-short').textContent=rr.sw?'Açık':'Kapalı';
 switchButton.setAttribute('aria-label',switchLabel);
 switchButton.setAttribute('aria-pressed',rr.sw);
 switchButton.classList.toggle('ractive',rr.sw);
 document.querySelectorAll('[data-rview]').forEach(b=>{
  b.classList.toggle('ractive',b.dataset.rview===rr.view);
  b.setAttribute('aria-pressed',b.dataset.rview===rr.view);
 });
 $('#rtries').textContent=`Test: ${rr.attempts} · İpucu: ${rr.hints}`;
 $('#rwireCount').textContent=rr.w.length;
 const label=id=>rvisible(rconf.ports[id])?rconf.ports[id].label:'Arka uç';
 const wires=$('#rwirelist');
 wires.innerHTML=rr.w.map(([a,b],i)=>`<div class="rwire"><input type="color" data-rcolor="${i}" value="${rwireColor([a,b],i)}" title="Kablo rengini değiştir" aria-label="${esc(label(a))} ile ${esc(label(b))} arasındaki kablonun rengi"><span>${esc(label(a))} ↔ ${esc(label(b))}</span>${plans?'':`<button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" data-rdel="${i}" aria-label="${esc(label(a))} ile ${esc(label(b))} arasındaki kabloyu çıkar" title="Kabloyu çıkar">×</button>`}</div>`).join('')||'<p>Kablo yok.</p>';
 wires.querySelectorAll('[data-rcolor]').forEach(field=>field.onchange=()=>rpaintWire(Number(field.dataset.rcolor),field.value));
 wires.querySelectorAll('[data-rdel]').forEach(button=>button.onclick=()=>{
  const index=Number(button.dataset.rdel), hadFocus=document.activeElement===button;
  rdelete(index);
  if(hadFocus&&!button.isConnected) (wires.children[index]?.querySelector('button')||wires.lastElementChild?.querySelector('button')||$('#rConnections .rclose')).focus();
 });
 $('.rterminals').hidden=plans||rr.mode!=='connect';
 const ports=$('#rports'), visible=Object.values(rconf.ports).filter(rvisible);
 if(ports.children.length!==visible.length || visible.some((port,index)=>ports.children[index]?.dataset.rport!==port.id)){
  ports.innerHTML=visible.map(port=>`<button type="button" class="rl-btn rl-btn-sm rl-btn-outline" data-rport="${port.id}">${esc(port.label)}</button>`).join('');
  ports.querySelectorAll('button').forEach(button=>button.onclick=()=>rselect(button.dataset.rport));
 }
 for(const button of ports.children){
  const picked=rr.pick===button.dataset.rport;
  button.classList.toggle('ractive',picked);
  button.setAttribute('aria-pressed',picked);
 }
}
function rdialog(id,title,content){
 return `<dialog class="rdialog" id="${id}" aria-labelledby="${id}Title">
  <div class="rdialog-head">
   <h2 id="${id}Title">${title}</h2>
   <form method="dialog"><button type="submit" class="rl-btn rl-btn-sm rl-btn-outline rclose">Kapat</button></form>
  </div>
  <div class="rdialog-body">${content}</div>
 </dialog>`;
}

function rmissionDialogs(lesson){
 const machine=rconf.automation;
 return rdialog('rMissions','Şehir görevleri',`
  <div class="rmap-progress">
   <p id="rdone"></p>
   <div id="rxp" aria-label="Öğrenci puanı"><span id="rStars"></span><span id="rXP"></span></div>
  </div>
  <progress id="rprogress" class="rl-progress rl-progress-primary" aria-label="Tamamlanan görevler"></progress>
  <button type="button" id="rRobotProjects" class="rl-btn rl-btn-sm rl-btn-outline">Robotik Projeler →</button>
  <div class="rlevels" id="rlevels"></div>`)+
  rdialog('rBrief',esc(lesson.name),`
   <p class="rbrief-topic">${esc(lesson.topic)}</p>
   <p>${esc(lesson.story.replace('Piko',cityData.robot.nickname))}</p>
   <p>${esc(lesson.desc)}</p>
   ${rconf.hasSwitch&&!lesson.activity?'<p>Açık konumda test et. Sistem kapalı konumu da denetler.</p>':''}
   <p id="rTeacherNote" class="rnote" hidden></p>
   ${machine?`<p>Güç uçlarını Pil + ve Pil − hatlarına bağla. ${esc(machine.sensor)} sinyalini Kontrol Giriş ucuna, ${esc(machine.output)} girişini Kontrol Çıkış ucuna bağla.</p>`:''}
   <p id="rChallenge" class="rnote" hidden></p>
   <div class="rbrief-actions">
    <button id="ideas" type="button" class="rl-btn rl-btn-sm rl-btn-primary">İcat defterim</button>
    <button id="soundSwitch" type="button" class="rl-btn rl-btn-sm rl-btn-outline" aria-pressed="${cityAudio?.state==='running'}">${cityAudio?.state==='running'?'Ses açık':'Ses kapalı'}</button>
    ${fullPlatform?'<button id="rfree" type="button" class="rl-btn rl-btn-sm rl-btn-outline">Serbest tasarım</button>':''}
    <span id="rtries" class="rsmall"></span>
   </div>`)+
  rdialog('rConnections','Bağlantılar',`
   <div class="rterminals">
    <h3 id="rportTitle">Görünen uçlar</h3>
    <div id="rports" class="rportlist" role="group" aria-labelledby="rportTitle"></div>
   </div>
   <div id="rwirelist" class="rwirelist"></div>
   <p id="rConnectionStatus" class="rsmall" role="status"></p>`);
}

function rplaceActivity(){
 const dialog=$('#rActivity');
 if(!dialog)return;
 const compact=matchMedia('(max-width: 420px) and (max-height: 710px), (max-width: 380px) and (max-height: 760px), (max-width: 620px) and (max-height: 580px)').matches;
 const dock=$('#rActivityDock');
 if(dock.hidden===compact)return;
 const controls=$('.ractivity');
 if(!compact&&dialog.open)dialog.close();
 const destination=compact?dialog.querySelector('.rdialog-body'):dock;
 destination.append(controls);
 dock.hidden=compact;
 $('#rOpenActivity').hidden=!compact;
}

function repair(){
 const lesson=RL[rr.i];
 const plans=lesson.activity?.kind==='plans';
 const trace=lesson.activity?.kind==='trace';
 const previousCanvas=$('#rscene');
 app.innerHTML=`<div class="repair">
  <section class="rpanel rl-card rwork" aria-labelledby="rgoalTitle">
   <div class="rbar">
    <div class="rgoal">
     <p class="rgoal-meta">${districts[lesson.unitIndex]} · Görev ${lesson.unitPosition+1}/${repairUnits[lesson.unitIndex].ids.length}</p>
     <div class="rgoal-heading"><h1 id="rgoalTitle" tabindex="-1">${esc(lesson.name)}</h1><span id="rgoalStars"></span></div>
    </div>
    <div class="rhead-actions">
     <button id="rOpenMissions" type="button" class="rl-btn rl-btn-sm rl-btn-outline" aria-haspopup="dialog" data-rdialog="rMissions">Görevler</button>
     <div id="cityCoach"></div>
    </div>
    <div class="rbrief">
     <p>${esc(lesson.desc)}</p>
     <div class="rbrief-links">
      ${lesson.activity?`<button id="rOpenActivity" class="rl-btn rl-btn-sm rl-btn-outline" type="button" aria-haspopup="dialog" data-rdialog="rActivity" hidden>Adımlar</button>`:''}
      <button id="rOpenBrief" class="rl-btn rl-btn-sm rl-btn-ghost" type="button" aria-haspopup="dialog" data-rdialog="rBrief">Ayrıntılar</button>
     </div>
    </div>
    <div class="ractions" role="group" aria-label="Devre işlemleri">
     <button id="rtest" type="button" class="rl-btn rl-btn-primary">${rconf.automation?'Bağlantıları denetle':trace?'Sırayı doğrula':'Devreyi test et'}</button>
     ${rconf.automation?`<button id="rmachineStep" type="button" class="rl-btn rl-btn-primary" hidden></button>
     <button id="rmachineRestart" type="button" class="rl-btn rl-btn-outline" hidden>Yeniden dene</button>`:''}
     <button id="rreset" type="button" class="rl-btn rl-btn-outline">Sıfırla</button>
     <button id="rhint" type="button" class="rl-btn rl-btn-ghost">İpucu</button>
     <button id="rswitch" type="button" class="rl-btn rl-btn-outline" ${rconf.hasSwitch?'':'hidden'}>
      <span class="rswitch-label">Anahtar</span><span class="rswitch-short" aria-hidden="true"></span>
     </button>
     <button id="rnext" type="button" class="rl-btn rl-btn-outline" hidden><span>Sonraki görev</span><b aria-hidden="true">→</b></button>
    </div>
   </div>
   <div class="rfeedback" id="rfeedback">
    <p class="rstatus" id="rstatus" role="status"></p>
    ${rconf.automation?`<span id="rmachineStatus" class="rmachine-progress" hidden></span>`:`
    <button id="rshowLights" class="rl-btn rl-btn-sm rl-btn-outline" type="button" aria-label="Işıkları göster" hidden>Işıklar</button>
    <div id="rreadout" class="rreadout" role="group" aria-label="Lambaların durumu" hidden>
     <div id="routputs" class="routputs"></div>
    </div>`}
   </div>
   <aside class="rfault-alert" id="rFaultAlert" role="alert" hidden></aside>
   <section class="rconflict" id="rconflict" aria-labelledby="rconflictTitle" hidden>
    <div role="status">
     <h3 id="rconflictTitle">Bu devre başka bir oturumda güncellendi</h3>
     <p>Hangi taslakla devam etmek istersin?</p>
    </div>
    <div class="row">
     <button type="button" class="rl-btn rl-btn-sm rl-btn-primary" id="rLoadServerDraft">Güncel taslağı aç</button>
     <button type="button" class="rl-btn rl-btn-sm rl-btn-outline" id="rKeepLocalDraft">Bu sekmedekini kaydet</button>
    </div>
   </section>
   ${lesson.activity?`<div id="rActivityDock">${ractivityMarkup(lesson.activity)}</div>`:''}
   ${rtoolsMarkup(plans)}
   <div class="rscene${rconf.automation?' rscene-machine':''}">
    <canvas id="rscene" tabindex="0" width="1000" height="560" aria-describedby="rsceneHint" aria-label="${rconf.automation?'Döndürülebilir üç boyutlu makine sahnesi':'Döndürülebilir üç boyutlu elektronik devre'}"></canvas>
    <svg aria-hidden="true" id="rselection"><polygon vector-effect="non-scaling-stroke"/><line vector-effect="non-scaling-stroke"/></svg>
    <button type="button" id="rhandle" aria-label="Seçili parçayı döndür" title="Sürükleyerek açıyı ayarla veya 90° döndürmek için dokun" hidden>
     <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M20 11A8 8 0 1 0 18 17M20 4v7h-7" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <div class="rlabel"></div>
   </div>
   <div class="rlegend">
    <div class="rviews" role="group" aria-label="Kamera görünümü">
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" data-rview="iso">3B</button>
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" data-rview="top">Üst</button>
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" data-rview="front">Ön</button>
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" data-rview="side">Yan</button>
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" data-rview="back">Arka</button>
    </div>
    <div class="rzoom" role="group" aria-label="Yakınlaştırma">
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" id="rminus" aria-label="Uzaklaştır" title="Uzaklaştır">−</button>
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" id="rplus" aria-label="Yakınlaştır" title="Yakınlaştır">+</button>
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" id="rfit" aria-label="Devreyi ekrana sığdır" title="Devreyi ekrana sığdır">
      <span>Sığdır</span><b aria-hidden="true">⤢</b>
     </button>
    </div>
    <select id="inspectPart" aria-label="Parçayı yakından incele"><option value="">İncele</option>
     ${rconf.parts.map((part,i)=>`<option value="${i}">${esc(rpartName(part))}</option>`).join('')}
    </select>
    <span class="rlegend-hint" id="rsceneHint">${plans?'Modeli döndürmek için boş alanda sürükle.':rconf.automation?'Boş alanda sürükle · Kart düğmesine basarak denetle veya çalıştır.':rconf.hasSwitch?'Boş alanda sürükle · Anahtara dokunarak aç veya kapat.':'Boş alanda sürükleyerek kamerayı çevir.'}</span>
   </div>
   ${rmissionDialogs(lesson)}
   ${lesson.activity?rdialog('rActivity','Görev adımları',''):''}
  </section>
 </div>`;
 if(previousCanvas&&window.Robo3D?.reuseRepairCanvas(previousCanvas))$('#rscene').replaceWith(previousCanvas);
 rplaceActivity();
 for(const button of document.querySelectorAll('[data-rdialog]')){
  button.onclick=()=>document.getElementById(button.dataset.rdialog).showModal();
 }
 if($('#rfree'))$('#rfree').onclick=()=>{$('#rBrief').close();go('studio')};
 $('#rRobotProjects').onclick=()=>{$('#rMissions').close();go('robotics')};
 $('#rtest').onclick=rtest;$('#rhint').onclick=()=>{rr.hints++;rr.tone='';rr.status='💡 '+RL[rr.i].hint;rsaveLevel();rrefresh()};$('#rreset').onclick=()=>rstart(rr.i,true);$('#rnext').onclick=()=>{
  const next=rnextLesson();
  if(next===null){
   if(repairOrder.every(id=>rdata.done[id]))go('robotics');
   return;
  }
  rstart(next);
  $('#rgoalTitle').focus({preventScroll:true});
 };$('#rswitch').onclick=rtoggleSwitch;$('#rplus').onclick=()=>{rr.zoom=Math.min(1.65,rr.zoom*1.12);rdraw()};$('#rminus').onclick=()=>{rr.zoom=Math.max(.65,rr.zoom/1.12);rdraw()};document.querySelectorAll('[data-rview]').forEach(b=>b.onclick=()=>rcam(b.dataset.rview));let cv=$('#rscene');function pt(e){let r=cv.getBoundingClientRect();return [(e.clientX-r.left)*cv.width/r.width,(e.clientY-r.top)*cv.height/r.height]}
 on('#soundSwitch',toggleCityAudio);
 rmountPartLabels();
 rbindTools(cv,plans);
 const undoTrace=$('#rclearTrace');
 if(undoTrace)undoTrace.onclick=()=>{
  rr.activity.answer=rr.activity.answer.slice(0,-1);
  rr.status='Akım yolundaki son adım kaldırıldı.';
  rchange(true);
  if(undoTrace.disabled) $('[data-rchoice="p+"]').focus();
 };
 if($('#rshowLights'))$('#rshowLights').onclick=()=>rcam('front');
 const inspector=$('#inspectPart'),regularHint=$('#rsceneHint').textContent;
 $('#rsceneHint').dataset.regular=regularHint;
 const inspect=()=>{
  const part=rconf.parts[inspector.value];
  rr.focus=part?[part.x,part.y,repairParts[part.type].height*.48]:null;
  rr.zoom=1;
  const note=part?repairParts[part.type].note:regularHint;
  inspector.title=note;
  $('#rsceneHint').dataset.regular=note;
  rrefreshTools();
  rdraw();
 };
 inspector.onchange=inspect;
 $('#rfit').onclick=()=>{inspector.value='';inspect()};
 const targetAt=(p,tolerance)=>{
  if(rr.mode==='move')return rpartAt(cv,p)?.key;
  if(rr.mode==='connect'){
   let terminal;
   for(const port of rr.ports){
    const distance=Math.hypot(port.x-p[0],port.y-p[1]);
    if(distance<tolerance){terminal=port;tolerance=distance;}
   }
   return terminal?.id;
  }
  if(cv.dataset.renderer==='webgl'&&window.Robo3D)return window.Robo3D.pickRepairWire(p);
  let wire;
  for(const segment of rr.wireHits){
   const distance=rsegdist(p,segment.a,segment.b);
   if(distance<tolerance){wire=segment.i;tolerance=distance;}
  }
  return wire;
 };
 const tolerance=()=>12*cv.width/(cv.clientWidth||cv.width);
 const availableControl=kind=>{
  if(kind==='switch')return repairBusy?null:$('#rswitch');
  if(kind==='machine'){
   const button=rr.experiment===null?$('#rtest'):$('#rmachineStep');
   if(button&&!button.hidden&&!button.disabled)return button;
  }
  return null;
 };
 const controlAt=p=>{
  if(rr.mode!=='connect'||(!rconf.hasSwitch&&!rconf.automation))return undefined;
  const kind=cv.dataset.renderer==='webgl'&&window.Robo3D
   ? window.Robo3D.pickRepairControl(cv,p)
   : rr.controls?.find(({point})=>Math.hypot(p[0]-point[0],p[1]-point[1])<=tolerance()*1.2)?.kind;
  return availableControl(kind)?kind:undefined;
 };
 cv.onpointerdown=e=>{
  if(!e.isPrimary||repairBusy||rr.drag)return;
  const p=pt(e);
  const placement=rr.mode==='move'&&e.button===0?rbeginMove(cv,p):null;
  const control=rr.mode==='connect'&&e.button===0&&targetAt(p,tolerance())===undefined?controlAt(p):undefined;
  rr.drag={p,client:[e.clientX,e.clientY],a:rr.theta,e:rr.elev,id:e.pointerId,control,placement,move:false,
    port:!plans&&rr.mode==='connect'&&e.button===0?targetAt(p,tolerance()*1.2):undefined};
  cv.setPointerCapture(e.pointerId);
 };
 cv.onpointermove=e=>{
  if(!e.isPrimary||rr.drag&&rr.drag.id!==e.pointerId)return;
  const p=pt(e);
  if(!rr.drag){
   const hit=targetAt(p,tolerance());
   cv.style.cursor=rr.mode==='move'&&hit?(hit==='battery'?'not-allowed':'move'):hit!==undefined||controlAt(p)?'pointer':'grab';
   return;
  }
  const dx=p[0]-rr.drag.p[0],dy=p[1]-rr.drag.p[1];
  if(rr.drag.move||Math.hypot(e.clientX-rr.drag.client[0],e.clientY-rr.drag.client[1])>7){
   rr.drag.move=true;
   if(rr.drag.placement){
    rdragMove(rr.drag.placement,p);
    return;
   }
   if(rr.drag.port!==undefined){
    previewCable(cv,rr.drag,p,targetAt(p,tolerance()*1.8));
    return;
   }
   rr.theta=rr.drag.a+dx*.007;
   rr.elev=Math.max(.09,Math.min(Math.PI/2,rr.drag.e+dy*.004));
   rr.view='custom';rr.pick=null;cv.style.cursor='grabbing';rdraw();
  }
 };
 cv.onpointerup=e=>{
  const drag=rr.drag;
  if(drag?.id!==e.pointerId)return;
  rr.drag=null;cv.style.cursor='';
  if(drag.placement){
   if(drag.move)rdragMove(drag.placement,pt(e));
   rendMove(drag.placement);
   return;
  }
  if(drag.move&&drag.port!==undefined){
   $('#cityCable')?.remove();
   const end=targetAt(pt(e),tolerance()*1.8);
   if(end!==undefined&&drag.port!==end&&!repairBusy){rr.pick=drag.port;rselect(end)}
   return;
  }
  if(drag.move){rr.visited=true;rsaveLevel();rrefresh();return;}
  if(e.button!==0||Math.hypot(e.clientX-drag.client[0],e.clientY-drag.client[1])>7)return;
  const p=pt(e),target=targetAt(p,tolerance());
  if(target!==undefined){
   if(rr.mode==='connect')rselect(target);
   else if(rr.mode==='paint')rpaintWire(target);
   else if(rr.mode==='delete')rdelete(target);
  }else if(drag.control&&drag.control===controlAt(p)){
   availableControl(drag.control)?.click();
  }
 };
 cv.onpointercancel=cv.onlostpointercapture=e=>{
  if(rr.drag?.id!==e.pointerId)return;
  $('#cityCable')?.remove();
  const {placement}=rr.drag;
  rr.drag=null;cv.style.cursor='';
  rendMove(placement,true);
 };
 cv.onpointerleave=()=>{if(!rr.drag)cv.style.cursor='';};
 cv.onwheel=e=>{
  e.preventDefault();
  if(rr.drag)return;
  rr.zoom=Math.max(.65,Math.min(1.65,rr.zoom*(e.deltaY>0?.93:1.075)));
  rdraw();
 };
 rrefresh();rdraw();
}

function rsegdist(p,a,b){let x=b[0]-a[0],y=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));return Math.hypot(p[0]-a[0]-t*x,p[1]-a[1]-t*y)}
function rshade(hex,f){let n=parseInt(hex.slice(1),16);let c=[n>>16&255,n>>8&255,n&255].map(x=>Math.min(255,Math.max(0,Math.round(x*f))));return `rgb(${c.join(',')})`}
function rdrawLegacyMachine(box,cyl,line3,markControl,rotate){
 const {kind}=rconf.automation;
 const frame=rmachineFrame(), ready=rr.experiment!==null, y=-2.2;
 for(const part of rconf.parts.filter(part=>part.pins)){
  rotate(part);
  box(part.x,part.y,.35,part.type==='control'?2.45:1.84,1.35,.31,{sensor:'#4f86a3',control:'#367f70',actuator:'#7565a7'}[part.type]);
  box(part.x,part.y-.2,.66,.93,.57,.24,'#283e50');
  if(part.type==='control'){
   const canRun=rr.experiment!==rconf.automation.steps.length;
   cyl(part.x,part.y-.50,.79,.36,.36,.49,'#102f40');
   cyl(part.x,part.y-.50,1.26,.31,.31,.19,canRun?'#67e3fa':'#547585');
   if(canRun)markControl('machine',[part.x,part.y-.50,1.45]);
  }
 }
 rotate(null);
 box(0,y,.39,10.5,2,.13,'#39576b');
 if(kind==='gate'||kind==='park'){
  box(frame.car,y,.57,1.38,.77,.42,kind==='gate'?'#44a7d2':'#e5a342');
  box(frame.car-.16,y,.99,.57,.64,.26,'#8badc5');
  if(kind==='gate'){
   for(const lane of [-1.04,1.04])box(0,y+lane,.5,.24,.25,1.62,'#829dad');
   box(0,y,2.06,.31,2.35,.23,'#a2b6c6');
   box(0,y,.51+1.56*frame.gate,.13,1.82,Math.max(.055,1.56*(1-frame.gate)),'#869fae');
   box(-1.5,y+.98,.51,.20,.22,.91,ready&&frame.signal>.5?'#7cedd4':'#537081');
  }else{
   box(.25,y,.51,.42,1.97,.51,'#8faaba');
   box(.25,y,.94,.16,.16,1.02,'#5b798a');
   box(.25,y,1.9,.43,.43,.38,ready?['#4bd48d','#ffc950','#fc606c'][Math.round(frame.signal)]:'#526b7d');
  }
 }else if(kind==='sort'){
  for(const lane of [-1,1])box(2.9,y+.73*lane,.52,3.9,1.12,.14,lane>0?'#9b5263':'#507caa');
  if(frame.red>-4.5)box(frame.red,y+.73*frame.redLane,.66,.77,.66,.45,'#e16864');
  if(frame.blue>-4.5)box(frame.blue,y+.73*frame.blueLane,.66,.77,.66,.45,'#388dd8');
  line3([.47,y,.69],[1.53,y+frame.arm*.56,.69],'#ffd176',6);
 }else if(kind==='fan'){
  box(0,y,.53,6.6,1.9,.09,'#679b76');
  for(const x of [-2.4,-1.4,-.4])cyl(x,y,.62,.28,.28,.43,'#529c69');
  box(2,y,.62,.13,.25,.88,'#839f9f');
  box(2,y,1.5,1.38,.19,1.3,'#345767');
  const angle=frame.spin&&ready?performance.now()/100:0;
  for(let i=0;i<5;i++){
   const phase=angle+i*2*Math.PI/5;
   line3([2,y+.22,2.13],[2+.50*Math.cos(phase),y+.22,2.13+.50*Math.sin(phase)],'#ade3e3',5);
  }
 }else if(kind==='water'){
  cyl(0,y,.52,1.03,1.03,frame.water*1.85,'#459fc8');
  for(const x of [-1.04,1.04])box(x,y,.52,.045,.09,2.06,'#afcbd7');
  line3([-1.04,y,1.98],[1.04,y,1.98],'#edbd62',3);
  box(1.5,y,.52,.17,.21,1.32,'#7695a7');
  cyl(1.5,y,1.8,.24,.24,.32,ready&&frame.lamp?'#ff5b6d':'#6f4156');
 }else{
  box(0,y,.54,10.4,1.96,.06,frame.dark>.5?'#1a3150':'#69899d');
  box(.2,y,.55,.15,.15,1.62,'#7794a6');
  box(.2,y,2.10,.61,.49,.18,ready&&frame.lamp>.5?'#fff0a2':'#647c8c');
 }
}

function rdraw(){
 const cv=$('#rscene');
 if(!cv?.clientWidth||!cv.clientHeight)return;
 const W=cv.clientWidth,H=cv.clientHeight;
 if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
 const ctx=cv.getContext('2d');
 if(!ctx)return;
 cv.dataset.renderer='fallback';
 // Keep both axes at the same scale when the workbench changes aspect ratio.
 const c=Math.cos(rr.theta),s=Math.sin(rr.theta),sin=Math.sin(rr.elev),cos=Math.cos(rr.elev);
 const scale=51*rr.zoom*Math.min(W/1000,H/560)*(rr.focus?2:1);
 rr.plane=([px,py],z)=>{
  const [fx,fy,fz]=rr.focus||[0,0,1.2];
  const u=(px-W/2)/scale,v=((py-H/2)/scale+(z-fz)*cos)/sin;
  return [fx+u*c+v*s,fy-u*s+v*c];
 };
 let rotating=null;
 const rP=([x,y,z])=>{
  if(rotating?.deg){
   const dx=x-rotating.x,dy=y-rotating.y;
   [x,y]=rtransform(rotating,[rotating.origin.x+dx,rotating.origin.y+dy,z]);
  }
  if(rr.focus){x-=rr.focus[0];y-=rr.focus[1];z+=1.2-rr.focus[2]}
  const v=x*s+y*c, u=x*c-y*s, h=z-1.2;
  return [W/2+u*scale,H/2+(v*sin-h*cos)*scale,v*cos+h*sin];
 };
 let bg=ctx.createLinearGradient(0,0,0,H);bg.addColorStop(0,'#142f51');bg.addColorStop(.53,'#10223d');bg.addColorStop(1,'#091425');ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);let glow=ctx.createRadialGradient(W/2,H/2,H*.06,W/2,H/2,H*.86);glow.addColorStop(0,'#39769b60');glow.addColorStop(1,'#09142500');ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
 let faces=[],strokes=[];function face(v,col,f=1,edge=false){let pts=v.map(rP);faces.push({pts,depth:pts.reduce((a,p)=>a+p[2],0)/pts.length,col:rshade(col,f),edge})}function line3(a,b,col,width=1){let p=rP(a),q=rP(b);strokes.push({pts:[p,q],depth:(p[2]+q[2])/2,col,width,line:true})}
 function box(x,y,z,w,d,h,col){let a=[x-w/2,y-d/2,z],b=[x+w/2,y-d/2,z],c=[x+w/2,y+d/2,z],d0=[x-w/2,y+d/2,z],A=[a[0],a[1],z+h],B=[b[0],b[1],z+h],C=[c[0],c[1],z+h],D=[d0[0],d0[1],z+h];face([a,b,c,d0],col,.52);face([a,b,B,A],col,.65);face([b,c,C,B],col,.8);face([c,d0,D,C],col,.86);face([d0,a,A,D],col,.68);face([A,B,C,D],col,1.17,true)}
 function cyl(x,y,z,rx,ry,h,col,n=20){let lo=[],hi=[];for(let j=0;j<n;j++){let a=j/n*2*Math.PI;lo.push([x+rx*Math.cos(a),y+ry*Math.sin(a),z]);hi.push([x+rx*Math.cos(a),y+ry*Math.sin(a),z+h])}for(let j=0;j<n;j++){let k=(j+1)%n;face([lo[j],lo[k],hi[k],hi[j]],col,.68+.32*(1+Math.cos((j+.5)/n*2*Math.PI-1.2))/2)}face(hi,col,1.18,true)}
 function cylX(x,y,z,len,rad,col,n=24){let lo=[],hi=[];for(let j=0;j<n;j++){let a=j/n*2*Math.PI;lo.push([x-len/2,y+rad*Math.cos(a),z+rad*Math.sin(a)]);hi.push([x+len/2,y+rad*Math.cos(a),z+rad*Math.sin(a)])}for(let j=0;j<n;j++){let k=(j+1)%n;face([lo[j],lo[k],hi[k],hi[j]],col,.62+.52*Math.max(0,Math.sin((j+.5)/n*2*Math.PI)))}face(lo,col,.65);face(hi,col,.95,true)}
 function ell(x,y,z,rx,ry,rz,col){let rings=[];for(let j=0;j<=8;j++){let a=-Math.PI/2+j*Math.PI/8;rings.push(Array.from({length:16},(_,k)=>{let t=k/16*2*Math.PI;return [x+rx*Math.cos(a)*Math.cos(t),y+ry*Math.cos(a)*Math.sin(t),z+rz*Math.sin(a)]}))}for(let j=0;j<8;j++)for(let k=0;k<16;k++){let t=(k+.5)/16*2*Math.PI,a=-Math.PI/2+(j+.5)*Math.PI/8;face([rings[j][k],rings[j][(k+1)%16],rings[j+1][(k+1)%16],rings[j+1][k]],col,.59+.57*Math.max(0,Math.cos(t-1.2)*Math.cos(a)*.7+Math.sin(a)*.65))}}
 function poly2(pts,fill){ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
 function flush(){ [...faces,...strokes].sort((a,b)=>a.depth-b.depth).forEach(f=>{if(f.line){let [a,b]=f.pts;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineWidth=f.width;ctx.strokeStyle=f.col;ctx.stroke();}else{poly2(f.pts,f.col);if(f.edge){ctx.strokeStyle='#ffffff20';ctx.lineWidth=1;ctx.stroke()}}});;faces=[];strokes=[]}
 rr.controls=[];
 const markControl=(kind,position)=>rr.controls.push({kind,point:rP(position)});
 // Workbench, grid and breadboard base.
 let floor=[[-8,-6,-.35],[8,-6,-.35],[8,6,-.35],[-8,6,-.35]].map(rP);poly2(floor,'#1b4666');ctx.save();ctx.beginPath();floor.forEach((p,i)=>i?ctx.lineTo(...p.slice(0,2)):ctx.moveTo(...p.slice(0,2)));ctx.closePath();ctx.clip();ctx.lineWidth=1;ctx.strokeStyle='#6bb6df38';for(let j=-8;j<=8;j++){let a=rP([j,-6,-.33]),b=rP([j,6,-.33]);ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke()}for(let j=-6;j<=6;j++){let a=rP([-8,j,-.33]),b=rP([8,j,-.33]);ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke()}ctx.restore();
 box(0,0,-.3,12,8,.42,'#334e70');box(0,0,.12,11.7,7.65,.21,'#c3d1df');flush();
 // pin holes, drawn on raised base and sorted with other geometry
 for(let x=-5.35;x<=5.4;x+=.48)for(let y=-3.3;y<=3.35;y+=.49){if(Math.abs(y)<.36)continue;let q=[ [x-.055,y-.055,.337],[x+.055,y-.055,.337],[x+.055,y+.055,.337],[x-.055,y+.055,.337] ];face(q,'#53697f')}
 for(let y of [-3.53,3.53]){line3([-5.5,y,.35],[5.5,y,.35],'#e56a73',2);line3([-5.5,y+(y<0?.15:-.15),.35],[5.5,y+(y<0?.15:-.15),.35],'#518aca',2)}
 flush();
 for(let p of rconf.parts){rotating=p;let {x,y}=p;if(p.type==='battery'){box(x,y,.34,2.15,2.75,.7,'#25334a');for(let j of [-.61,.61]){cylX(x-.15,y+j,1.02,1.43,.43,'#e2a93f');cylX(x+.66,y+j,1.02,.22,.43,'#39465a');cylX(x+.85,y+j,1.02,.15,.17,'#c3cbd4')}box(x+1.02,y,.35,.13,2.75,.72,'#263650');box(x-1.02,y,.35,.13,2.75,.72,'#263650')}
 else if(p.type==='res'){line3([x-.95,y,.62],[x+.95,y,.62],'#c6d2df',7);cylX(x,y,.7,1.3,.24,'#deb47b');for(let [j,c] of [[-.4,'#714129'],[-.18,'#252934'],[.08,'#be4450'],[.43,'#c99b36']])cylX(x+j,y,.7,.09,.245,c)}
 else if(p.type==='led'){let lit=rr.lit.includes(p.id);line3([x-.55,y,.65],[x-.22,y,1.15],'#c3d5e7',5);line3([x+.55,y,.65],[x+.22,y,1.15],'#c3d5e7',5);cyl(x,y,.87,.43,.43,.14,'#61788b');cyl(x,y,1,.34,.34,.31,p.col);ell(x,y,1.31,.34,.34,.33,lit?'#ffed9c':p.col)}
 else if(p.type==='switch'){
  box(x,y,.34,1.7,1.25,.4,'#34425b');
  cyl(x,y,.73,.45,.45,.12,'#7c8ba1');
  const grip=[x+(rr.sw ? .45 : -.45),y,1.49];
  line3([x,y,.9],grip,'#d1dce2',7);
  ell(...grip,.22,.19,.20,rr.sw?'#38d5a9':'#ffb757');
  line3([x-.95,y,.65],[x+.95,y,.65],'#9fb8cc',4);
  markControl('switch',grip);
 }
 else if(p.type==='house'){box(x,y,.34,3.25,2.8,2.32,'#e1ab79');let a=[x-1.9,y-1.55,2.66],b=[x+1.9,y-1.55,2.66],c=[x+1.9,y+1.55,2.66],d=[x-1.9,y+1.55,2.66],u=[x,y-1.55,4.05],v=[x,y+1.55,4.05];face([a,b,u],'#b65c66',.8);face([d,c,v],'#b65c66',.95);face([a,d,v,u],'#c16b76',.82);face([b,c,v,u],'#c16b76',1.05);box(x+.65,y+1.415,.34,.8,.08,1.48,'#5b4e69');box(x-.62,y+1.43,1.18,1.05,.09,.92,rr.lit.includes('l1')?'#ffe58b':'#36567c');box(x-.62,y+1.49,1.18,.07,.025,.92,'#e9e0d1');box(x-.62,y+1.49,1.62,1.05,.025,.07,'#e9e0d1');box(x,y-1.43,1.33,1.75,.1,.55,'#34445b');box(x,y-1.46,2.1,1.25,.09,.47,'#e9e0d1');box(x,y-1.517,2.17,1.11,.041,.33,rr.lit.includes('l1')?'#ffe58b':'#29445e');box(x,y-1.54,2.17,.05,.025,.33,'#e9e0d1')}
 else if(p.type==='traffic'){box(x,y,.34,2.35,1.85,.3,'#364960');cyl(x,y,.64,.22,.22,1.04,'#899bad');box(x,y,1.68,2.1,1.72,3.03,'#27354a');box(x,y+.875,1.85,1.85,.12,2.7,'#111b2a');for(let j=0;j<3;j++){let z=4.1-j*.95,col=rconf.branches[j].col,lit=rr.lit.includes('l'+(j+1));ell(x,y+.96,z,.54,.17,.36,'#536279');ell(x,y+1.05,z,.42,.22,.29,lit?col:rshadeHex(col,.48));}box(x,y-.91,1.9,1.97,.11,2.65,'#445776')}
 }
 rotating=null;
 if(rconf.automation)rdrawLegacyMachine(box,cyl,line3,markControl,p=>{rotating=p});
 function rshadeHex(col,f){let n=parseInt(col.slice(1),16);return '#'+[n>>16&255,n>>8&255,n&255].map(x=>Math.round(x*f).toString(16).padStart(2,'0')).join('')}
 // Cable arcs are real 3D polylines. Render each segment in depth order.
 rr.wireHits=[];rr.w.forEach(([a,b],i)=>{let A=rconf.ports[a]?.p,B=rconf.ports[b]?.p;if(!A||!B)return;const col=rwireColor([a,b],i);let distance=Math.hypot(A[0]-B[0],A[1]-B[1]);let height=Math.min(1.25,.35+distance*.11);let pts=[];for(let j=0;j<=30;j++){let t=j/30;pts.push([A[0]*(1-t)+B[0]*t,A[1]*(1-t)+B[1]*t+Math.sin(Math.PI*t)*(.23+(i%3)*.13),A[2]*(1-t)+B[2]*t+Math.sin(Math.PI*t)*height])}for(let j=1;j<pts.length;j++){let p1=rP(pts[j-1]),p2=rP(pts[j]);strokes.push({pts:[p1,p2],depth:(p1[2]+p2[2])/2,col,width:7,line:true,cable:true});rr.wireHits.push({a:p1,b:p2,i})}});
 for(let p of Object.values(rconf.ports))cyl(p.p[0],p.p[1],p.p[2]-.13,.13,.13,.12,'#c5d5e9',12);
 flush();
 // Glow of operating lamps, only after successful electrical test.
 for(let p of rconf.parts){rotating=p;let lights=p.type==='led'&&rr.lit.includes(p.id)?[[p.x,p.y,1.5,p.col]]:p.type==='house'&&rr.lit.includes('l1')?(Math.cos(rr.theta+p.angle)>=0?[[p.x-.62,p.y+1.5,1.65,'#ffdd79']]:[[p.x,p.y-1.54,2.33,'#ffdd79']]):p.type==='traffic'&&Math.cos(rr.theta+p.angle)>0?rconf.branches.flatMap((b,j)=>rr.lit.includes(b.l)?[[p.x,p.y+1.08,4.1-j*.95,b.col]]:[]):[];for(let [x,y,z,col] of lights){let q=rP([x,y,z]),g=ctx.createRadialGradient(q[0],q[1],2,q[0],q[1],48*rr.zoom);g.addColorStop(0,col+'aa');g.addColorStop(1,col+'00');ctx.fillStyle=g;ctx.beginPath();ctx.arc(q[0],q[1],48*rr.zoom,0,Math.PI*2);ctx.fill()}}
 rotating=null;
 // Port labels and hit targets. Rear ports deliberately cannot be selected from front.
 rr.ports=[];
 const labels=Object.values(rconf.ports).filter(rvisible).map(port=>({port,point:rP(port.p)})).sort((a,b)=>a.point[2]-b.point[2]);
 const terminalLabels=[];
 ctx.font='bold 12px system-ui';
 ctx.textAlign='center';
 for(const {port,point:[x,y]} of labels){
  const selected=rr.pick===port.id;
  rr.ports.push({id:port.id,x,y});
  ctx.beginPath();
  ctx.arc(x,y,selected?12:8,0,Math.PI*2);
  ctx.fillStyle=selected?'#ffe18a':'#0d213b';
  ctx.fill();
  ctx.lineWidth=selected?3:2;
  ctx.strokeStyle=selected?'#fff5c8':'#77e3f7';
  ctx.stroke();
  ctx.fillStyle=selected?'#fff7c7':'#a7efff';
  ctx.beginPath();
  ctx.arc(x,y,2.5,0,Math.PI*2);
  ctx.fill();
  if(rpowerPorts.includes(port.id)||rr.mode==='move'||rr.mode==='paint')continue;
  const name=port.short??port.label.replace('Direnç ','R').replace('Anahtar ','SW ');
  const width=ctx.measureText(name).width+12;
  if(rconf.automation){
   ctx.strokeStyle='#102038';
   ctx.lineWidth=2.5;
   ctx.strokeText(name,x,y-13);
  }else{
   ctx.fillStyle='#0c1a30e8';
   ctx.beginPath();
   ctx.roundRect(x-width/2,y-25,width,17,5);
   ctx.fill();
  }
  ctx.fillStyle='#e8f4ff';
  ctx.fillText(name,x,y-13);
  terminalLabels.push({point:[x,y-16.5],labelWidth:width*cv.clientWidth/W,labelHeight:17*cv.clientHeight/H});
 }
 ctx.textAlign='left';ctx.fillStyle='#a7c4e4';ctx.fillText('ROBO LAB  /  ELEKTRONİK İSTASYONU',18,H-22);ctx.textAlign='right';ctx.fillText('↻ 360°  •  '+Math.round(rr.zoom*100)+'%',W-18,H-22);
 rpositionParts(cv,rP,terminalLabels,rr.wireHits);
 rmachineFanFrame();
}
function ropen(){
 const last=rdata.last;
 rstart(rdata.available.includes(last)?last:rdata.nextLesson??repairOrder[0]);
}

window.addEventListener('resize',()=>{
 rplaceActivity();
 if($('#rscene')?.dataset.renderer==='fallback')rdraw();
});


