let roboticsData=null;
let robotBench=null;
const roboticsDrafts=new Map();
const roboticsConflicts=new Map();

function leaveRobotBench(clear=false){
 if(robotBench){
  clearTimeout(robotBench.timer);
  robotBench.view?.dispose();
  robotBench=null;
 }
 if(clear){
  roboticsData=null;
  roboticsDrafts.clear();
  roboticsConflicts.clear();
 }
}

function roboticsVersion(id){
 return roboticsData?.progress[id]?.version??0;
}
function applyRoboticsResult(id,result){
 if(!roboticsData)return;
 if(result.progress)roboticsData.progress[id]=result.progress;
 if(result.available)roboticsData.available=result.available;
 if('next' in result)roboticsData.next=result.next;
 if(typeof result.xp==='number')roboticsData.xp=result.xp;
}
function showRoboticsConflict(id,version){
 roboticsConflicts.set(id,version);
 if(robotBench?.mission.id===id)renderRobotConflict();
}
function renderRobotConflict(){
 const notice=$('#rbConflict');
 if(!notice||!robotBench)return;
 const conflict=roboticsConflicts.has(robotBench.mission.id);
 notice.hidden=!conflict;
 for(const selector of ['#rbTest','#rbHint','#rbReset','#rbLoadSaved','#rbKeepDraft']){
  const button=$(selector);
  if(button)button.disabled=robotBench.busy||(conflict&&!notice.contains(button));
 }
}
function saveRobotDraft(){
 const {mission,draft}=robotBench;
 roboticsDrafts.set(mission.id,structuredClone(draft));
 if(!roboticsConflicts.has(mission.id)){
  queueWrite('robotics-'+mission.id,'robotics/state',{mission:mission.id,draft});
 }
}
async function resolveRobotConflict(useLocal){
 const bench=robotBench,id=bench.mission.id;
 if(bench.busy)return;
 bench.busy=true;
 renderRobotConflict();
 try{
  if(useLocal){
   const version=roboticsConflicts.get(id);
   const result=await api('robotics/state',{mission:id,draft:bench.draft,version});
   if(robotBench!==bench)return;
   applyRoboticsResult(id,result);
  }else{
   const current=await api('robotics');
   if(robotBench!==bench)return;
   roboticsData=current;
   roboticsDrafts.delete(id);
  }
  roboticsConflicts.delete(id);
  roboticsDrafts.delete(id);
  showRepairSync();
  mountRobotBench(id);
  toast(useLocal?'Bu sekmedeki taslak kaydedildi.':'Güncel taslak açıldı.');
 }catch(error){
  if(error.code==='robotics_conflict')showRoboticsConflict(id,error.version);
  throw error;
 }finally{
  if(robotBench===bench){bench.busy=false;renderRobotConflict()}
 }
}

const rbPlayControls={
 'servis-butonu':[
  {label:'Butona bas',inputs:{button:1}},
  {label:'Butonu bırak',inputs:{button:0}}
 ],
 'isik-nobetcisi':[
  {label:'☀ Gündüz',inputs:{light:850}},
  {label:'☾ Gece yap',inputs:{light:180}}
 ],
 'fan-hiz':[
  {label:'Dur',inputs:{knob:100}},
  {label:'Yavaş',inputs:{knob:480}},
  {label:'Hızlı',inputs:{knob:920}}
 ],
 'park-yardimcisi':[
  {label:'Uzak (60 cm)',inputs:{distance:60}},
  {label:'Yakın (25 cm)',inputs:{distance:25}},
  {label:'Çok yakın (10 cm)',inputs:{distance:10}}
 ],
 'sergi-isigi':[
  {label:'Aydınlık + Ziyaretçi',inputs:{motion:1,light:700}},
  {label:'Karanlık + Boş',inputs:{motion:0,light:200}},
  {label:'Karanlık + Ziyaretçi',inputs:{motion:1,light:200}}
 ],
 'temassiz-kapak':[
  {label:'Elini yaklaştır',inputs:{distance:14}},
  {label:'Elini çek',inputs:{distance:55}}
 ],
 'sera-havasi':[
  {label:'Serin (22 °C)',inputs:{temperature:22,button:0}},
  {label:'Ilık (28 °C)',inputs:{temperature:28,button:0}},
  {label:'Sıcak (35 °C)',inputs:{temperature:35,button:0}},
  {label:'Bakım duruşu',inputs:{temperature:35,button:1}}
 ],
 'paket-ayirici':[
  {label:'Bekle',inputs:{button:0,reflect:500}},
  {label:'Açık paket',inputs:{button:1,reflect:850}},
  {label:'Koyu paket',inputs:{button:1,reflect:180}}
 ],
 'cizgi-araci':[
  {label:'Düz şerit',inputs:{left:850,right:820}},
  {label:'Sola dön',inputs:{left:850,right:140}},
  {label:'Sağa dön',inputs:{left:180,right:810}},
  {label:'Dur',inputs:{left:180,right:180}}
 ],
 'guvenli-teslimat':[
  {label:'Yol açık',inputs:{distance:80,left:820,right:820}},
  {label:'Engel koy!',inputs:{distance:12,left:820,right:820}},
  {label:'Sola viraj',inputs:{distance:65,left:820,right:140}}
 ]
};

function robotFieldValue(spec,value){
 if(spec.max===1)return spec.kind==='button'?(value?'Basılı':'Bırakıldı'):spec.kind==='pir'?(value?'Var':'Yok'):(value?'Yanıyor':'Sönük');
 if(spec.id==='distance'&&value===0)return 'Yankı yok';
 return spec.unit==='°'?value+'°':[value,spec.unit].join(' ').trim();
}
function rbStarMarkup(stars){
 return `<span class="rstars" role="img" aria-label="${stars}/3 yıldız" title="${stars}/3 yıldız">${[1,2,3].map(rank=>
  `<span class="${rank<=stars?'earned':'unearned'}" aria-hidden="true">${rank<=stars?'★':'☆'}</span>`).join('')}</span>`;
}
function rbDialog(id,title,content){
 return `<dialog class="rdialog rb-dialog" id="${id}" aria-labelledby="${id}Title">
  <div class="rdialog-head">
   <h2 id="${id}Title">${title}</h2>
   <form method="dialog"><button type="submit" class="rl-btn rl-btn-sm rl-btn-outline rclose">Kapat</button></form>
  </div>
  <div class="rdialog-body">${content}</div>
 </dialog>`;
}

async function showRobotics(id){
 const session=csrfToken;
 const requests=[api('robotics')];
 if(!cityData)requests.push(api('city').catch(()=>null));
 const [data,city]=await Promise.all(requests);
 if(page!=='robotics'||csrfToken!==session)return;
 roboticsData=data;
 if(city&&!cityData)cityData=city;
 const target=id&&data.available.includes(id)
  ?id
  :(data.next??data.missions.at(-1).id);
 mountRobotBench(target);
}

function rbMissionIndex(id){
 return roboticsData.missions.findIndex(m=>m.id===id);
}
function rbNextMission(id){
 const index=rbMissionIndex(id);
 const upcoming=roboticsData.missions[index+1]?.id;
 if(!roboticsData.progress[id]?.completed)return null;
 if(upcoming&&roboticsData.available.includes(upcoming)&&!roboticsData.progress[upcoming]?.completed)return upcoming;
 return roboticsData.next&&roboticsData.next!==id?roboticsData.next:null;
}

function mountRobotBench(id){
 if(!roboticsData?.available.includes(id))return;
 leaveRobotBench();
 const mission=roboticsData.missions.find(project=>project.id===id);
 const saved=roboticsData.progress[id];
 const index=rbMissionIndex(id);
 const completed=Boolean(saved?.completed);
 robotBench={
  mission,
  index,
  draft:structuredClone(roboticsDrafts.get(id)??saved?.draft??mission.initial),
  mode:'connect',
  scene:'circuit',
  selectedWire:null,
  selectedPin:null,
  faultyIds:[],
  hintPins:[],
  hoverInfo:null,
  status:'Eksik veya yanlış kablo bağlantısını bulup 3B sahnede düzelt, ardından Devreyi test et düğmesine bas.',
  tone:'',
  solved:completed,
  activePlay:null,
  busy:false,
  frames:[],
  frame:0,
  timer:0,
  view:null
 };
 const stageName=roboticsData.stages[mission.stage][0];
 app.innerHTML=`<div class="repair robotics rb-work-shell">
  <section class="rpanel rl-card rwork rb-work" aria-labelledby="rbTitle">
   <div class="rbar">
    <div class="rgoal">
     <p class="rgoal-meta">Robotik · Seviye ${mission.stage+1} (${esc(stageName)}) · Görev ${index+1}/${roboticsData.missions.length}</p>
     <div class="rgoal-heading"><h1 id="rbTitle" tabindex="-1">${esc(mission.title)}</h1><span id="rbGoalStars"></span></div>
    </div>
    <div class="rhead-actions">
     <button id="rbOpenMissions" type="button" class="rl-btn rl-btn-sm rl-btn-outline" aria-haspopup="dialog" data-rbdialog="rbMissions">Görevler</button>
     <div id="rbCoach"></div>
    </div>
    <div class="rbrief">
     <p>${esc(mission.brief)}</p>
     <div class="rbrief-links">
      <button id="rbOpenBrief" class="rl-btn rl-btn-sm rl-btn-ghost" type="button" aria-haspopup="dialog" data-rbdialog="rbBrief">Ayrıntılar</button>
     </div>
    </div>
    <div class="ractions" role="group" aria-label="Robotik devre işlemleri">
     <button id="rbTest" type="button" class="rl-btn rl-btn-primary">Devreyi test et</button>
     <button id="rbReset" type="button" class="rl-btn rl-btn-outline">Sıfırla</button>
     <button id="rbHint" type="button" class="rl-btn rl-btn-ghost">İpucu</button>
     <button id="rbSketch" type="button" class="rl-btn rl-btn-outline" hidden>Arduino kodu</button>
     <button id="rbNext" type="button" class="rl-btn rl-btn-outline" hidden><span>Sonraki görev</span><b aria-hidden="true">→</b></button>
    </div>
   </div>

   <div class="rfeedback" id="rbFeedback">
    <p class="rstatus" id="rbStatus" role="status"></p>
    <div id="rbReadout" class="rreadout rb-readout" hidden>
     <div id="rbOutputs" class="routputs"></div>
     <button id="rbReplay" type="button" class="rl-btn rl-btn-sm rl-btn-outline" hidden>Tekrar izle</button>
    </div>
   </div>

   <div class="rb-playbar" id="rbPlaybar" role="group" aria-label="Çalışan düzeneği dene" hidden>
    <span class="rb-playbar-label">Düzeneği kendin dene:</span>
    <div id="rbPlayButtons" class="rb-playbar-buttons"></div>
   </div>

   <section class="rconflict" id="rbConflict" aria-labelledby="rbConflictTitle" hidden>
    <div role="status">
     <h3 id="rbConflictTitle">Bu proje başka bir oturumda güncellendi</h3>
     <p>Hangi taslakla devam etmek istersin?</p>
    </div>
    <div class="row">
     <button type="button" class="rl-btn rl-btn-sm rl-btn-primary" id="rbLoadSaved">Güncel taslağı aç</button>
     <button type="button" class="rl-btn rl-btn-sm rl-btn-outline" id="rbKeepDraft">Bu sekmedekini kaydet</button>
    </div>
   </section>

   <div class="rbench" id="rbBench">
    <div class="rwiring" role="group" aria-label="Atölye araçları">
     <button type="button" class="rl-btn rl-btn-sm rl-btn-ghost" id="rbModeConnect" aria-pressed="true">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 9V5h6v4zM6 9v6a3 3 0 0 0 6 0V9a3 3 0 0 1 6 0v6M15 15h6v4h-6z"/></svg>
      <span class="rmode-label">Kablo bağla</span><span class="rmode-short" aria-hidden="true">Bağla</span>
     </button>
     <button type="button" class="rl-btn rl-btn-sm rl-btn-ghost" id="rbModeDelete" aria-pressed="false">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 4l14 16M5 20L19 4"/></svg>
      <span class="rmode-label">Kablo çıkar</span><span class="rmode-short" aria-hidden="true">Çıkar</span>
     </button>
    </div>
    <button id="rbOpenConnections" type="button" class="rl-btn rl-btn-sm rl-btn-outline" aria-haspopup="dialog" data-rbdialog="rbConnections">Bağlantılar <span id="rbWireCount"></span></button>
    <div class="rb-scene-switch" role="group" aria-label="Görünüm modu">
     <button type="button" class="rl-btn rl-btn-sm rl-btn-ghost" data-rbscene="circuit" aria-pressed="true">3B Devre</button>
     <button type="button" class="rl-btn rl-btn-sm rl-btn-ghost" data-rbscene="world" aria-pressed="false">3B Düzenek</button>
     <button type="button" class="rl-btn rl-btn-sm rl-btn-ghost" data-rbscene="board" aria-pressed="false">Uno R3</button>
    </div>
    <p id="rbModeHint" class="rb-mode-hint" role="status"></p>
   </div>

   <div class="rscene rb-scene-wrap">
    <canvas id="rbScene" tabindex="0" width="1000" height="560" aria-label="Döndürülebilir üç boyutlu Arduino robotik tezgâhı"></canvas>
    <svg id="rbDragCable" class="rb-drag-cable" aria-hidden="true"></svg>
    <div id="rbSceneFallback" hidden>Bu bilgisayarda WebGL kullanılamıyor. Üstteki <b>Bağlantılar</b> düğmesiyle kabloları bağlayıp test edebilirsin.</div>
    <div class="rlabel" id="rbSceneCaption">3B ARDUINO ATÖLYESİ</div>
   </div>

   <div class="rlegend">
    <div class="rviews" role="group" aria-label="Kamera görünümü">
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" data-rbview="iso" aria-pressed="true">3B</button>
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" data-rbview="top" aria-pressed="false">Üst</button>
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" data-rbview="board" aria-pressed="false">Kart</button>
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" data-rbview="world" aria-pressed="false">Düzenek</button>
    </div>
    <div class="rzoom" role="group" aria-label="Yakınlaştırma">
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" id="rbMinus" aria-label="Uzaklaştır" title="Uzaklaştır">−</button>
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" id="rbPlus" aria-label="Yakınlaştır" title="Yakınlaştır">+</button>
     <button class="rl-btn rl-btn-sm rl-btn-ghost" type="button" id="rbFit" aria-label="Kamerayı ortala" title="Kamerayı ortala"><span>Sığdır</span><b aria-hidden="true">⤢</b></button>
    </div>
    <span class="rlegend-hint" id="rbLegendHint">Bir kablo ucuna tıkla veya sürükleyip Arduino pinine bırak · Boş alanda sürükleyerek döndür.</span>
   </div>

   ${rbDialog('rbMissions','Robotik görevleri',`
    <div class="rmap-progress">
     <p id="rbDone"></p>
     <div id="rbXpBar" aria-label="Robotik puanı"><span id="rbStarsTotal"></span><span id="rbXpTotal"></span></div>
    </div>
    <progress id="rbProgress" class="rl-progress rl-progress-primary" aria-label="Tamamlanan robotik görevler"></progress>
    <div class="rlevels" id="rbLevels"></div>`)}

   ${rbDialog('rbBrief',esc(mission.title),`
    <p class="rbrief-topic">${esc(stageName)}</p>
    <p>${esc(mission.problem)}</p>
    <p>${esc(mission.power)}</p>
    <h3>Kullanılan malzemeler</h3>
    <ul>${mission.kit.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>
    <p>${esc(mission.transfer)}</p>
    <details class="rb-detail"><summary>Kart sinyalleri ve güvenlik notları</summary>
     <dl class="rb-signal-list">${mission.hardware.map(spec=>`<dt>${esc(spec.part)}</dt><dd>${esc(spec.note)}</dd>`).join('')}</dl>
    </details>
    <div class="rbrief-actions">
     <button id="rbSoundSwitch" type="button" class="rl-btn rl-btn-sm rl-btn-outline" aria-pressed="${cityAudio?.state==='running'}">${cityAudio?.state==='running'?'Ses açık':'Ses kapalı'}</button>
     <span id="rbTries" class="rsmall"></span>
    </div>`)}

   ${rbDialog('rbConnections','Bağlantılar',`
    <p class="rsmall">Her sinyal ucunu 3B sahneden veya aşağıdaki listeden uygun Arduino pinine bağlayabilirsin.</p>
    <div id="rbWireList" class="rwirelist rb-wire-dialog-list"></div>
    <p id="rbConnStatus" class="rsmall" role="status"></p>`)}
  </section>
 </div>`;

 const bench=robotBench,canvas=$('#rbScene');
 for(const button of document.querySelectorAll('[data-rbdialog]')){
  button.onclick=()=>document.getElementById(button.dataset.rbdialog).showModal();
 }
 $('#rbTest').onclick=run(()=>rbRunAction('test'));
 $('#rbReset').onclick=run(()=>rbRunAction('reset'));
 $('#rbHint').onclick=run(()=>rbRunAction('hint'));
 $('#rbSketch').onclick=run(()=>openArduinoSketch());
 $('#rbReplay').onclick=()=>{if(bench.frames.length)rbPlayFrames(bench.frames)};
 $('#rbNext').onclick=run(async()=>{
  const next=rbNextMission(mission.id);
  await flushWrites();
  if(robotBench!==bench)return;
  if(next)mountRobotBench(next);
  else go('city');
 });
 $('#rbModeConnect').onclick=()=>rbSetMode('connect');
 $('#rbModeDelete').onclick=()=>rbSetMode('delete');
 document.querySelectorAll('[data-rbscene]').forEach(button=>{
  button.onclick=()=>rbSetScene(button.dataset.rbscene);
 });
 document.querySelectorAll('[data-rbview]').forEach(button=>{
  button.onclick=()=>rbSetView(button.dataset.rbview);
 });
 $('#rbPlus').onclick=()=>bench.view?.zoomBy(1.14);
 $('#rbMinus').onclick=()=>bench.view?.zoomBy(.88);
 $('#rbFit').onclick=()=>bench.view?.center();
 $('#rbLoadSaved').onclick=run(()=>resolveRobotConflict(false));
 $('#rbKeepDraft').onclick=run(()=>resolveRobotConflict(true));
 on('#rbSoundSwitch',async()=>{
  await toggleCityAudio();
  const active=cityAudio?.state==='running';
  const btn=$('#rbSoundSwitch');
  if(btn){btn.setAttribute('aria-pressed',active);btn.textContent=active?'Ses açık':'Ses kapalı'}
 });

 rbRefresh();
 $('#rbTitle').focus({preventScroll:true});

 const tryScene=()=>{
  if(robotBench!==bench)return;
  try{
   bench.view=window.Robotics3D?.create(canvas,mission,{
    onSelectTerminal:wireId=>rbPickTerminal(wireId),
    onSelectPin:pinId=>rbPickPin(pinId),
    onWire:(wireId,pinId)=>rbConnectWire(wireId,pinId),
    onUnwire:wireId=>rbDisconnectWire(wireId),
    onInspect:info=>{
     if(robotBench!==bench)return;
     bench.hoverInfo=info?{kind:'pin',pin:info.id,info}:null;
     rbUpdateCaption();
    },
    onHover:info=>{
     if(robotBench!==bench)return;
     bench.hoverInfo=info;
     rbUpdateCaption();
    },
    onDragPreview:preview=>rbDrawDragCable(preview)
   })??null;
  }catch(error){console.warn('Robotik 3B sahne açılamadı.',error.message)}
  $('#rbSceneFallback').hidden=Boolean(bench.view);
  canvas.hidden=!bench.view;
  if(bench.view){
   bench.view.wire(bench.draft.pins);
   rbSync3D();
  }
 };
 if(window.Robotics3D)tryScene();
 else window.addEventListener('robotics-3d-ready',tryScene,{once:true});
}

function rbDrawDragCable(preview){
 const svg=$('#rbDragCable');
 if(!svg)return;
 if(!preview){svg.replaceChildren();return}
 const [x,y]=preview.from,[X,Y]=preview.to;
 svg.innerHTML=`<path d="M${x},${y} Q${(x+X)/2},${Math.min(y,Y)-42} ${X},${Y}" fill="none" stroke="${preview.color}" stroke-width="4" stroke-linecap="round"/><circle cx="${X}" cy="${Y}" r="${preview.snapped?12:6}" stroke="#d9fff4" fill="${preview.snapped?'#52ffcf88':'#ffffff44'}" stroke-width="2.5"/>`;
}

function rbSetMode(mode){
 const bench=robotBench;
 if(!bench||bench.busy)return;
 bench.mode=mode;
 bench.selectedWire=null;
 bench.selectedPin=null;
 if(bench.scene!=='circuit')rbSetScene('circuit');
 rbRefresh();
 rbSync3D();
}

function rbSetScene(scene){
 const bench=robotBench;
 if(!bench)return;
 bench.scene=scene;
 if(scene!=='circuit'){bench.selectedWire=null;bench.selectedPin=null;rbDrawDragCable(null)}
 bench.view?.mode(scene);
 rbRefresh();
 rbSync3D();
}

function rbSetView(preset){
 const bench=robotBench;
 if(!bench)return;
 bench.scene=preset==='world'?'world':preset==='board'?'board':'circuit';
 if(bench.scene!=='circuit'){bench.selectedWire=null;bench.selectedPin=null;rbDrawDragCable(null)}
 bench.view?.view(preset);
 document.querySelectorAll('[data-rbview]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.rbview===preset)));
 rbRefresh();
 rbSync3D();
}

function rbSync3D(){
 const bench=robotBench;
 if(!bench?.view)return;
 bench.view.setInteraction({
  mode:bench.mode,
  selectedWire:bench.selectedWire,
  selectedPin:bench.selectedPin,
  faultyIds:bench.faultyIds,
  hintPins:bench.hintPins
 });
}

function rbWireEdited(message){
 const bench=robotBench;
 rbStopPlayback();
 bench.solved=false;
 bench.activePlay=null;
 bench.faultyIds=[];
 bench.hintPins=[];
 bench.frames=[];
 bench.tone='';
 bench.status=message;
 bench.view?.wire(bench.draft.pins);
 saveRobotDraft();
 rbRefresh();
 rbSync3D();
}

function rbConnectWire(wireId,pinId){
 const bench=robotBench;
 if(!bench||bench.busy)return;
 const wire=bench.mission.wiring.find(w=>w.id===wireId);
 if(!wire||!roboticsData.pins.includes(pinId))return;
 // Free the target pin if another wire currently occupies it so students never get stuck on duplicates.
 for(const [otherId,assigned] of Object.entries(bench.draft.pins)){
  if(otherId!==wireId&&assigned===pinId)delete bench.draft.pins[otherId];
 }
 bench.draft.pins[wireId]=pinId;
 bench.selectedWire=null;
 bench.selectedPin=null;
 playCitySound();
 rbWireEdited(`${wire.terminal} → ${pinId} pinine bağlandı. Hazırsan Devreyi test et düğmesine bas.`);
}

function rbDisconnectWire(wireId){
 const bench=robotBench;
 if(!bench||bench.busy)return;
 const wire=bench.mission.wiring.find(w=>w.id===wireId);
 if(!wire||!bench.draft.pins[wireId])return;
 delete bench.draft.pins[wireId];
 bench.selectedWire=null;
 bench.selectedPin=null;
 rbWireEdited(`${wire.terminal} kablosu çıkarıldı.`);
}

function rbPickTerminal(wireId){
 const bench=robotBench;
 if(!bench||bench.busy)return;
 const wire=bench.mission.wiring.find(w=>w.id===wireId);
 if(!wire)return;
 if(bench.mode==='delete'){rbDisconnectWire(wireId);return}
 if(bench.selectedPin){rbConnectWire(wireId,bench.selectedPin);return}
 if(bench.selectedWire===wireId){
  bench.selectedWire=null;
  bench.status='Seçim kaldırıldı.';
 }else{
  bench.selectedWire=wireId;
  bench.status=`${wire.terminal} seçildi. Şimdi Arduino üzerindeki hedef pine dokun.`;
 }
 rbRefresh();
 rbSync3D();
}

function rbPickPin(pinId){
 const bench=robotBench;
 if(!bench||bench.busy)return;
 if(!roboticsData.pins.includes(pinId))return;
 if(bench.mode==='delete'){
  const entry=Object.entries(bench.draft.pins).find(([,p])=>p===pinId);
  if(entry)rbDisconnectWire(entry[0]);
  return;
 }
 if(bench.selectedWire){rbConnectWire(bench.selectedWire,pinId);return}
 if(bench.selectedPin===pinId){
  bench.selectedPin=null;
  bench.status='Pin seçimi kaldırıldı.';
 }else{
  bench.selectedPin=pinId;
  bench.status=`${pinId} pini seçildi. Şimdi bağlamak istediğin sensör veya çıkış ucuna dokun.`;
 }
 rbRefresh();
 rbSync3D();
}

function rbUpdateCaption(){
 const bench=robotBench,badge=$('#rbSceneCaption');
 if(!bench||!badge)return;
 const hover=bench.hoverInfo;
 if(bench.scene==='world'){
  badge.textContent=bench.frames.length?'CANLI 3B DÜZENEK · ÇALIŞIYOR':'3B DÜZENEK ÖNİZLEME';
  return;
 }
 if(hover?.kind==='pin'&&hover.info){
  const connected=bench.mission.wiring.find(w=>bench.draft.pins[w.id]===hover.pin);
  badge.textContent=`${hover.info.label} · ${hover.info.description}${connected?' (Bağlı: '+connected.terminal+')':''}`;
  return;
 }
 if(hover?.kind==='terminal'){
  const wire=bench.mission.wiring.find(w=>w.id===hover.wireId);
  const pin=bench.draft.pins[hover.wireId];
  badge.textContent=wire?`${wire.terminal} · ${pin?'Bağlı: '+pin:'Bağlı değil'}`:'3B ARDUINO ATÖLYESİ';
  return;
 }
 if(hover?.kind==='cable'){
  const wire=bench.mission.wiring.find(w=>w.id===hover.wireId);
  badge.textContent=wire?`${wire.terminal} kablosunu çıkarmak için tıkla`:'3B ARDUINO ATÖLYESİ';
  return;
 }
 badge.textContent=bench.scene==='board'?'UNO R3 · PİNE DOKUN VE İŞLEVİNİ GÖR':'WEBGL · 3B ARDUINO ATÖLYESİ';
}

function rbRenderCoach(){
 const coach=$('#rbCoach');
 if(!coach||!robotBench)return;
 const robot=cityData?.robot??{nickname:'Piko',paint:'#64efce',part:0};
 const mood=robotBench.solved?'joy':robotBench.tone==='bad'?'think':'ready';
 const appearance=JSON.stringify([robot,mood]);
 if(coach.dataset.appearance!==appearance){
  coach.dataset.appearance=appearance;
  coach.innerHTML=`<button id="rbAskBot" type="button" class="rl-btn rl-btn-sm" title="Robota sor" aria-label="Robota sor" aria-haspopup="dialog">
   <span class="rcoach-portrait">${buddy(robot,mood)}</span><span class="rcoach-text">Robota sor</span>
  </button>`;
  on('#rbAskBot',rbAskCoach);
 }
}

function rbAskCoach(){
 const bench=robotBench;
 if(!bench)return;
 const robot=cityData?.robot??{nickname:'Piko',paint:'#64efce',part:0};
 const {mission,draft}=bench;
 const missing=mission.wiring.filter(w=>!draft.pins[w.id]);
 const wrong=mission.wiring.filter(w=>draft.pins[w.id]&&draft.pins[w.id]!==w.pin);
 const summary=!missing.length&&!wrong.length
  ?'Bütün kablolar yerli yerinde görünüyor! Üstteki Devreyi test et düğmesine basıp düzeneği çalıştırabilirsin.'
  :[
    wrong.length?`Yanlış pinde duran kablo var (${wrong.map(w=>w.terminal).join(', ')}). Kablo çıkar aracıyla söküp doğru pine takabilirsin.`:'',
    missing.length?`Henüz bağlı olmayan uç var (${missing.map(w=>w.terminal).join(', ')}). Kablo bağla ile uçtan Arduino pinine dokun.`:''
   ].filter(Boolean).join(' ');
 const d=cityDialog(`<div class="cityRow">${buddy(robot,'think')}<div><p class="eyebrow">Atölye rehberi</p><h2>${esc(robot.nickname)} ile incele</h2></div></div>
  <p><b>${esc(mission.title)}</b></p>
  <p>${esc(summary)}</p>
  <div class="rb-callout"><b>İpucu</b><p>${esc(mission.hint)}</p></div>
  <p class="rsmall">İstersen Üst görünümüne geçip Arduino üzerindeki pin numaralarını daha rahat görebilirsin.</p>`,'Robot rehber');
 return d;
}

function rbRenderMissionsDialog(){
 const map=$('#rbLevels');
 if(!map||!robotBench)return;
 const {missions,stages,progress,available}=roboticsData;
 const completed=missions.filter(m=>progress[m.id]?.completed).length;
 const total=missions.length;
 const stars=completed*3;
 $('#rbDone').textContent=`${completed}/${total} görev tamamlandı`;
 $('#rbStarsTotal').textContent=`${stars}/${total*3} yıldız`;
 $('#rbXpTotal').textContent=`${completed*50} XP`;
 $('#rbProgress').max=total;
 $('#rbProgress').value=completed;
 const stateKey=JSON.stringify([robotBench.mission.id,available,completed]);
 if(map.dataset.state===stateKey)return;
 map.dataset.state=stateKey;
 map.innerHTML=stages.map(([stageName,stageDesc],stageIndex)=>{
  const list=missions.filter(m=>m.stage===stageIndex);
  const doneCount=list.filter(m=>progress[m.id]?.completed).length;
  const currentStage=robotBench.mission.stage===stageIndex;
  const locked=!list.some(m=>available.includes(m.id));
  return `<details class="runit${currentStage?' current-unit':''}" ${currentStage?'open':''}>
   <summary><span><small>Seviye ${stageIndex+1}${locked?' · Kilitli':''}</small><b>${esc(stageName)}</b></span>
    <span class="rl-badge rl-badge-sm rl-badge-soft rl-badge-info runit-count">${doneCount}/${list.length}</span>
   </summary>
   <div class="runit-lessons">${list.map(m=>{
    const pos=rbMissionIndex(m.id),isOpen=available.includes(m.id),done=progress[m.id]?.completed;
    return `<button type="button" class="rlevel ${m.id===robotBench.mission.id?'current':''}" data-rbmission="${m.id}" ${isOpen?'':'disabled'}>
     <span class="rnum" aria-hidden="true">${done?'✓':pos+1}</span>
     <span><small>Görev ${pos+1}${!isOpen?' · Kilitli':done?' · Tamamlandı':''}</small><b>${esc(m.title)}</b>${done?rbStarMarkup(3):`<small>${esc(stageDesc)}</small>`}</span>
    </button>`;
   }).join('')}</div>
  </details>`;
 }).join('');
 map.querySelectorAll('[data-rbmission]').forEach(button=>{
  button.onclick=run(async()=>{
   const targetId=button.dataset.rbmission;
   $('#rbMissions').close();
   await flushWrites();
   mountRobotBench(targetId);
  });
 });
}

function rbRenderConnectionsDialog(){
 const list=$('#rbWireList');
 if(!list||!robotBench)return;
 const {mission,draft,faultyIds}=robotBench;
 const faults=new Set(faultyIds);
 const connectedCount=mission.wiring.filter(w=>Boolean(draft.pins[w.id])).length;
 $('#rbWireCount').textContent=`${connectedCount}/${mission.wiring.length}`;
 $('#rbConnStatus').textContent=robotBench.status;
 list.innerHTML=mission.wiring.map(wire=>{
  const pin=draft.pins[wire.id]??'';
  return `<div class="rwire rb-wire-item${faults.has(wire.id)?' error':''}" style="--wire:${wire.color}">
   <span class="rb-wire-dot" aria-hidden="true"></span>
   <span class="rb-wire-name"><b>${esc(wire.terminal)}</b><small>${pin?`Bağlı: ${pin}`:'Bağlı değil'}</small></span>
   <select data-rbselect="${wire.id}" aria-label="${esc(wire.terminal)} Arduino pini">
    <option value="">Bağlı değil</option>
    ${roboticsData.pins.map(target=>`<option value="${target}" ${pin===target?'selected':''}>${target}</option>`).join('')}
   </select>
   ${pin?`<button type="button" class="rl-btn rl-btn-sm rl-btn-ghost" data-rbunwire="${wire.id}" aria-label="${esc(wire.terminal)} kablosunu çıkar" title="Kabloyu çıkar">×</button>`:''}
  </div>`;
 }).join('');
 list.querySelectorAll('[data-rbselect]').forEach(sel=>{
  sel.onchange=()=>{
   if(sel.value)rbConnectWire(sel.dataset.rbselect,sel.value);
   else rbDisconnectWire(sel.dataset.rbselect);
  };
 });
 list.querySelectorAll('[data-rbunwire]').forEach(btn=>{
  btn.onclick=()=>rbDisconnectWire(btn.dataset.rbunwire);
 });
}

function rbRefresh(){
 const bench=robotBench;
 if(!bench)return;
 const {mission,draft}=bench;
 const saved=roboticsData.progress[mission.id];
 const stars=saved?.completed?3:0;
 $('#rbGoalStars').innerHTML=rbStarMarkup(stars);
 const status=$('#rbStatus');
 status.dataset.tone=bench.tone;
 status.textContent=bench.status;
 const tries=$('#rbTries');
 if(tries)tries.textContent=`Test: ${saved?.attempts??0} · İpucu: ${saved?.hints??draft.hints??0}`;
 $('#rbModeConnect').classList.toggle('ractive',bench.mode==='connect');
 $('#rbModeConnect').setAttribute('aria-pressed',String(bench.mode==='connect'));
 $('#rbModeDelete').classList.toggle('ractive',bench.mode==='delete');
 $('#rbModeDelete').setAttribute('aria-pressed',String(bench.mode==='delete'));
 document.querySelectorAll('[data-rbscene]').forEach(button=>{
  const active=button.dataset.rbscene===bench.scene;
  button.classList.toggle('ractive',active);
  button.setAttribute('aria-pressed',String(active));
 });
 const modeHint=$('#rbModeHint');
 modeHint.textContent=bench.scene==='world'
  ?'Çalışan 3B düzeneği izliyorsun. Kabloları düzenlemek için 3B Devre görünümüne dön.'
  :bench.scene==='board'
  ?'Arduino Uno R3 üzerindeki pinlere dokunarak işlevini görebilirsin.'
  :bench.mode==='delete'
  ?'Çıkarmak istediğin kabloya veya uca dokun.'
  :bench.selectedWire
  ?'Şimdi Arduino kartındaki hedef pine dokun.'
  :'Bir kablo ucuna tıkla veya sürükleyip Arduino pinine bırak.';
 $('#rbSketch').hidden=!saved?.completed;
 const next=rbNextMission(mission.id);
 const allDone=roboticsData.missions.every(m=>roboticsData.progress[m.id]?.completed);
 const nextBtn=$('#rbNext');
 nextBtn.hidden=!saved?.completed;
 if(!nextBtn.hidden){
  nextBtn.querySelector('span').textContent=next?'Sonraki görev':allDone?'Şehre dön':'Sonraki görev';
 }
 rbRenderCoach();
 rbRenderMissionsDialog();
 rbRenderConnectionsDialog();
 rbRenderPlaybar();
 rbUpdateReadout();
 rbUpdateCaption();
 renderRobotConflict();
}

function rbRenderPlaybar(){
 const bench=robotBench,bar=$('#rbPlaybar'),box=$('#rbPlayButtons');
 if(!bench||!bar||!box)return;
 const controls=rbPlayControls[bench.mission.id]||[];
 const show=bench.solved&&bench.scene==='world'&&controls.length>0;
 bar.hidden=!show;
 if(!show)return;
 if(box.dataset.mission!==bench.mission.id){
  box.dataset.mission=bench.mission.id;
  box.innerHTML=controls.map((item,i)=>
   `<button type="button" class="rl-btn rl-btn-sm rl-btn-outline" data-rbplay="${i}">${esc(item.label)}</button>`
  ).join('');
  box.querySelectorAll('[data-rbplay]').forEach(button=>{
   button.onclick=run(()=>rbTriggerPlay(Number(button.dataset.rbplay)));
  });
 }
 box.querySelectorAll('[data-rbplay]').forEach(button=>{
  const active=Number(button.dataset.rbplay)===bench.activePlay;
  button.classList.toggle('ractive',active);
  button.setAttribute('aria-pressed',String(active));
 });
}

async function rbTriggerPlay(index){
 const bench=robotBench;
 if(!bench||bench.busy||!bench.solved)return;
 const control=(rbPlayControls[bench.mission.id]||[])[index];
 if(!control)return;
 rbStopPlayback();
 bench.activePlay=index;
 rbRenderPlaybar();
 try{
  const result=await api('robotics/run',{mission:bench.mission.id,draft:bench.draft,inputs:control.inputs});
  if(robotBench!==bench)return;
  if(result.wiring){
   bench.solved=false;
   bench.faultyIds=result.wiring.map(item=>item.id);
   bench.tone='bad';
   bench.status='🔧 '+result.message;
   rbSetScene('circuit');
   rbRefresh();
   rbSync3D();
   return;
  }
  const frames=result.frames||[];
  if(!frames.length)return;
  playCitySound([660]);
  if(frames.length>1){
   bench.frames=frames;
   const step=(i)=>{
    if(robotBench!==bench||!bench.frames[i])return;
    bench.frame=i;
    bench.view?.frame(bench.frames[i],i===0);
    rbUpdateReadout();
    if(i+1<bench.frames.length)bench.timer=setTimeout(()=>step(i+1),360);
   };
   step(0);
  }else{
   bench.frames=frames;
   bench.frame=0;
   bench.view?.frame(frames[0],false);
   rbUpdateReadout();
  }
 }catch(error){
  toast(error.message);
 }
}

function rbUpdateReadout(){
 const bench=robotBench,box=$('#rbReadout'),outputs=$('#rbOutputs'),replay=$('#rbReplay');
 if(!bench||!box)return;
 const frame=bench.frames[bench.frame];
 box.hidden=!frame;
 replay.hidden=!bench.frames.length;
 if(!frame)return;
 const items=[
  ...bench.mission.inputs.map(spec=>({name:spec.name,val:robotFieldValue(spec,frame.inputs[spec.id]),on:false})),
  ...bench.mission.outputs.map(spec=>({name:spec.name,val:robotFieldValue(spec,frame.outputs[spec.id]),on:frame.outputs[spec.id]!==spec.idle}))
 ];
 outputs.innerHTML=items.map(item=>
  `<span class="routput${item.on?' on':''}"><i aria-hidden="true"></i><span>${esc(item.name)}</span><strong>${esc(item.val)}</strong></span>`
 ).join('');
}

function rbStopPlayback(){
 if(!robotBench)return;
 clearTimeout(robotBench.timer);
 robotBench.timer=0;
}

function rbPlayFrames(frames){
 const bench=robotBench;
 if(!bench||!frames?.length)return;
 rbStopPlayback();
 bench.frames=frames;
 bench.frame=0;
 rbSetScene('world');
 const step=(index)=>{
  if(robotBench!==bench||!bench.frames[index])return;
  bench.frame=index;
  bench.view?.frame(bench.frames[index],index===0);
  rbUpdateReadout();
  if(index+1<bench.frames.length){
   bench.timer=setTimeout(()=>step(index+1),950);
  }
 };
 step(0);
}

async function rbRunAction(action){
 const bench=robotBench;
 if(!bench||bench.busy)return;
 const id=bench.mission.id;
 if(action==='reset'&&!confirm('Bu görevdeki kablo bağlantılarını başlangıca sıfırlamak istiyor musun?'))return;
 if(roboticsConflicts.has(id)){
  bench.status='Önce hangi taslakla devam edeceğini seç.';
  bench.tone='bad';
  rbRefresh();
  return;
 }
 const previousDone=Boolean(roboticsData.progress[id]?.completed);
 bench.busy=true;
 const workspace=app.querySelector('.rb-work');
 if(workspace)workspace.inert=true;
 const testBtn=$('#rbTest'),idleLabel=testBtn.textContent;
 if(action==='test'){testBtn.disabled=true;testBtn.textContent='Denetleniyor…'}
 rbStopPlayback();
 try{
  await flushWrites();
  if(robotBench!==bench||roboticsConflicts.has(id))return;
  const payload={mission:id,version:roboticsVersion(id)};
  if(action==='test')payload.draft=bench.draft;
  const result=await api('robotics/'+action,payload);
  if(robotBench!==bench)return;
  applyRoboticsResult(id,result);
  if(result.progress)roboticsDrafts.delete(id);

  if(action==='reset'){
   bench.draft=structuredClone(result.progress.draft);
   bench.faultyIds=[];
   bench.hintPins=[];
   bench.selectedWire=null;
   bench.selectedPin=null;
   bench.frames=[];
   bench.tone='';
   bench.status='Bağlantılar başlangıç durumuna döndürüldü. Eksik veya yanlış kabloyu düzeltip tekrar test et.';
   rbSetScene('circuit');
   bench.view?.wire(bench.draft.pins);
   rbRefresh();
   rbSync3D();
   return;
  }
  if(action==='hint'){
   bench.draft.hints=result.hints;
   bench.hintPins=(result.targetPins||[]).map(item=>item.pin);
   bench.faultyIds=(result.targetPins||[]).map(item=>item.id);
   bench.tone='';
   bench.status='💡 '+result.hint;
   if(bench.scene!=='circuit')rbSetScene('circuit');
   rbRefresh();
   rbSync3D();
   return;
  }
  // action === 'test'
  if(result.wiring){
   bench.faultyIds=result.wiring.map(item=>item.id);
   bench.hintPins=[];
   bench.tone='bad';
   bench.status='🔧 '+result.message;
   if(bench.scene!=='circuit')rbSetScene('circuit');
   rbRefresh();
   rbSync3D();
   return;
  }
  if(result.ok){
   bench.faultyIds=[];
   bench.hintPins=[];
   bench.solved=true;
   bench.tone='good';
   const reward=previousDone?'3/3 yıldızın korundu.':'3 yıldız ve +50 XP kazandın!';
   bench.status=`🎉 Görev tamamlandı! ${result.message} ${reward}`;
   playCitySound([523,659,784,1046]);
   if(!previousDone)toast(`+50 XP · ${bench.mission.title} tamamlandı!`);
   rbPlayFrames(result.frames);
   rbRefresh();
   rbSync3D();
  }else{
   bench.tone='bad';
   bench.status='🔧 '+result.message;
   rbRefresh();
  }
 }catch(error){
  if(robotBench!==bench)return;
  if(error.code==='robotics_conflict')showRoboticsConflict(id,error.version);
  toast(error.message);
 }finally{
  bench.busy=false;
  if(workspace)workspace.inert=false;
  if(testBtn.isConnected){testBtn.disabled=false;testBtn.textContent=idleLabel}
  renderRobotConflict();
 }
}

async function openArduinoSketch(){
 const bench=robotBench;
 if(!bench||bench.busy)return;
 const button=$('#rbSketch');
 if(button)button.disabled=true;
 bench.busy=true;
 try{
  await flushWrites();
  if(robotBench!==bench)return;
  const result=await api('robotics/sketch',{mission:bench.mission.id,draft:bench.draft});
  if(robotBench!==bench)return;
  const dialog=cityDialog(
   '<h2>Arduino Uno R3 kodu</h2><p>Bu görevde çalışan doğrulanmış Arduino kodu. Arduino IDE’de Uno kartını seçip gerçek devrende de deneyebilirsin.</p>'
   +'<pre class="rb-sketch">'+esc(result.sketch)+'</pre>'
   +'<button type="button" id="rbDownloadSketch" class="mint">Arduino dosyasını indir (.ino)</button>',
   'Arduino Uno R3 kodu');
  dialog.querySelector('#rbDownloadSketch').onclick=()=>{
   const blob=new Blob([result.sketch],{type:'text/plain;charset=utf-8'});
   const url=URL.createObjectURL(blob);
   const link=document.createElement('a');
   link.href=url;
   link.download=result.filename;
   link.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
 }catch(error){
  if(robotBench===bench)toast(error.message);
 }finally{
  bench.busy=false;
  if(button?.isConnected)button.disabled=false;
 }
}
