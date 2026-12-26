/* Ideal connection model for the free studio; no current or voltage equations. */
circuit=function(){
  const {objects,wires}=project.content, graph=new Map();
  const edge=(a,b)=>{if(!graph.has(a))graph.set(a,[]);if(!graph.has(b))graph.set(b,[]);graph.get(a).push(b);graph.get(b).push(a);};
  wires.forEach(([a,b])=>edge(a,b));
  objects.filter(o=>o.type==='switch'&&studioSwitchOn(o)).forEach(o=>edge(o.id+':a',o.id+':b'));
  function reach(a,b){const queue=[a],seen=new Set(queue);for(let i=0;i<queue.length;i++){const n=queue[i];if(n===b)return true;for(const t of graph.get(n)||[])if(!seen.has(t)){seen.add(t);queue.push(t);}}return false;}
  const leds=objects.filter(o=>o.type==='led'),resistors=objects.filter(o=>o.type==='resistor'),batteries=objects.filter(o=>o.type==='battery');
  const fail=message=>({lit:[],message:'⚠️ '+message});
  for(const r of resistors)if(reach(r.id+':a',r.id+':b'))return fail('Direnç köprülenmiş. Direncin iki ucunu birleştiren kabloyu çıkar.');
  for(const l of leds)if(reach(l.id+':+',l.id+':-'))return fail('LED uçları köprülenmiş. LED üzerinden geçen kısa devreyi kaldır.');
  const lit=new Set();
  for(const battery of batteries){const pp=battery.id+':+',pn=battery.id+':-';
    if(reach(pp,pn))return fail('Kısa devre: pilin iki ucunu doğrudan bağlama.');
    for(const led of leds){const anode=led.id+':+',cathode=led.id+':-';
      if(reach(pp,anode)&&reach(cathode,pn)||reach(pp,cathode)&&reach(anode,pn))return fail('LED dirençsiz bağlı. Her LED için seri direnç kullan.');
      for(const r of resistors)for(const [a,b] of [['a','b'],['b','a']]){
        if(reach(pp,r.id+':'+a)&&reach(r.id+':'+b,anode)&&reach(cathode,pn)||reach(pp,anode)&&reach(cathode,r.id+':'+a)&&reach(r.id+':'+b,pn))lit.add(led.id);
      }
    }
  }
  return {lit:[...lit],message:lit.size?`💡 Başarılı! ${lit.size}/${leds.length} LED yanıyor.`:'Devre açık veya bağlantı eksik. Pil, direnç, LED kutupları ve anahtarı kontrol et.'};
};
