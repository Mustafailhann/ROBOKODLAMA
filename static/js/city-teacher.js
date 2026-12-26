function cityReport(person,lessons){
  const r=person.rewards;
  const d=cityDialog(`<article id="cityCertificate"><p class="eyebrow">RoboLab · Mucitler Şehri</p>
     <h2>${r.count===36?'Başmucit Sertifikası':'Mucit gelişim raporu'}</h2>
     <h3>${esc(person.name+' '+person.surname)} · ${esc(person.classroom)}</h3>
     <p>${r.title} · ${r.count} / 36 görev · ${r.xp} XP</p>
     ${districts.map((label,i)=>{
       const ids=lessons.slice(i*6,i*6+6).map(l=>l.level);
       const completed=person.records.filter(x=>x.stars&&ids.includes(x.level)).length;
       return `<div class="ribbon"><div>${label}</div><b>${completed}/6</b></div>`;
     }).join('')}
     <div class="ribbon"><div>Robotik Projeler</div><b>${r.robotics??0}/${r.roboticsTotal??10}</b></div>
     <h3>Rozetler</h3><p>${r.badges.filter(x=>x[2]).map(x=>x[0]).join(' · ')||'Henüz rozet alınmadı.'}</p>
     <p>${new Date().toLocaleDateString('tr-TR')} · Öğretmen imzası __________________</p></article>
     <button id="printReport" class="mint">Yazdır / PDF kaydet</button>`,'Öğrenci raporu');
  d.querySelector('#printReport').onclick=()=>window.print();
}

async function cityTeacher(panel='assign',room=''){
  const data=await api('city');
  if(role!=='teacher')return;
  const {people,assignments,ideas,lessons,members}=data;
  const rooms=[...new Set(people.map(s=>s.classroom))];
  if(!rooms.length){toast('Önce bir öğrenci kaydını onayla.');return}
  if(!rooms.includes(room))room=rooms[0];
  const students=people.filter(s=>s.classroom===room),person=id=>students.find(s=>s.id===id);
  const fullName=id=>esc(person(id)?.name+' '+person(id)?.surname);
  const lesson=id=>lessons.find(l=>l.level===id);
  const pending=ideas.filter(x=>person(x.student)&&x.status==='pending').length;
  const d=cityDialog(`<p class="eyebrow">Mucitler Şehri</p><h2>Sınıf atölyesi</h2>
    <div class="cityRow"><label>Sınıf<select id="cityRoom">${rooms.map(n=>`<option ${n===room?'selected':''}>${esc(n)}</option>`).join('')}</select></label><button id="cityReload">Yenile</button></div>
    <div class="cityTabs">${Object.entries({assign:'Görev ata',review:'Sergi · '+pending,report:'Gelişim',team:'Takımlar'}).map(([key,label])=>`<button class="${key===panel?'mint':''}" data-tab="${key}">${label}</button>`).join('')}</div>
    <section id="cityTools"></section>`,'Sınıf atölyesi');
  d.classList.add('teacherCity');
  const area=d.querySelector('#cityTools');
  const change=(p=panel,r=room)=>{d.close();return cityTeacher(p,r)};
  const send=async(payload,message)=>{
    area.inert=true;
    try{await api('city',payload);await change();toast(message)}
    finally{area.inert=false}
  };
  d.querySelector('#cityRoom').onchange=run(e=>change(panel,e.target.value));
  d.querySelector('#cityReload').onclick=run(()=>change());
  d.querySelectorAll('[data-tab]').forEach(b=>b.onclick=run(()=>change(b.dataset.tab)));
  const choices=lessons.map((l,i)=>`<option value="${l.level}">${i+1}. ${esc(l.name)}</option>`).join('');
  if(panel==='assign'){
    const jobs=assignments.filter(a=>person(a.student)&&!a.team);
    const batches=[...new Set(jobs.map(a=>a.batch))];
    area.innerHTML=`<form><div class="cityRow">
      <label>Kime<select name="student"><option value="">Bütün sınıf</option>${students.map(s=>`<option value="${s.id}">${fullName(s.id)}</option>`).join('')}</select></label>
      <label>Uygulama<select name="level">${choices}</select></label></div>
      <label>Görev metni<textarea required maxlength="240" minlength="2" name="prompt"></textarea></label>
      <p>Atama kilitli görevi açar. Öğrenci atamadan sonra devre testini geçince görev tamamlanır. İcat defteri ayrıca değerlendirilir.</p>
      <button class="mint">Şimdi gönder</button></form><h3>Atanan görevler</h3>
      ${batches.map(batch=>{
        const list=jobs.filter(j=>j.batch===batch),a=list[0];
        return `<div class="ribbon"><div><b>${esc(lesson(a.level).name)} · ${list.filter(j=>j.finished).length}/${list.length}</b>
        <p>${esc(a.prompt)}</p><small>${list.map(j=>fullName(j.student)+(j.finished?' ✓':'')).join(' · ')}</small></div>
        <button data-archive="${batch}">Atamayı kaldır</button></div>`;
      }).join('')||'<p>Henüz görev atanmadı.</p>'}`;
    const form=area.querySelector('form'),f=form.elements;
    f.level.onchange=()=>f.prompt.value=lesson(+f.level.value).description;
    f.level.onchange();
    form.onsubmit=run(e=>{e.preventDefault();return send({action:'assign',classroom:room,student:+f.student.value||null,level:+f.level.value,prompt:f.prompt.value},'Görev gönderildi.')});
    area.querySelectorAll('[data-archive]').forEach(b=>b.onclick=run(()=>send({action:'archive',batch:b.dataset.archive},'Atama kaldırıldı.')));
  }
  if(panel==='review'){
    area.innerHTML=ideas.filter(x=>person(x.student)).map(x=>`<form data-revision="${x.revision}" class="ideaCard">
      <p class="eyebrow">${fullName(x.student)} · ${esc(lesson(x.level).name)}</p>
      <h3>${esc(x.title)} · ${x.featured?'Haftanın mucidi':({pending:'Onay bekliyor',revision:'Düzeltme istendi',published:'Sergide'})[x.status]}</h3>
      <p>${esc(x.reason)}</p>${ideaBoard(x.tiles)}
      <label>Öğrenciye özel geri bildirim<input name="feedback" maxlength="300" value="${esc(x.feedback)}"></label>
      <div class="cityRow"><button name="action" value="revise">Düzeltme iste</button>
      ${x.status==='published'?'<button name="action" value="feature" class="mint">Haftanın mucidi seç</button>':'<button name="action" value="publish" class="mint">Sınıfta sergile</button>'}</div></form>`).join('')||'<p>Bu sınıftan henüz bir tasarım gelmedi.</p>';
    area.querySelectorAll('form').forEach(form=>form.onsubmit=run(e=>{
      e.preventDefault();
      return send({action:e.submitter.value,revision:form.dataset.revision,feedback:form.elements.feedback.value},'Sergi güncellendi.');
    }));
  }
  if(panel==='report'){
    const topics=[...new Set(lessons.map(l=>l.topic))].map(topic=>{
      const records=students.flatMap(s=>s.records.filter(r=>lesson(r.level).topic===topic));
      return {topic,visited:records.length,stuck:records.filter(r=>!r.stars&&r.attempts>0).length,hints:records.reduce((n,r)=>n+r.hints,0)};
    }).filter(t=>t.visited).sort((a,b)=>b.stuck-a.stuck);
    area.innerHTML=`<h3>Konu bazında destek</h3>
      <p>Çözülmemiş test sayısı ve ipucu kullanımı, tekrar ele alınabilecek konuları gösterir.</p>
      ${topics.map(t=>`<div class="ribbon"><div>${esc(t.topic)}</div><b>${t.stuck} / ${t.visited} görevde destek · ${t.hints} ipucu</b></div>`).join('')}
      <h3>Bireysel gelişim</h3>
      ${students.map(s=>`<div class="ribbon"><div><b>${fullName(s.id)}</b><p>${s.rewards.title} · ${s.rewards.count}/36</p>
        <small>${[...new Set(s.records.filter(r=>r.attempts&&!r.stars).map(r=>lesson(r.level).topic))].map(esc).join(' · ')}</small></div>
        <button data-cert="${s.id}">${s.rewards.count===36?'Sertifika':'Rapor'}</button></div>`).join('')}`;
    area.querySelectorAll('[data-cert]').forEach(b=>b.onclick=()=>cityReport(person(+b.dataset.cert),lessons));
  }
  if(panel==='team')teamControls({area,members,students,fullName,choices,assignments,lesson,send});
}

function teamControls({area,members,students,fullName,choices,assignments,lesson,send}){
  const groups=[...new Set(members.filter(m=>students.some(s=>s.id===m.student)).map(m=>m.team))];
  area.innerHTML=`<h3>Yeni takım</h3><p>İki ya da üç öğrenciye farklı görevler ver. Tüm üyeler görevlerini test edince ortak hedef tamamlanır.</p>
    <form><label>Takım adı<input name="label" minlength="2" maxlength="40" required></label>
    ${students.filter(s=>!members.some(m=>m.student===s.id)).map(s=>`<div class="cityRow"><label class="teamPick">
    <input type="checkbox" value="${s.id}"> ${fullName(s.id)}</label><select aria-label="${fullName(s.id)} görevi">${choices}</select></div>`).join('')}
    <button class="mint">Takımı kur</button></form>
    ${groups.map(team=>`<div class="ribbon"><div><b>${esc(members.find(m=>m.team===team).label)}</b>
      ${assignments.filter(a=>a.team===team).map(a=>`<p>${fullName(a.student)} · ${esc(lesson(a.level).name)} ${a.finished?'✓':''}</p>`).join('')}
      </div><button data-disband="${team}">Takımı dağıt</button></div>`).join('')}`;
  const form=area.querySelector('form');
  form.querySelectorAll('select').forEach((s,i)=>s.selectedIndex=i%36);
  form.onsubmit=run(e=>{
    e.preventDefault();
    const selected=Array.from(form.querySelectorAll('input:checked'),box=>({student:+box.value,level:+box.closest('.cityRow').querySelector('select').value}));
    return send({action:'team',label:form.elements.label.value,members:selected},'Takım kuruldu.');
  });
  area.querySelectorAll('[data-disband]').forEach(b=>b.onclick=run(()=>{
    if(confirm('Takım ve ortak hedef kaldırılsın mı? Bireysel ilerleme korunur.'))return send({action:'disband',team:b.dataset.disband},'Takım dağıtıldı.');
  }));
}
