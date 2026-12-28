/* Integration layer: retain the supplied lesson and studio experience. */
let csrfToken = '', role = null, fullPlatform = false, repairBusy = false, lastActivity = Date.now();
let pendingWrites = new Map(), savingPromise = null, saveTimer = null, algWork = {};
const repairConflicts = new Map();
let syncMessage = 'Sunucuya bağlı';
let releaseAuthPreview = null;

api = async function(path, data) {
  let response;
  try {
    response = await fetch('/api/' + path, {
      credentials: 'same-origin', cache: 'no-store',
      ...(data === undefined ? {} : {method:'POST', headers:{'Content-Type':'application/json','X-RoboLab-Request':'1','X-CSRF-Token':csrfToken}, body:JSON.stringify(data)})
    });
  } catch (_) { setSync('Sunucuya ulaşılamıyor. Değişiklikler henüz kaydedilmedi.', true); throw Error('Sunucuya ulaşılamıyor. Bu sayfayı kapatma; bağlantıyı kontrol et.'); }
  let result;
  try { result = await response.json(); }
  catch (_) { throw Error('Sunucu geçersiz bir yanıt döndürdü. Biraz sonra tekrar dene.'); }
  if (!response.ok) {
    if (response.status === 401) expireSession();
    const error = new Error(result.error || 'İşlem tamamlanamadı.');
    error.pending = result.pending === true;
    error.code = result.code;
    error.version = result.version;
    throw error;
  }
  if (result.csrf) csrfToken = result.csrf;
  return result;
};

function setSync(message, failed=false) {
  syncMessage = message;
  const el = $('#syncstate');
  if (el) { el.textContent = message; el.classList.toggle('sync-error', failed); }
}
function queueWrite(key, path, data) {
  pendingWrites.set(key, {path, data:structuredClone(data)});
  setSync('Değişiklikler kaydediliyor…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(()=>flushWrites().catch(e=>toast(e.message)), 350);
}
async function flushWrites() {
  clearTimeout(saveTimer);
  if (savingPromise) { await savingPromise; if (pendingWrites.size) return flushWrites(); return; }
  savingPromise = (async()=>{
    const session = csrfToken;
    while (pendingWrites.size) {
      const [key, item] = pendingWrites.entries().next().value;
      if (item.path === 'repair/state') {
        const {level} = item.data;
        try {
          const result = await writeRepair(item.path, item.data);
          if (session !== csrfToken) return;
          rdata.levels[level].version = result.data.levels[level].version;
        } catch (error) {
          if (session !== csrfToken) return;
          if (error.code !== 'repair_conflict') throw error;
          // Keep the latest in-memory draft, including edits made while the request was in flight.
          pendingWrites.delete(key);
          continue;
        }
      } else if (item.path === 'robotics/state') {
        const id = item.data.mission;
        try {
          const result = await api(item.path, {...item.data, version:roboticsVersion(id)});
          if (session !== csrfToken) return;
          applyRoboticsResult(id,result);
          if(pendingWrites.get(key)===item)roboticsDrafts.delete(id);
        } catch (error) {
          if (session !== csrfToken) return;
          if (error.code !== 'robotics_conflict') throw error;
          showRoboticsConflict(id,error.version);
          pendingWrites.delete(key);
          continue;
        }
      } else {
        await api(item.path, item.data);
        if (session !== csrfToken) return;
      }
      if (pendingWrites.get(key) === item) pendingWrites.delete(key);
    }
    showRepairSync();
  })();
  try { await savingPromise; } finally { savingPromise = null; }
}
function clearWorkspace() {
  leaveCity(); leaveRobotBench(true); leaveQuiz(); cityData=null;
  pendingWrites.clear(); clearTimeout(saveTimer);
  repairConflicts.clear(); setSync('Sunucuya bağlı');
  project=null; selected=null; wireStart=null; dirty=false;
  undoStack=[]; redoStack=[]; commands=[]; algToken++; busy=false;
  rdata={done:{},levels:{}}; algWork={}; csrfToken=''; user=null; role=null; fullPlatform=false;
  if(window.Robo3D) window.Robo3D.dispose();
}
function expireSession() {
  clearWorkspace(); $('#nav').hidden=true; $('#account').textContent='';
  page='login'; login(); toast('Oturum kapandı. Kendi bilgilerinle yeniden giriş yap.');
}
async function logout() {
  if(repairBusy||robotBench?.busy) return;
  await flushWrites();
  if((dirty || repairConflicts.size || roboticsConflicts.size) &&
     !confirm('Kaydedilmemiş değişikliklerin var. Bu sekmedeki taslaklar kaybolacak. Çıkılsın mı?')) return;
  await api('logout',{}); clearWorkspace(); await boot();
}
boot = async function() {
  const me=await api('me'); user=me.student; role=me.role; csrfToken=me.csrf||'';
  fullPlatform=me.fullPlatform===true;
  $('#nav').hidden=role!=='student';
  document.querySelectorAll('#nav [data-extra]').forEach(button=>button.hidden=!fullPlatform);
  $('#account').innerHTML=role?`<span>${role==='teacher'?'Öğretmen':esc(user.name)+' · '+esc(user.classroom)}</span> <button id="logout" aria-label="Güvenli çıkış">Güvenli çıkış</button>`:'';
  if(role) on('#logout',logout);
  if(role==='student') {
    const algorithms=fullPlatform?await api('algorithm'):{};
    algWork=algorithms;
    const section=new URLSearchParams(location.search).get('bolum');
    await go(section==='robotik'?'robotics':'city');
  } else await go(role==='teacher'?'admin':'login');
};
go = async function(p,level) {
  if(repairBusy||robotBench?.busy) return;
  if(role!=='student' && !['login','admin'].includes(p)) return;
  if(!fullPlatform && !['login','admin','repair','city','classroom','robotics','quiz'].includes(p)) return;
  if(page==='studio' && p!=='studio' && dirty && !confirm('Kaydedilmemiş değişiklikler var. Ayrılmak istiyor musun?')) return;
  await flushWrites();
  algToken++; busy=false;
  if(window.Robo3D) window.Robo3D.dispose();
  if(role || !['login','admin'].includes(p)) {
    releaseAuthPreview?.();
    releaseAuthPreview=null;
  }
  leaveCity();
  leaveRobotBench();
  leaveQuiz();
  page=p;
  window.scrollTo({top:0,behavior:'instant'});
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p));
  if(p==='login') login();
  if(p==='home') await home();
  if(p==='algorithm') { commands=algWork[mi]?.commands?.slice()||[]; algorithm(); }
  if(['city','classroom','repair'].includes(p)){
    const [data,progress]=await Promise.all([api('city'),api('repair')]);
    if(page!==p||!user)return;
    cityData=data;
    setRepairCurriculum(progress.units);
    applyRepairProgress(progress);
    if(p==='city')showCity();
    if(p==='classroom')showClassroom();
    if(p==='repair')level!==undefined&&rdata.available.includes(level)?rstart(level):ropen();
  }
  if(p==='studio') { if(!project) project=empty(); studio(); }
  if(p==='projects') await projects();
  if(p==='robotics') await showRobotics(level);
  if(p==='quiz') await showQuiz();
  if(p==='admin') await admin();
};
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=run(()=>go(b.dataset.page)));

function renderAuthForm(content) {
  if(!$('#authForm')) {
    app.innerHTML=`<div class="auth-layout">
      <section class="auth-intro" aria-labelledby="authTitle">
        <p class="auth-kicker">RoboLab · Mucitler Şehri</p>
        <h1 id="authTitle">Bir ışık yak.<br> <span>Şehri uyandır.</span></h1>
        <p>Piko ile 6 bölgeyi keşfet. 36 görevle şehre hayat ver.</p>
      </section>
      <section class="auth-card" id="authForm" aria-labelledby="authFormTitle"></section>
      <figure class="auth-scene" id="authScene" aria-labelledby="authSceneTitle">
        <figcaption class="auth-scene-caption" id="authSceneTitle">Piko · Keşif robotun</figcaption>
        <div class="auth-scene-surface"><canvas width="1000" height="500" aria-hidden="true"></canvas></div>
        <div class="auth-scene-bar">
          <span class="auth-scene-hint">Döndürmek için sürükle</span><span class="auth-scene-fallback">Robot çizimi</span>
          <div class="auth-views" role="group" aria-label="Robot kontrolleri">
            <button type="button" data-auth-motion aria-pressed="true">Animasyon</button>
            <button type="button" data-auth-view="iso" aria-pressed="true">3B</button>
            <button type="button" data-auth-view="front" aria-pressed="false">Ön</button>
            <button type="button" data-auth-view="top" aria-pressed="false">Üst</button>
          </div>
        </div>
      </figure>
    </div>`;
    releaseAuthPreview=mountAuthPreview($('#authScene'));
  }
  $('#authForm').innerHTML=content;
}

login = function(register=false, notice='') {
  page='login';
  const reset=register==='reset';
  const enrolling=register===true;
  renderAuthForm(`<div class="auth-tabs" role="group" aria-label="Öğrenci erişimi">
      <button type="button" id="studentLogin" aria-pressed="${!register}">Öğrenci girişi</button>
      <button type="button" id="studentRegister" aria-pressed="${enrolling}">İlk kayıt</button>
    </div>
    <form id="login">
      <h2 id="authFormTitle" tabindex="-1">${reset?'Şifremi unuttum':enrolling?'Mucitler Şehri’ne katıl':'Atölyene dön'}</h2>
      <p>${reset?'Kayıttaki ad, soyad ve sınıfını yaz. Yeni PIN’in öğretmenin onayından sonra geçerli olur.':enrolling?'Bilgilerini gir ve kendine bir PIN belirle. Öğretmenin kaydını onayladığında bu PIN’le giriş yap.':'Ad, soyad, sınıf ve PIN ile giriş yap.'}</p>
      <p id="loginNotice" class="auth-notice" role="status" tabindex="-1" ${notice?'':'hidden'}>${esc(notice)}</p>
      <div class="auth-fields">
        <label>Ad<input name="name" required maxlength="60" autocomplete="off"></label>
        <label>Soyad<input name="surname" required maxlength="60" autocomplete="off"></label>
        <label>Sınıf / şube<input name="classroom" placeholder="6-A" required maxlength="60" autocomplete="off"></label>
        <label>${reset?'Yeni PIN':'PIN'} (4–8 rakam)<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required autocomplete="${register?'new-password':'current-password'}"></label>
        ${reset?'<label>Yeni PIN’i tekrar yaz<input name="pinConfirmation" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required autocomplete="new-password"></label>':''}
      </div>
      <p id="loginError" role="alert" class="auth-error"></p>
      <button class="auth-submit" type="submit">${register?'Onaya gönder':'Atölyeye gir'}</button>
    </form>
    <div class="auth-other">${!register?'<button type="button" id="forgotPassword">Şifremi unuttum</button>':''}<button type="button" id="admin">Öğretmen paneli</button></div>`);
  on('#studentLogin',()=>{if(register){login(false);$('#studentLogin').focus();}});
  on('#studentRegister',()=>{if(!enrolling){login(true);$('#studentRegister').focus();}});
  if(!register) on('#forgotPassword',()=>{
    const values=new FormData($('#login'));
    login('reset');
    const form=$('#login');
    for(const field of ['name','surname','classroom']) form.elements[field].value=values.get(field);
    $('#authFormTitle').focus();
  });
  on('#admin',()=>go('admin'));
  $('#login').onsubmit=async e=>{
    e.preventDefault();
    const form=e.target, button=form.querySelector('[type=submit]');
    const message=form.querySelector('#loginNotice'), problem=form.querySelector('#loginError');
    button.disabled=true; message.hidden=true; problem.textContent='';
    try {
      await api(reset?'reset-password':enrolling?'register':'login',Object.fromEntries(new FormData(form)));
      form.reset();
      if(register) {
        if(form.isConnected) {
          login(false,reset?'Bilgilerin kayıtlı bir hesapla eşleşiyorsa talebin öğretmen onayına gönderildi.':'Kaydın alındı. Öğretmenin onayladığında giriş yapabilirsin.');
          $('#loginNotice').focus();
        }
      } else await boot();
    } catch(error) {
      if(error.pending) { message.textContent=error.message; message.hidden=false; }
      else problem.textContent=error.message;
    }
    finally { button.disabled=false; }
  };
};

const originalHome=home;
home=async function(){
  await originalHome();
  const repairDone=Object.keys(rdata.done).length, stars=Object.values(rdata.done).reduce((a,b)=>a+b,0);
  const row=document.createElement('div'); row.className='panel row between dashboard-progress';
  row.innerHTML=`<b>⚡ Devre dedektifi: ${repairDone}/${repairOrder.length} bölüm</b><span>⭐ ${stars}/${repairOrder.length*3} yıldız · ${repairDone*50} XP</span><button id="freeStudio">Serbest 3B tasarım</button>`;
  app.querySelector('.hero').after(row); on('#freeStudio',()=>go('studio'));
};

const originalStudio=studio, originalAdd=add, originalDuplicate=duplicate;
add=function(type,location){if(project.content.objects.length>=150){toast('Bir projede en fazla 150 parça kullanabilirsin.');return;}originalAdd(type,location);};
duplicate=function(){if(project.content.objects.length>=150){toast('Parça sınırına ulaştın.');return;}originalDuplicate();};
studio=function(){originalStudio();refreshStudioWiring();};
function refreshStudioWiring(){
  const inspector=app.querySelector('.inspector');if(!inspector||page!=='studio')return;
  let box=$('#studioWiring');if(!box){box=document.createElement('div');box.id='studioWiring';inspector.append(box);}
  const terminals=[];
  for(const [i,o] of project.content.objects.entries())if(electronic(o.type))for(const p of (['battery','led'].includes(o.type)?['+','-']:['a','b']))terminals.push({id:o.id+':'+p,label:TYPES[o.type][0]+' '+(i+1)+' '+p});
  const label=id=>terminals.find(t=>t.id===id)?.label||id;
  box.innerHTML=`<div class="panelheading examples">Bağlantı uçları</div><p class="tiny">İki ucu seçerek kablo bağla. Kabloyu tek tek çıkarabilirsin.</p><div class="row">${terminals.map(t=>`<button class="${wireStart===t.id?'active':''}" data-terminal="${t.id}">${esc(t.label)}</button>`).join('')||'<p class="tiny">Önce elektronik parça ekle.</p>'}</div><div class="panelheading examples">Kablolar (${project.content.wires.length})</div>${project.content.wires.map(([a,b],i)=>`<div class="project wire-row"><small>${esc(label(a))} · ${esc(label(b))}</small><button data-unwire="${i}" aria-label="${esc(label(a))} ile ${esc(label(b))} kablosunu çıkar">×</button></div>`).join('')}`;
  box.querySelectorAll('[data-terminal]').forEach(button=>button.onclick=()=>{
    const id=button.dataset.terminal;
    if(wireStart&&wireStart!==id){
      if(project.content.wires.length>=200){toast('En fazla 200 kablo kullanılabilir.');return;}
      if(!project.content.wires.some(w=>w.includes(wireStart)&&w.includes(id))){checkpoint();project.content.wires.push([wireStart,id]);}
      wireStart=null;$('#circuitstatus').textContent='Kablo bağlandı. Devreyi test edebilirsin.';
    }else wireStart=wireStart===id?null:id;
    drawScene();refreshStudioWiring();
  });
  box.querySelectorAll('[data-unwire]').forEach(button=>button.onclick=()=>{checkpoint();project.content.wires.splice(+button.dataset.unwire,1);wireStart=null;drawScene();refreshStudioWiring();});
}
document.addEventListener('click',()=>{if(page==='studio')refreshStudioWiring();});

function repairVersion(level) {
  return rdata.levels[level]?.version ?? 0;
}

function showRepairSync() {
  if (repairConflicts.size||roboticsConflicts.size) setSync('Kaydedilmemiş çalışma var. Taslak seçimi bekleniyor.', true);
  else setSync('Tüm değişiklikler sunucuda');
}

async function writeRepair(path, data, version=repairVersion(data.level)) {
  const session = csrfToken;
  try {
    return await api(path, {...data, version});
  } catch (error) {
    if (session === csrfToken && error.code === 'repair_conflict') {
      repairConflicts.set(data.level, error.version);
      showRepairSync();
      renderRepairConflict();
    }
    throw error;
  }
}

function applyRepairProgress(data) {
  for (const level of repairConflicts.keys()) {
    data.levels[level] = rdata.levels[level];
  }
  rdata = data;
}

function renderRepairConflict() {
  const notice = $('#rconflict');
  if (!notice) return;
  const conflict = repairConflicts.has(rr.i);
  notice.hidden = !conflict;
  for (const id of ['#rtest', '#rhint', '#rreset', '#rmachineStep', '#rmachineRestart', '#rLoadServerDraft', '#rKeepLocalDraft']) {
    const button = $(id);
    if (button) button.disabled = repairBusy || (conflict && !notice.contains(button));
  }
  $('#rLoadServerDraft').onclick = run(() => resolveRepairConflict(false));
  $('#rKeepLocalDraft').onclick = run(() => resolveRepairConflict(true));
}

async function resolveRepairConflict(keepLocal) {
  const level = rr.i;
  if (repairBusy || !repairConflicts.has(level)) return;
  if (keepLocal && !confirm('Sunucudaki taslak bu sekmedeki devreyle değiştirilecek. Kaydetmek istiyor musun?')) return;
  if (!keepLocal && !confirm('Bu sekmedeki kaydedilmemiş taslak bırakılacak. Güncel taslağı açmak istiyor musun?')) return;

  repairBusy = true;
  renderRepairConflict();
  const workspace = app.querySelector('.repair');
  workspace.inert = true;
  const session = csrfToken;
  try {
    await flushWrites();
    if (session !== csrfToken) return;
    const data = keepLocal
      ? (await writeRepair('repair/state', {level, state: rstate()}, repairConflicts.get(level))).data
      : await api('repair');
    if (session !== csrfToken) return;
    repairConflicts.delete(level);
    applyRepairProgress(data);
    originalStart(level, false, false);
    $('#rgoalTitle')?.focus();
    showRepairSync();
    toast(keepLocal ? 'Bu sekmedeki taslak kaydedildi.' : 'Güncel taslak açıldı.');
  } finally {
    workspace.inert = false;
    repairBusy = false;
    renderRepairConflict();
  }
}

// Keep unacknowledged drafts in the current session on shared classroom computers.
rload=()=>({done:{},levels:{}}); rstore=()=>{};
rsaveLevel=function(){
  const level = rr.i, state = rstate(), version = repairVersion(level);
  rdata.levels[level]={...state,activity:rr.activity,attempts:rr.attempts,hints:rr.hints,lastTest:rr.lastTest,experiment:rr.experiment,version};
  rdata.last=level;
  if (!repairConflicts.has(level)) queueWrite('repair-'+level,'repair/state',{level,state});
};

const originalStart=rstart;
rstart=function(i,reset=false){
  if(repairBusy)return;
  if(reset) {
    run(() => changeRepairProgress(i, 'reset'))();
    return;
  }
  originalStart(i,false);
};

async function changeRepairProgress(level, action) {
  if (repairBusy || repairConflicts.has(level)) return;
  repairBusy = true;
  const workspace = app.querySelector('.repair');
  workspace.inert = true;
  const session = csrfToken;
  try {
    await flushWrites();
    if (session !== csrfToken || repairConflicts.has(level)) return;
    const result = await writeRepair('repair/'+action, {level});
    if (session !== csrfToken) return;
    applyRepairProgress(result.data);
    if (action === 'reset') {
      originalStart(level, false, false);
      $('#rreset')?.focus({preventScroll:true});
    } else {
      rr.hints = result.hints;
      rr.status = '💡 '+RL[level].hint;
      rr.tone = '';
      rrefresh();
    }
  } finally {
    workspace.inert = false;
    repairBusy = false;
    renderRepairConflict();
  }
}
rtest=async function(action){
  if(repairBusy||repairConflicts.has(rr.i))return;
  const session = csrfToken;
  repairBusy=true; const level=rr.i, previousStars=rdata.done[level]||0;
  const workspace=app.querySelector('.repair'); if(workspace)workspace.inert=true;
  const event=typeof action==='string'?action:undefined;
  const testButton=$(event==='restart'?'#rmachineRestart':event?'#rmachineStep':'#rtest'), idleLabel=testButton.textContent;
  const keyboardFocus = document.activeElement === testButton;
  testButton.disabled=true; testButton.textContent='Denetleniyor…';
  try {
    await flushWrites();
    if (session !== csrfToken || repairConflicts.has(level)) return;
    const result=await writeRepair('repair/test',{level,state:rstate(),event});
    if (session !== csrfToken) return;
    applyRepairProgress(result.data); rr.attempts=result.attempts; rr.hints=result.hints;
    const previousExperiment=rr.experiment;
    rr.experiment=rdata.levels[level].experiment??null;
    rr.activity=rdata.levels[level].activity??rr.activity;
    const practice=result.needsOpen||result.pendingActivity;
    rsetTest(rdata.levels[level].lastTest);
    rr.tone=result.ok?'good':practice?'':'bad';
    if(result.ok){
      const score=result.stars>previousStars ? `${result.stars} yıldız kazandın.` : `${result.stars}/3 yıldızın korundu.`;
      rr.status=`🎉 Görev tamamlandı! ${result.msg} ${score}`;
    }
    else rr.status=practice?result.msg:'🔧 '+result.msg;
    if(rconf.automation)await rplayMachine(previousExperiment,rr.experiment);
    rrefresh(); rdraw();
    if(result.ok){
      window.Robo3D?.triggerRepairFx('celebrate','center');
      celebrateCity(!previousStars);
    }else if(result.fault){
      const fxKind=['short_circuit','crossed_power'].includes(result.fault.code)?'explosion':result.fault.code==='no_resistor'?'burn':'spark';
      window.Robo3D?.triggerRepairFx(fxKind,result.fault.target);
      if(typeof playFaultSound==='function')playFaultSound(fxKind);
    }
  } catch(error){toast(error.message);}
  finally {
    repairBusy=false;
    if(workspace)workspace.inert=false;
    testButton.textContent=idleLabel;
    if(rconf.automation&&testButton.isConnected)rrefreshMachine();
    renderRepairConflict();
    if(testButton.isConnected&&testButton.hidden){
      (['#rmachineStep','#rmachineRestart'].map($).find(button=>button&&!button.hidden&&!button.disabled))?.focus({preventScroll:true});
    } else if(keyboardFocus && testButton.isConnected && !testButton.disabled) {
      testButton.focus({preventScroll:true});
    }
  }
};
const originalRefresh=rrefresh;
rrefresh=function(){
  originalRefresh();
  if($('#cityCoach'))renderCityCoach();
  if (!$('#rhint')) return;
  $('#rhint').onclick=run(() => changeRepairProgress(rr.i, 'hint'));
  renderRepairConflict();
};
const originalSelect=rselect, originalDelete=rdelete, originalChange=rchange;
rselect=id=>{if(!repairBusy)originalSelect(id);};
rdelete=i=>{if(!repairBusy)originalDelete(i);};
rchange=(keepTraceLight)=>{if(!repairBusy)originalChange(keepTraceLight);};

const originalCommands=drawCommands;
drawCommands=function(){originalCommands(); algWork[mi]={...(algWork[mi]||{}),commands:commands.slice()}; queueWrite('algorithm-'+mi,'algorithm/state',{mission:mi,commands});};
const originalAlgorithm=algorithm;
algorithm=function(){
  originalAlgorithm();
  $('#mission').onchange=run(async e=>{await flushWrites(); mi=+e.target.value; commands=algWork[mi]?.commands?.slice()||[]; algorithm();});
};
execute=async function(){
  if(busy||!commands.length)return;
  busy=true; const token=++algToken, mission=mi;
  $('#play').disabled=true;
  try {
    await flushWrites(); const result=await api('algorithm/test',{mission,commands:commands.slice()});
    if(page!=='algorithm'||token!==algToken)return;
    robot=missions[mission].start.slice(); drawBoard(); $('#algstatus').textContent='Program çalışıyor…';
    for(const step of result.steps){
      await new Promise(resolve=>setTimeout(resolve,280));
      if(page!=='algorithm'||token!==algToken)return;
      robot=step.robot; drawBoard();
      document.querySelectorAll('.cmd').forEach((el,i)=>el.classList.toggle('executing',i===step.block));
    }
    $('#algstatus').textContent=(result.ok?'🏆 ':'🔧 ')+result.msg;
    document.querySelectorAll('.cmd').forEach(el=>el.classList.remove('executing'));
  } catch(error){toast(error.message);}
  finally {if(token===algToken){busy=false;if($('#play'))$('#play').disabled=false;}}
};

save=async function(){
  if(!project||!dirty&&project.id)return;
  const button=$('#save'); if(button)button.disabled=true;
  const snapshot=structuredClone(project);
  try {
    const result=await api('projects',snapshot); project.id=result.id; project.version=result.version;
    dirty=JSON.stringify(project.content)!==JSON.stringify(snapshot.content)||project.title!==snapshot.title;
    toast('💾 Projen ortak veritabanına kaydedildi.');
  } catch(error){
    toast(error.message);
    if(error.message.includes('başka bir bilgisayarda')&&confirm('Değişikliklerini yeni bir proje olarak kaydetmek ister misin?')) {project.id=null; delete project.version; await save();}
  } finally {if(button)button.disabled=false;}
};

const teacherDate = new Intl.DateTimeFormat('tr-TR',{dateStyle:'short',timeStyle:'short'});

function formatTeacherDate(value) {
  if(!value) return '—';
  const date=new Date(typeof value==='number' ? value*1000 : value.replace(' ','T')+'Z');
  return Number.isFinite(date.getTime()) ? teacherDate.format(date) : '—';
}

async function openStudentProgress(button) {
  const dialog=$('#studentProgress');
  button.disabled=true;
  try {
    const {student,units,lastLevel,robotics}=await api(`admin/students/${button.dataset.progress}/progress`);
    if(!dialog.isConnected || dialog.open) return;
    const lessons=units.flatMap(unit=>unit.lessons);
    const done=lessons.filter(lesson=>lesson.stars>0).length;
    const stars=lessons.reduce((total,lesson)=>total+lesson.stars,0);
    dialog.querySelector('#progressTitle').textContent=student.name+' '+student.surname;
    dialog.querySelector('#progressSummary').textContent=`${student.classroom} · ${done}/${lessons.length} görev · ${stars}/${lessons.length*3} yıldız`;
    dialog.querySelector('#progressUnits').innerHTML=units.map((unit,i)=>{
      const finished=unit.lessons.filter(lesson=>lesson.stars>0).length;
      const expanded=lastLevel===null ? i===0 : unit.lessons.some(lesson=>lesson.id===lastLevel);
      return `<details ${expanded?'open':''}>
        <summary><b>${i+1}. Ünite · ${esc(unit.name)}</b> <span>${finished}/${unit.lessons.length} tamamlandı</span></summary>
        <div class="table-scroll"><table aria-label="${esc(unit.name)} görevleri">
          <thead><tr><th>Görev</th><th>Durum</th><th>Yıldız</th><th>Test</th><th>İpucu</th><th>Son etkinlik</th></tr></thead>
          <tbody>${unit.lessons.map(lesson=>`<tr>
            <th scope="row">${esc(lesson.name)}</th>
            <td class="progress-state ${lesson.stars?'completed':''}">${lesson.stars?'Tamamlandı':lesson.started?'Devam ediyor':'Başlanmadı'}</td>
            <td>${lesson.stars}/3</td><td>${lesson.attempts}</td><td>${lesson.hints}</td><td>${formatTeacherDate(lesson.updated)}</td>
          </tr>`).join('')}</tbody>
        </table></div>
      </details>`;
    }).join('');
    dialog.querySelector('#progressUnits').insertAdjacentHTML('beforeend',`
      <details><summary><b>Robotik Projeler</b> <span>${robotics.filter(project=>project.completed).length}/${robotics.length} tamamlandı</span></summary>
      <div class="table-scroll"><table aria-label="Robotik Projeler ilerlemesi">
      <thead><tr><th>Proje</th><th>Durum</th><th>Test</th><th>Son etkinlik</th></tr></thead>
      <tbody>${robotics.map(project=>`<tr>
       <th scope="row">${esc(project.name)}</th>
       <td>${project.completed?'Tamamlandı':project.updated?'Taslak var':'Başlanmadı'}</td>
       <td>${project.attempts}</td><td>${formatTeacherDate(project.updated)}</td></tr>`).join('')}</tbody>
      </table></div></details>`);
    button.disabled=false;
    dialog.showModal();
  } finally { button.disabled=false; }
}

admin=async function(classFilter='',status=''){
  if(role!=='teacher') {
    renderAuthForm(`<form id="teacherLogin">
      <h2 id="authFormTitle" tabindex="-1">Öğretmen paneli</h2>
      <div class="auth-fields">
        <label class="auth-wide">Kullanıcı adı<input name="username" required autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="60"></label>
        <label class="auth-wide">Şifre<input name="password" type="password" required autocomplete="current-password" maxlength="200"></label>
      </div>
      <p id="teacherError" role="alert" class="auth-error"></p>
      <button type="submit" class="auth-submit">Panele gir</button>
    </form><div class="auth-other"><button type="button" id="back">Öğrenci girişi</button></div>`);
    $('#authFormTitle').focus();
    on('#back',async()=>{await go('login');$('#studentLogin')?.focus();});
    $('#teacherLogin').onsubmit=async e=>{
      e.preventDefault();
      const form=e.target, button=form.querySelector('[type=submit]');
      const problem=form.querySelector('#teacherError');
      button.disabled=true; problem.textContent='';
      try {
        await api('admin/login',Object.fromEntries(new FormData(form)));
        clearWorkspace();
        await boot();
      } catch(error) { problem.textContent=error.message; }
      finally { button.disabled=false; }
    };
    return;
  }
  const report=await api('admin/report');
  if(role!=='teacher' || page!=='admin') return;
  const extraHeaders=fullPlatform?'<th>Algoritma</th><th>Proje</th>':'';
  const columnCount=fullPlatform?10:8;
  app.innerHTML=`<div class="hero"><span>SINIF KONTROL MERKEZİ</span><h1>Öğretmen paneli</h1>
    <div class="row"><b>${report.students.length} onaylı öğrenci · ${report.pending.length} bekleyen kayıt · ${report.passwordResets.length} PIN talebi</b>
    <button id="teacherQuiz" class="primary">🏆 Bilgi Yarışması (Kahoot)</button><button id="cityTeacher">Mucitler Şehri · Sınıf atölyesi</button><button id="refreshReport">Yenile</button><button id="backup">Veritabanını yedekle</button></div></div>
    <div class="teacher-panel">
      <label class="teacher-filter">Sınıf filtresi<input id="classFilter" placeholder="Örneğin 6-A"></label>
      <p id="adminStatus" class="teacher-status" role="status" tabindex="-1"></p>
      <section class="panel" aria-labelledby="pendingTitle">
        <h2 id="pendingTitle">Onay bekleyen kayıtlar</h2>
        <div class="table-scroll pending-table"><table><thead><tr><th>Öğrenci</th><th>Sınıf</th><th>Başvuru zamanı</th><th>İşlem</th></tr></thead><tbody id="pendingStudents"></tbody></table></div>
      </section>
      <section class="panel" aria-labelledby="resetTitle">
        <h2 id="resetTitle">Onay bekleyen PIN sıfırlamaları</h2>
        <p>Onaylamadan önce talebi öğrenciyle doğrulayın.</p>
        <div class="table-scroll pending-table"><table><thead><tr><th>Öğrenci</th><th>Sınıf</th><th>Başvuru zamanı</th><th>İşlem</th></tr></thead><tbody id="pendingResets"></tbody></table></div>
      </section>
      <section class="panel" aria-labelledby="studentsTitle">
        <h2 id="studentsTitle">Öğrenci ilerlemesi</h2>
        <div class="table-scroll"><table><thead><tr><th>Öğrenci</th><th>Sınıf</th><th>Görev</th><th>Yıldız</th><th>Robotik</th>${extraHeaders}<th>Devre testi</th><th>Son etkinlik</th><th>İşlemler</th></tr></thead><tbody id="students"></tbody></table></div>
      </section>
    </div>
    <dialog id="studentProgress" class="panel teacher-progress" aria-labelledby="progressTitle">
      <div class="row between"><h2 id="progressTitle"></h2><form method="dialog"><button type="submit" autofocus>Kapat</button></form></div>
      <p id="progressSummary"></p><div id="progressUnits"></div>
    </dialog>`;
  on('#teacherQuiz',()=>openTeacherQuiz('live'));
  on('#cityTeacher',()=>cityTeacher());
  const filterInput=$('#classFilter');
  const statusMessage=$('#adminStatus');
  filterInput.value=classFilter;
  statusMessage.textContent=status;
  function rows(){
    const filter=filterInput.value.trim().toLocaleLowerCase('tr');
    const matchesClass=s=>s.classroom.toLocaleLowerCase('tr').includes(filter);
    $('#pendingStudents').innerHTML=report.pending.filter(matchesClass).map(s=>`<tr>
      <td>${esc(s.name)} ${esc(s.surname)}</td><td>${esc(s.classroom)}</td><td>${formatTeacherDate(s.requested_at)}</td>
      <td><button class="primary" data-approve="${s.id}" aria-label="${esc(s.name)} ${esc(s.surname)} kaydını onayla">Onayla</button></td>
    </tr>`).join('')||'<tr><td colspan="4">Onay bekleyen kayıt yok.</td></tr>';
    $('#pendingResets').innerHTML=report.passwordResets.filter(matchesClass).map(s=>`<tr>
      <td>${esc(s.name)} ${esc(s.surname)}</td><td>${esc(s.classroom)}</td><td>${formatTeacherDate(s.requested_at)}</td>
      <td><div class="row teacher-actions"><button class="primary" data-reset-approve="${s.request_id}">Onayla</button>
        <button data-reset-reject="${s.request_id}">Reddet</button></div></td>
    </tr>`).join('')||'<tr><td colspan="4">Bekleyen PIN sıfırlama talebi yok.</td></tr>';
    const students=report.students.filter(matchesClass);
    $('#students').innerHTML=students.map(s=>{
      const extra=fullPlatform?`<td>${s.missions}/${report.algorithmCount}</td><td>${s.projects}</td>`:'';
      return `<tr><td>${esc(s.name)} ${esc(s.surname)}</td><td>${esc(s.classroom)}</td><td>${s.repairs}/${report.repairCount}</td><td>⭐ ${s.stars}/${report.repairCount*3}</td><td>${s.robotics}/${report.roboticsCount}</td>${extra}<td>${s.attempts}</td><td>${formatTeacherDate(s.last_activity)}</td>
        <td><div class="row teacher-actions"><button data-progress="${s.id}">İlerlemeyi gör</button><button class="danger" data-delete="${s.id}">Verilerini sil</button></div></td></tr>`;
    }).join('')||`<tr><td colspan="${columnCount}">Bu sınıfta henüz onaylı öğrenci yok.</td></tr>`;
    document.querySelectorAll('[data-approve]').forEach(b=>b.onclick=run(async()=>{
      const s=report.pending.find(s=>s.id===+b.dataset.approve);
      b.disabled=true;
      try {
        await api('admin/approve-student',{id:s.id});
        await admin(filterInput.value,`${s.name} ${s.surname} adlı öğrencinin kaydı onaylandı.`);
      } finally { b.disabled=false; }
    }));
    document.querySelectorAll('[data-reset-approve],[data-reset-reject]').forEach(b=>b.onclick=run(async()=>{
      const approve=Boolean(b.dataset.resetApprove);
      const requestId=b.dataset.resetApprove || b.dataset.resetReject;
      const student=report.passwordResets.find(s=>s.request_id===requestId);
      const name=`${student.name} ${student.surname}`;
      if(approve && !confirm(`${name} için PIN sıfırlamasını onaylıyor musunuz?`)) return;
      if(b.disabled) return;
      b.disabled=true;
      try {
        await api(`admin/${approve?'approve':'reject'}-password-reset`,{id:student.id,requestId});
        await admin(filterInput.value,`${name} için PIN sıfırlama talebi ${approve?'onaylandı':'reddedildi'}.`);
      } finally { b.disabled=false; }
    }));
    document.querySelectorAll('[data-progress]').forEach(b=>b.onclick=run(()=>openStudentProgress(b)));
    document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=run(async()=>{
      const s=report.students.find(s=>s.id===+b.dataset.delete);
      const name=prompt('Bu öğrencinin hesap, proje ve ilerleme verileri silinecek. Önce otomatik yedek alınır. Onaylamak için ad soyadını yaz: '+s.name+' '+s.surname);
      if(name===null)return;
      if(name!==s.name+' '+s.surname){toast('Ad soyad eşleşmedi. Silme yapılmadı.');return;}
      await api('admin/delete-student',{id:s.id,confirm:name}); await admin(filterInput.value,'Öğrenci verileri yedeklenerek silindi.');
    }));
  }
  filterInput.oninput=rows;
  rows();
  if(status) statusMessage.focus({preventScroll:true});
  on('#refreshReport',()=>admin(filterInput.value));
  on('#backup',async()=>{
    const result=await api('admin/backup',{});
    if(result.download){
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([result.download],{type:'application/sql;charset=utf-8'}));
      link.download=result.filename;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    }
    statusMessage.textContent=result.cloud?`Yedek veritabanına kaydedildi. ${result.filename}`:
      `Yedek sunucudaki backups klasörüne kaydedildi. ${result.filename}`;
  });
};

window.addEventListener('beforeunload',e=>{if(pendingWrites.size||repairConflicts.size||roboticsConflicts.size){e.preventDefault();e.returnValue='';}});
window.addEventListener('online',()=>{if(role)flushWrites().catch(e=>toast(e.message));});
for(const event of ['pointerdown','keydown','wheel'])document.addEventListener(event,()=>lastActivity=Date.now(),{passive:true});
setInterval(()=>{
  if(!role)return;
  if(Date.now()-lastActivity>=20*60*1000){api('logout',{}).finally(expireSession);return;}
  if(Date.now()-lastActivity<60000)api('session/touch',{}).catch(e=>toast(e.message));
  if(pendingWrites.size&&!savingPromise)flushWrites().catch(()=>{});
},45000);
const SITE_INFO_CONTENT = {
  kvkk: {
    title: 'KVKK & Gizlilik Aydınlatma Metni',
    html: `<p><b>RoboLab • Mucitler Şehri</b>, K–12 sınıf içi eğitim süreçlerini desteklemek amacıyla yalnızca ders takibi için gerekli asgari bilgileri işler.</p>
      <ul>
        <li><b>İşlenen veriler:</b> Öğrenci adı, soyadı, sınıf/şube bilgisi, tek yönlü şifrelenmiş (PBKDF2-SHA256) PIN özeti ile görev, proje ve yarışma ilerleme kayıtları.</li>
        <li><b>Öğretmen onayı:</b> Öğrenci kayıtları ve PIN sıfırlama talepleri yalnızca sınıf öğretmeninin onayıyla etkinleştirilir.</li>
        <li><b>Güvenlik ve oturum:</b> Oturum çerezleri <code>HttpOnly</code> ve <code>SameSite=Strict</code> bayraklarıyla korunur; 20 dakika işlem yapılmadığında oturum otomatik kapanır.</li>
        <li><b>Paylaşım ve silme hakkı:</b> Öğrenci verileri reklam veya üçüncü taraf pazarlama amacıyla paylaşılmaz. Öğretmen panelinden öğrenci verileri yedeklenebilir veya kalıcı olarak silinebilir (6698 sayılı KVKK m.11).</li>
      </ul>`
  },
  safety: {
    title: 'Kullanım Koşulları & Laboratuvar Güvenliği',
    html: `<p>Bu platformdaki 3B devre ve Arduino Uno R3 projeleri eğitim amaçlıdır. Fiziksel bileşenlerle çalışırken aşağıdaki güvenlik kurallarına uyulmalıdır:</p>
      <ul>
        <li><b>Düşük gerilim:</b> Deneyler yalnızca 5 V USB veya öğretmen gözetiminde düşük gerilimli pil/güç kaynaklarıyla yapılmalıdır; şebeke elektriğiyle (220 V) kesinlikle deney yapılmaz.</li>
        <li><b>LED ve direnç koruması:</b> Her LED mutlaka 220 Ω seri dirençle bağlanmalı, pil uçları kısa devre edilmemelidir.</li>
        <li><b>Motor ve servo beslemesi:</b> DC motorlar Arduino pininden doğrudan değil, MOSFET/L293D sürücü ve uygun harici besleme ile ortak GND bağlantısı kurularak sürülmelidir.</li>
        <li><b>Ortak bilgisayar kullanımı:</b> Laboratuvar bilgisayarından ayrılmadan önce sağ üstteki <b>Güvenli çıkış</b> düğmesi kullanılmalıdır.</li>
      </ul>`
  },
  about: {
    title: 'Hakkında & Eğitim Müfredatı',
    html: `<p><b>RoboLab • Mucitler Şehri</b>, Bilişim Teknolojileri ve Robotik Kodlama dersleri için geliştirilmiş etkileşimli 3B öğrenme atölyesidir.</p>
      <ul>
        <li><b>Mucitler Şehri (36 Görev):</b> 6 bölge boyunca açık/kapalı devre, LED kutupları, seri direnç, kısa devre koruması, seri/paralel bağlantılar, anahtar mantığı ve 6 otomasyon sistemi.</li>
        <li><b>3B Arduino Uno R3 Robotik (10 Proje):</b> Dijital giriş, LDR/potansiyometre/TMP36 analog okuma, PWM motor/fan kontrolü, HC-SR04 ultrasonik mesafe, PIR hareket, servo kontrolü, çizgi izleyen ve engel öncelikli servis robotu.</li>
        <li><b>Sanal Seri Monitör &amp; Çizici:</b> 9600 baud canlı sensör/çıkış akışı, çok kanallı grafik çizici, özel sensör kaydırıcıları ve doğrulanmış <code>.ino</code> Arduino kodu dışa aktarımı.</li>
        <li><b>Sınıf Araçları:</b> Canlı bilgi yarışması, bireysel/takım görev atama, İcat Defteri sergisi ve yazdırılabilir Başmucit Sertifikası.</li>
      </ul>`
  }
};

function bindSiteFooter() {
  const dialog = $('#siteInfoDialog');
  if (!dialog) return;
  document.querySelectorAll('[data-site-info]').forEach(btn => {
    btn.onclick = () => {
      const entry = SITE_INFO_CONTENT[btn.dataset.siteInfo];
      if (!entry) return;
      $('#siteInfoTitle').textContent = entry.title;
      $('#siteInfoBody').innerHTML = entry.html;
      dialog.showModal();
    };
  });
}

window.addEventListener('load',()=>{
  const badge=document.createElement('div');badge.id='syncstate';badge.className='syncstate';badge.setAttribute('role','status');badge.textContent=syncMessage;document.querySelector('.preview-note').append(badge);
  bindSiteFooter();
  boot().catch(e=>{app.innerHTML='<div class="panel"><h1>Sunucuya bağlanılamadı</h1><p>Sunucunun açık olduğunu kontrol edip sayfayı yenile.</p></div>';toast(e.message);});
});
