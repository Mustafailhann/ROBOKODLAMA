let cityData, cityDispose;
const toastOutsideCity=toast;
toast=function(message){
  const dialog=[...document.querySelectorAll('dialog.city[open]')].at(-1);
  if(!dialog)return toastOutsideCity(message);
  let note=dialog.querySelector('.dialogNote');
  if(!note){
    note=document.createElement('div');
    note.className='dialogNote';note.setAttribute('role','status');dialog.append(note);
  }
  note.textContent=message;
  clearTimeout(note.timer);
  note.timer=setTimeout(()=>note.remove(),5000);
};
function leaveCity(){
  cityDispose?.();
  cityDispose=null;
  document.querySelectorAll('dialog.city').forEach(d=>d.close());
}
function cityDialog(html, label){
  const d=document.createElement('dialog');
  d.className='city';
  d.setAttribute('aria-label',label);
  d.innerHTML=`<button class="cityClose" aria-label="Kapat">×</button>${html}`;
  d.querySelector('.cityClose').onclick=()=>d.close();
  d.onclose=()=>d.remove();
  document.body.append(d);
  d.showModal();
  return d;
}
function buddy(robot=cityData.robot, mood='ready'){
  return `<span class="buddy mood-${mood} part-${robot.part}" style="--paint:${robot.paint}" aria-hidden="true">
    <i></i><b><em></em><em></em></b><strong>${robot.part===4?'★':'◆'}</strong></span>`;
}
function tuneRobot(){
  const {robot,colors,parts,rewards:r}=cityData;
  const d=cityDialog(`<p class="eyebrow">${r.xp} XP · ${r.title}</p><h2>Robot atölyem</h2>
    <form class="robotForm"><div id="robotPreview">${buddy(robot,'joy')}</div>
    <div><label>Robotumun adı<input name="nickname" maxlength="16" required value="${esc(robot.nickname)}"></label>
    <fieldset><legend>Göz ve gövde rengi</legend>${colors.map((c,i)=>`<label class="paint" style="--paint:${c}"><input type="radio" name="paint" value="${c}" aria-label="${['Nane','Turuncu','Mor','Mavi','Pembe'][i]}" ${robot.paint===c?'checked':''}></label>`).join('')}</fieldset>
    <label>Donanım<select name="part">${parts.map(([n,title],i)=>`<option value="${i}" ${robot.part===i?'selected':''} ${r.count<n?'disabled':''}>${title} ${r.count<n?'· '+n+' görev':''}</option>`).join('')}</select></label></div>
    <button class="mint">Robotumu kaydet</button></form>
    <h3>Rozetlerim</h3><div class="badges">${r.badges.map(([title,goal,won])=>`<div class="${won?'won':''}">${won?'★':'☆'} ${title}<small>${goal}</small></div>`).join('')}</div>`,'Robot atölyem');
  const form=d.querySelector('form');
  form.onchange=()=>d.querySelector('#robotPreview').innerHTML=buddy(Object.fromEntries(new FormData(form)),'joy');
  form.onsubmit=run(async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(form));
    await api('city',{action:'robot',...data,part:Number(data.part)});
    d.close();
    await go('city');
    toast('Robotun keşfe hazır!');
  });
}

const districts=['Işık Mahallesi','Sinyal Kulesi','Robot Fabrikası','Enerji Limanı','Trafik Merkezi','Akıllı Sera'];
function cityCounts(done){
  return repairUnits.map(u=>u.ids.filter(id=>done[id]).length);
}
function mapMarkup(){
  return `<div class="cityMap" data-sky="0">
    <canvas aria-label="Üç boyutlu şehir. Bakış açısını değiştirmek için sürükle."></canvas>
    <div class="mapControls"><button id="weather" title="Havayı değiştir">☾ Gece</button><button id="quality">Yüksek kalite</button><button id="mapCenter" aria-label="Kamerayı ortala">Ortala</button></div>
    ${districts.map((name,i)=>`<button class="mapPin" aria-label="${name}"><span>${i+1}</span><b>${name}</b></button>`).join('')}
    <small class="mapHint">Sürükle ve keşfet · Bir bölge seç</small>
  </div>`;
}
function showCity(){
  const {robot,rewards:r}=cityData,counts=cityCounts(rdata.done);
  const next=rdata.nextLesson??repairOrder.at(-1);
  const focus=RL[next].unitIndex;
  app.innerHTML=`<div class="city cityHome">
    <div class="cityTitle"><div><p class="eyebrow">${esc(user.classroom)} · Keşif günlüğü · ${esc(user.name)}</p><h1>Mucitler Şehri</h1></div>
    <button class="rank" id="editRobot">${buddy(robot)}<div><b>${r.title}</b><span>${r.xp} XP ${r.next?'· '+r.next[0]*50+' XP’de '+r.next[1]:'· Şehir tamamlandı'}</span>
      <progress max="${(r.next?.[0]??36)}" value="${r.count}"></progress></div></button></div>
    <div class="cityRobotProjects"><div><b>Robotik Projeler · ${r.robotics??0}/${r.roboticsTotal??10} tamamlandı</b><p>3B Arduino düzeneklerindeki kablo arızalarını bulup düzelt, test et ve çalışan makineyi izle.</p></div>
     <button type="button" id="cityRobotProjects" class="mint">${r.robotics?'Devam et':'Robotik atölyeyi aç'} →</button></div>
    <div class="cityGrid"><section class="cityWorld">${mapMarkup()}
      <div class="mapProgress"><b>Şehir enerjisi</b><progress max="36" value="${r.count}"></progress><strong>${r.count} / 36</strong></div>
    </section>
    <section class="cityPanel" id="district" aria-live="polite"></section></div>
    <div id="cityNews"></div>
  </div>`;
  on('#editRobot',tuneRobot);
  on('#cityRobotProjects',()=>go('robotics'));
  function select(i){
    const u=repairUnits[i],start=u.ids.find(id=>rdata.available.includes(id)&&!rdata.done[id]);
    const dest=start??u.ids.find(id=>rdata.available.includes(id))??next;
    app.querySelectorAll('.mapPin').forEach((b,j)=>{
      b.classList.toggle('lit',counts[j]===6);
      b.setAttribute('aria-pressed',i===j);
      b.querySelector('span').textContent=counts[j]===6?'✓':j+1;
    });
    $('#district').innerHTML=`<p class="eyebrow">Bölge 0${i+1} · ${counts[i]}/6 görev</p>
      <h2>${districts[i]}</h2><p>${esc(u.name)}</p>
      <div class="missionList">${u.ids.map((id,k)=>{
        const unlocked=rdata.available.includes(id),done=rdata.done[id];
        return `<button data-level="${id}" class="${done?'solved':id===start?'current':''}" ${unlocked?'':'disabled'}>
          <span>${done?'✓':k+1}</span>${esc(RL[id].name)}<small>${done?'★'.repeat(done):unlocked?'→':'◇'}</small></button>`;
      }).join('')}</div>
      <p class="cityBrief">${start!==undefined?esc(RL[start].story.replace('Piko',robot.nickname)):counts[i]===6?'Bölgenin tüm ışıkları yanıyor! Görevleri yeniden deneyebilirsin.':'Yeni görevler sırayla açılır. Sırada '+esc(RL[next].name)+' var.'}</p>
      <button class="mint start" data-level="${dest}">${counts[i]===6?'Yeniden keşfet':start===undefined?'Açık göreve git':rdata.levels[dest]?'Kaldığım yerden devam et':'Göreve başla'} <span>→</span></button>`;
    $('#district').querySelectorAll('[data-level]').forEach(b=>b.onclick=run(()=>go('repair',+b.dataset.level)));
  }
  cityDispose=mountCityMap($('.cityMap'),counts,select);
  select(focus);
  cityNews();
}
on('#myRobot',()=>{if(cityData&&!repairBusy)tuneRobot()});

let cityAudio=null;
function playCitySound(notes=[590]){
  if(!cityAudio||cityAudio.state!=='running')return;
  notes.forEach((f,i)=>{
    const oscillator=cityAudio.createOscillator(),gain=cityAudio.createGain(),time=cityAudio.currentTime+i*.105;
    oscillator.frequency.value=f;gain.gain.setValueAtTime(.055,time);
    gain.gain.exponentialRampToValueAtTime(.001,time+.25);
    oscillator.connect(gain).connect(cityAudio.destination);oscillator.start(time);oscillator.stop(time+.28);
  });
}
function playFaultSound(kind='spark'){
  if(!cityAudio||cityAudio.state!=='running')return;
  const now=cityAudio.currentTime;
  try{
    // Synthesized short-circuit pop / burn sizzle / electric zap (zero audio assets needed)
    const dur=kind==='explosion'?.48:kind==='burn'?.42:.24;
    const len=Math.floor(cityAudio.sampleRate*dur);
    const buf=cityAudio.createBuffer(1,len,cityAudio.sampleRate);
    const data=buf.getChannelData(0);
    for(let i=0;i<len;i++){
      const env=Math.pow(1-i/len,kind==='explosion'?1.6:2.2);
      data[i]=(Math.random()*2-1)*env;
    }
    const noise=cityAudio.createBufferSource();
    noise.buffer=buf;
    const filter=cityAudio.createBiquadFilter();
    filter.type=kind==='explosion'?'lowpass':'bandpass';
    filter.frequency.setValueAtTime(kind==='explosion'?680:kind==='burn'?1900:2600,now);
    filter.frequency.exponentialRampToValueAtTime(kind==='explosion'?110:420,now+dur);
    const ngain=cityAudio.createGain();
    ngain.gain.setValueAtTime(kind==='explosion'?.16:.09,now);
    ngain.gain.exponentialRampToValueAtTime(.001,now+dur);
    noise.connect(filter).connect(ngain).connect(cityAudio.destination);
    noise.start(now);

    const osc=cityAudio.createOscillator(), ogain=cityAudio.createGain();
    osc.type=kind==='explosion'?'sawtooth':'square';
    osc.frequency.setValueAtTime(kind==='explosion'?160:kind==='burn'?480:640,now);
    osc.frequency.exponentialRampToValueAtTime(kind==='explosion'?38:95,now+dur*.85);
    ogain.gain.setValueAtTime(kind==='explosion'?.13:.06,now);
    ogain.gain.exponentialRampToValueAtTime(.001,now+dur*.85);
    osc.connect(ogain).connect(cityAudio.destination);
    osc.start(now); osc.stop(now+dur);
  }catch(_){}
}
async function toggleCityAudio(){
  cityAudio??=new AudioContext();
  if($('#soundSwitch').getAttribute('aria-pressed')==='true')await cityAudio.suspend();else await cityAudio.resume();
  const active=cityAudio.state==='running';
  $('#soundSwitch').setAttribute('aria-pressed',active);
  $('#soundSwitch').textContent=active?'Ses açık':'Ses kapalı';
  playCitySound();
}
function previewCable(cv,drag,point,target){
  let guide=$('#cityCable');
  if(!guide){
    guide=document.createElementNS('http://www.w3.org/2000/svg','svg');
    guide.id='cityCable';
    guide.setAttribute('aria-hidden','true');
    cv.parentElement.append(guide);
  }
  const w=cv.clientWidth/cv.width,h=cv.clientHeight/cv.height;
  const a=rr.ports.find(p=>p.id===drag.port),b=rr.ports.find(p=>p.id===target);
  if(!a)return;
  const x=a.x*w,y=a.y*h,X=b?b.x*w:point[0]*w,Y=b?b.y*h:point[1]*h;
  guide.innerHTML=`<path d="M${x},${y} Q${(x+X)/2},${(y+Y)/2+40} ${X},${Y}" fill="none" stroke="${rr.paint||'#52ffcf'}" stroke-width="4"/><circle cx="${X}" cy="${Y}" r="${b?13:6}" stroke="#afffea" fill="#42ffd899" stroke-width="3"/>`;
}
function celebrateCity(newWin){
  const state=rr,base=rr.zoom,angle=rr.theta,view=rr.view,focus=rr.focus,started=performance.now();
  playCitySound([523,659,784,1046]);
  if(newWin){
    const u=repairUnits[RL[rr.i].unitIndex],count=u.ids.filter(id=>rdata.done[id]).length;
    toast(`+50 XP · ${districts[RL[rr.i].unitIndex]} ${count===6?'ışıl ışıl!':count+'/6'}`);
    api('city').then(data=>{if(page==='repair'&&rr===state){cityData=data;renderCityCoach()}}).catch(()=>{});
  }
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const render=now=>{
    if(page!=='repair'||rr!==state||rr.drag||!rr.solved||rr.view!==view||rr.focus!==focus)return;
    const p=Math.min((now-started)/1450,1),v=Math.sin(Math.PI*p)**2;
    rr.zoom=base*(1+v*.12);rr.theta=angle+.26*v;rdraw();
    if(p<1)requestAnimationFrame(render);
  };
  requestAnimationFrame(render);
}

function renderCityCoach(){
  const lesson=RL[rr.i],assigned=cityData.assignments?.find(a=>a.level===rr.i&&!a.finished);
  const coach=$('#cityCoach'),robot=cityData.robot;
  const mood=rr.solved?'joy':rr.tone==='bad'?'think':'ready';
  const appearance=JSON.stringify([robot,mood]);
  if(coach.dataset.appearance!==appearance){
    coach.dataset.appearance=appearance;
    coach.innerHTML=`<button id="askBot" type="button" class="rl-btn rl-btn-sm" title="Robota sor" aria-label="Robota sor" aria-haspopup="dialog">
     <span class="rcoach-portrait">${buddy(robot,mood)}</span><span class="rcoach-text">Robota sor</span>
    </button>`;
    on('#askBot',askBot);
  }
  const teacher=$('#rTeacherNote');
  teacher.hidden=!assigned;
  teacher.textContent=assigned?'Öğretmeninden · '+assigned.prompt:'';
  $('#rOpenBrief').textContent=assigned?'Öğretmen notu':'Ayrıntılar';
  const challenge=$('#rChallenge');
  challenge.hidden=!rr.solved;
  challenge.textContent=rr.solved?lesson.challenge:'';
  on('#ideas',()=>{
   const brief=$('#rBrief');
   if(brief.open)brief.close();
   ideaBook(assigned);
  });
}
const ideaTiles=['','Pil','LED','Direnç','Anahtar','Sensör','Kart','Motor','Alarm','→','↓','←','↑','Yol','Kablo','?'];
function ideaBoard(tiles,editable=false){
  return `<div class="ideaBoard">${tiles.map((v,i)=>editable?`<button type="button" data-tile="${i}" aria-label="${i+1}. kare · ${ideaTiles[v]||'boş'}">${ideaTiles[v]||'·'}</button>`:`<span>${ideaTiles[v]||'·'}</span>`).join('')}</div>`;
}
function ideaBook(assigned){
  const lesson=RL[rr.i],saved=cityData.ideas?.find(d=>d.level===rr.i);
  const tiles=saved?.tiles.slice()??Array(24).fill(0);
  const d=cityDialog(`<p class="eyebrow">${districts[lesson.unitIndex]} · ${esc(lesson.name)}</p><h2>İcat defterim</h2>
    <form><label>Çalışma<select name="kind"><option value="build">Kur · Yeni bir düzenek tasarla</option><option value="improve">Geliştir · Bir özelliği iyileştir</option><option value="invent">İcat et · Kendi sorununu seç</option></select></label>
    <p id="question"></p>${assigned?`<p>Öğretmeninden · ${esc(assigned.prompt)}</p>`:''}
    <label>Parça seç ve karelere dokun<select name="tool">${ideaTiles.map((name,i)=>`<option value="${i}" ${i===1?'selected':''}>${name||'Silgi'}</option>`).join('')}</select></label>
    ${ideaBoard(tiles,true)}<small>Bu bir fikir çizimi. Devreni atölyede test edebilirsin.</small>
    <label>Fikrimin adı<input required name="title" maxlength="65" value="${esc(saved?.title)}"></label>
    <label>Nasıl çalışır? Nasıl test edersin?<textarea name="reason" minlength="12" maxlength="600" required>${esc(saved?.reason)}</textarea></label>
    <p>${saved?.feedback?'Öğretmenin · '+esc(saved.feedback):'Öğretmenin onaylarsa çalışman sınıf sergisinde görünür. Kişisel bilgi yazma.'}</p>
    <div class="cityRow"><button type="button" id="saveIdea">Taslağı kaydet</button><button class="mint">Öğretmene gönder</button></div>
    </form>`,'İcat defterim');
  const form=d.querySelector('form');
  form.elements.kind.value=saved?.kind||'build';
  form.elements.kind.onchange=()=>d.querySelector('#question').textContent=({
    build:lesson.challenge,improve:'Daha az parça, daha az enerji veya daha kolay kullanım. Birini seç ve iki çözümü karşılaştır. '+lesson.challenge,
    invent:'Bu bölgede yaşayan birinin sorununu seç. Çözümünü çiz ve hangi durumda çalışmayabileceğini açıkla.'
  })[form.elements.kind.value];
  form.elements.kind.onchange();
  form.querySelectorAll('[data-tile]').forEach(b=>b.onclick=()=>{
    const i=+b.dataset.tile;
    tiles[i]=+form.elements.tool.value;
    b.textContent=ideaTiles[tiles[i]]||'·';b.setAttribute('aria-label',`${i+1}. kare · ${b.textContent}`);
  });
  async function saveIdea(submit){
    if(saved?.status==='published'&&!confirm('Yeni sürümün onaylanana kadar bu çalışma sergiden kaldırılacak. Devam edilsin mi?'))return;
    await api('city',{action:'idea',...Object.fromEntries(new FormData(form)),tiles,level:lesson.id,submit,revision:saved?.revision??''});
    d.close();cityData=await api('city');
    toast(submit?'Fikrin öğretmenine gönderildi.':'Taslağın kaydedildi.');
  }
  d.querySelector('#saveIdea').onclick=run(()=>saveIdea(false));
  form.onsubmit=run(e=>{e.preventDefault();return saveIdea(true)});
}

function cityNews(){
  const a=cityData.assignments.find(a=>!a.finished);
  const replies=cityData.ideas.filter(x=>x.feedback||x.status==='published');
  if(!a&&!replies.length&&!cityData.team.length){$('#cityNews').replaceChildren();return}
  $('#cityNews').innerHTML=`<div class="ribbon"><div><b>${a?'Yeni görev · '+esc(RL[a.level].name):'Sınıfım'}</b>
    <p>${a?esc(a.prompt):replies.length?'İcat defterinde öğretmeninden haber var.':'Takımının ortak hedefini gör.'}</p></div>
    <button id="openNews" class="mint">${a?'Görevi aç':'Sınıfıma git'}</button></div>`;
  on('#openNews',()=>a?go('repair',a.level):go('classroom'));
}
function showClassroom(){
  const {shared,team,ideas,assignments,gallery}=cityData;
  const counts=cityCounts(Object.fromEntries(shared.map(id=>[id,1])));
  const group=team.filter(t=>t.finished).length;
  app.innerHTML=`<div class="city cityHome">
    <div class="cityTitle"><div><p class="eyebrow">${esc(user.classroom)} · Birlikte keşfediyoruz</p><h1>Sınıfım</h1></div><button id="reloadClass">Yenile</button></div>
    <div class="cityGrid">
      <section class="cityWorld">${mapMarkup()}<div class="mapProgress"><b>Sınıfın ortak şehri</b><progress max="36" value="${shared.length}"></progress><strong>${shared.length} / 36</strong></div></section>
      <div class="cityPanel"><p class="eyebrow">Takım hedefi</p>
      ${team.length?`<h2>${esc(team[0].label)}</h2><p>${group===team.length?'Birlikte başardınız!':group+' / '+team.length+' katkı tamamlandı'}</p>
        ${team.map(m=>`<div class="ribbon"><div><b>${m.mine?'Sen':esc(m.name)} ${m.finished?'✓':''}</b><p>${esc(RL[m.level].name)}</p></div>${m.mine?`<button data-job="${m.level}">Aç</button>`:''}</div>`).join('')}`:'<p>Öğretmenin takımını kurduğunda ortak hedefiniz burada görünecek.</p>'}
      <h3>Öğretmenimden</h3>
      ${assignments.filter(a=>!a.team).map(a=>`<div class="ribbon"><div><b>${esc(RL[a.level].name)} ${a.finished?'✓':''}</b><p>${esc(a.prompt)}</p></div><button data-job="${a.level}">Aç</button></div>`).join('')||'<p>Yeni görev yok.</p>'}
      </div>
    </div>
    <h2>İcat defterim</h2>
    ${ideas.map(x=>`<div class="ribbon"><div><b>${esc(x.title||RL[x.level].name)} · ${({draft:'Taslak',revision:'Düzeltme bekliyor',pending:'Onay bekliyor',published:'Sergide'})[x.status]}</b><p>${esc(x.feedback)}</p></div><button data-job="${x.level}" data-idea>Aç</button></div>`).join('')||'<p>Bir görev açıp İcat defterim ile başlayabilirsin.</p>'}
    <h2>Sınıf sergisi</h2><div class="exhibit">
    ${gallery.sort((a,b)=>Number(b.featured)-Number(a.featured)).map(x=>`<article class="ideaCard"><p class="eyebrow">${x.featured?'★ Haftanın mucidi · ':''}${esc(x.author)} · ${esc(RL[x.level].name)}</p>
      <h3>${esc(x.title)}</h3>${ideaBoard(x.tiles)}<p>${esc(x.reason)}</p></article>`).join('')||'<p>Öğretmeninin onayladığı icatlar burada sergilenecek.</p>'}</div>
  </div>`;
  on('#reloadClass',()=>go('classroom'));
  app.querySelectorAll('[data-job]').forEach(b=>b.onclick=run(async()=>{
    await go('repair',+b.dataset.job);
    if(b.hasAttribute('data-idea'))$('#ideas')?.click();
  }));
  function inspect(i){
    cityDialog(`<p class="eyebrow">Sınıfın ortak şehri</p><h2>${districts[i]}</h2><p>Her görevin ilk çözümü bu bölgenin bir ışığını yakar.</p>
    ${repairUnits[i].ids.map(id=>`<div class="ribbon">${shared.includes(id)?'✓':'◇'} ${esc(RL[id].name)}</div>`).join('')}`,'Bölge durumu');
  }
  cityDispose=mountCityMap($('.cityMap'),counts,inspect);
  app.querySelectorAll('.mapPin').forEach((b,i)=>b.classList.toggle('lit',counts[i]===6));
}

function askBot(){
  const robot=cityData.robot;
  const d=cityDialog(`<div class="cityRow">${buddy(robot,'think')}<div><p class="eyebrow">Yerel robot rehber</p><h2>${esc(robot.nickname)} ile keşfet</h2></div></div>
    <p>${esc(RL[rr.i].name)} görevini birlikte inceleyelim. Soruların bu bilgisayarda işlenir ve saklanmaz.</p>
    <div id="chatGuide" aria-live="polite"></div>
    <div class="cityRow"><button>Nasıl başlarım?</button><button>Neden çalışmıyor?</button><button>Başka nasıl tasarlarım?</button></div>
    <form><label>Devre hakkında neyi merak ediyorsun?<input name="question" maxlength="180" minlength="2" required autocomplete="off" placeholder="Örneğin LED neden yanmıyor?"></label><button class="mint">Sor</button></form>`,'Robot rehber');
  const form=d.querySelector('form'),input=form.elements.question;
  let turn=0;
  d.querySelectorAll('.cityRow button').forEach(b=>b.onclick=()=>{input.value=b.textContent;form.requestSubmit()});
  form.onsubmit=run(async e=>{
    e.preventDefault();
    const question=input.value;
    form.inert=true;
    try{
      await flushWrites();
      const answer=await api('city',{action:'ask',level:rr.i,question,turn});
      const box=d.querySelector('#chatGuide');
      box.insertAdjacentHTML('beforeend',`<div class="ideaCard"><small>${esc(question)}</small><div>${esc(answer.reply)}</div></div>`);
      box.lastElementChild.scrollIntoView({block:'nearest'});
      turn++;input.value='';
    }finally{form.inert=false;input.focus()}
  });
}

// Never interrupt a student working on a circuit or writing in the notebook.
let checkingAssignments=false;
setInterval(async()=>{
  if(checkingAssignments||document.hidden||role!=='student'||!cityData||repairBusy||
    !['city','classroom','repair'].includes(page)||document.querySelector('dialog[open]'))return;
  const prior=cityData,current=page;
  checkingAssignments=true;
  try{
    const assignments=await api('city/assignments');
    if(prior!==cityData||current!==page||repairBusy||document.querySelector('dialog[open]'))return;
    if(JSON.stringify(assignments)===JSON.stringify(prior.assignments))return;
    if(page==='repair'){
      cityData.assignments=assignments;
      renderCityCoach();
      toast('Görevlerin güncellendi. Sınıfım bölümünden bakabilirsin.');
    } else await go(page);
  }catch(_){/* Normal navigation retries when the server is reachable. */}
  finally{checkingAssignments=false}
},15000);
