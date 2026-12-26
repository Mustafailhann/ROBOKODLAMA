import * as THREE from '/vendor/three.module.js';
import {RoomEnvironment} from '/vendor/RoomEnvironment.js';
import {buildBreadboard, buildRepairParts, roundedBox} from './repair-models.js';
import {buildUnoR3} from './uno-model.js';

const palette={
 ink:'#142d43',steel:'#9db0c2',white:'#e4f6fb',teal:'#1b938e',
 mint:'#72f4cd',amber:'#ffbc67',blue:'#62bbfe',red:'#ff6578',road:'#354b60'
};
const USABLE_PINS=[
 'D2','D3','D4','D5','D6','D7','D8','D9','D10','D11','D12','D13',
 'A0','A1','A2','A3'
];
const rad=degrees=>degrees*Math.PI/180;
const lerp=(a,b,p)=>a+(b-a)*p;
const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));

function mesh(parent,geometry,color,x,y,z,options={}){
 const object=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.56,...options}));
 object.position.set(x,y,z);
 object.castShadow=true;
 object.receiveShadow=true;
 parent.add(object);
 return object;
}
function box(parent,x,y,z,w,d,h,color,options){
 return mesh(parent,new THREE.BoxGeometry(w,d,h),color,x,y,z+h/2,options);
}
function cylinder(parent,x,y,z,r,h,color,options){
 const object=mesh(parent,new THREE.CylinderGeometry(r,r,h,24),color,x,y,z+h/2,options);
 object.rotation.x=Math.PI/2;
 return object;
}
function globe(parent,x,y,z,rx,ry,rz,color,options){
 const object=mesh(parent,new THREE.SphereGeometry(1,18,12),color,x,y,z,options);
 object.scale.set(rx,ry,rz);
 return object;
}
function label(parent,text,x,y,z,color='#e8f8ff',width=1.9,heightScale=.229){
 const canvas=document.createElement('canvas');
 canvas.width=384;canvas.height=88;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='#12263beb';
 ctx.beginPath();ctx.roundRect(5,9,374,70,16);ctx.fill();
 ctx.font='700 36px system-ui';ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(text,192,45,352);
 const texture=new THREE.CanvasTexture(canvas);
 texture.colorSpace=THREE.SRGBColorSpace;
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:false,toneMapped:false}));
 sprite.scale.set(width,width*heightScale,1);sprite.position.set(x,y,z);sprite.renderOrder=6;
 parent.add(sprite);
 return sprite;
}
function floatingBadge(parent,text,x,y,z,color='#e8f8ff',bg='#102438f2',width=1.0,heightScale=.34){
 const canvas=document.createElement('canvas');
 canvas.width=256;canvas.height=88;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle=bg;
 ctx.beginPath();ctx.roundRect(6,8,244,72,18);ctx.fill();
 ctx.strokeStyle=color;ctx.lineWidth=4;ctx.stroke();
 ctx.font='800 40px system-ui';ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(text,128,45,220);
 const texture=new THREE.CanvasTexture(canvas);
 texture.colorSpace=THREE.SRGBColorSpace;
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:false,toneMapped:false}));
 sprite.scale.set(width,width*heightScale,1);sprite.position.set(x,y,z);sprite.renderOrder=9;
 parent.add(sprite);
 return sprite;
}
function makePinTooltip(parent){
 const canvas=document.createElement('canvas');
 canvas.width=220;canvas.height=84;
 const ctx=canvas.getContext('2d');
 const texture=new THREE.CanvasTexture(canvas);
 texture.colorSpace=THREE.SRGBColorSpace;
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:false,toneMapped:false}));
 sprite.scale.set(.95,.36,1);
 sprite.renderOrder=12;
 sprite.visible=false;
 parent.add(sprite);
 let lastText='';
 return {
  show(text,pos,accent='#7ef7d6'){
   if(!text||!pos){sprite.visible=false;return}
   if(text!==lastText){
    lastText=text;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#0b1e30f5';
    ctx.beginPath();ctx.roundRect(6,8,208,68,16);ctx.fill();
    ctx.strokeStyle=accent;ctx.lineWidth=5;ctx.stroke();
    ctx.font='800 42px system-ui';ctx.fillStyle='#f4fdff';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(text,110,43,190);
    texture.needsUpdate=true;
   }
   sprite.position.set(pos.x,pos.y,pos.z+.46);
   sprite.visible=true;
  },
  hide(){sprite.visible=false}
 };
}
function shortTerminal(wire){
 const text=wire.terminal;
 if(text.includes('Trig'))return 'Trig';
 if(text.includes('Echo'))return 'Echo';
 if(text.includes('ENA'))return 'Sol ENA';
 if(text.includes('ENB'))return 'Sağ ENB';
 if(text.includes('LDR'))return 'LDR';
 if(text.includes('PIR'))return 'PIR';
 if(text.includes('TMP36'))return 'TMP36';
 if(text.includes('Potansiyometre'))return 'Pot';
 if(text.includes('MOSFET'))return 'Fan';
 if(text.includes('Piezo'))return 'Buzzer';
 if(text.includes('Servo')||text.includes('servo'))return 'Servo';
 if(text.includes('Kırmızı'))return 'Kırmızı';
 if(text.includes('Sarı'))return 'Sarı';
 if(text.includes('LED'))return 'LED';
 if(text.includes('Buton')||text.includes('butonu'))return 'Buton';
 if(text.includes('Sol sensör'))return 'Sol';
 if(text.includes('Sağ sensör'))return 'Sağ';
 if(text.includes('Yansıma'))return 'Yansıma';
 return text.slice(0,10);
}
function asLab(parent){
 const options=cfg=>({
  metalness:cfg.metal??.05,roughness:cfg.roughness??.52,
  emissiveIntensity:cfg.lit?(cfg.emissiveIntensity??2):0,transparent:(cfg.opacity??1)<1,
  opacity:cfg.opacity??1
 });
 return {
  content:parent,
  mesh(geometry,color,position,config={}){
   const style={color,...options(config),emissive:config.lit?color:'#000000'};
   const material=config.clearcoat
    ?new THREE.MeshPhysicalMaterial({...style,clearcoat:config.clearcoat,clearcoatRoughness:config.clearcoatRoughness??.3})
    :new THREE.MeshStandardMaterial(style);
   const object=new THREE.Mesh(geometry,material);
   object.position.set(...position);
   object.castShadow=config.castShadow??true;object.receiveShadow=true;
   if(config.lit){object.userData.glow=material.emissiveIntensity;object.userData.color=material.color.clone()}
   parent.add(object);
   return object;
  },
  box(x,y,z,w,d,h,color,config={}){return this.mesh(new THREE.BoxGeometry(w,d,h),color,[x,y,z+h/2],config)},
  cylinder(x,y,z,r,h,color,config={}){
   const shape=this.mesh(new THREE.CylinderGeometry(r,r,h,28),color,[x,y,z+h/2],config);
   shape.rotation.x=Math.PI/2;
   return shape;
  },
  sphere(x,y,z,rx,ry,rz,color,config={}){
   const object=this.mesh(new THREE.SphereGeometry(1,24,18),color,[x,y,z],config);
   object.scale.set(rx,ry,rz);
   return object;
  },
  glow(){},
  material(color,metalness,lit,roughness){return new THREE.MeshStandardMaterial({color,metalness,roughness})}
 };
}
function electronicPart(parent,type,x,y,z,scale,options={}){
 const part=group(parent,x,y,z-scale*.34);
 part.scale.setScalar(scale);
 const spec={type,id:'part',x:0,y:0,...options};
 const points={
  led:{'part+':[-.55,0,.64],'part-':[.55,0,.64]},
  res:{parta:[-.95,0,.62],partb:[.95,0,.62]},
  battery:{'p+':[1.1,-.64,.84],'p-':[1.1,.64,.84]},
 }[type];
 const ports=Object.fromEntries(Object.entries(points).map(([id,p])=>[id,{p}]));
 buildRepairParts(asLab(part),{parts:[spec],ports},{lit:type==='led'?['part']:[]});
 if(type==='led'){
  part.userData.emitters=part.children.filter(child=>child.userData.glow);
  lightState(part,0);
 }
 return part;
}
function led(parent,x,y,z,color,scale=1){
 return electronicPart(parent,'led',x,y,z,scale,{col:color});
}
function lightState(part,on){
 for(const emitter of part.userData.emitters){
  emitter.material.emissiveIntensity=on?emitter.userData.glow:0;
  emitter.material.color.copy(emitter.userData.color).multiplyScalar(on?1:.47);
 }
}
function rounded(parent,x,y,z,w,d,h,r,color,options){
 return roundedBox(asLab(parent),[x,y,z],[w,d,h],r,color,options);
}
function jumperCurve(a,b,arch=.82){
 const lift=new THREE.Vector3(0,0,arch);
 return new THREE.CatmullRomCurve3([
  a.clone(),
  a.clone().lerp(b,.25).add(lift),
  a.clone().lerp(b,.76).add(lift),
  b.clone()
 ]);
}
function jumper(parent,a,b,color,arch=.82,wireId=null,cableHits=null){
 const path=jumperCurve(a,b,arch);
 const cable=mesh(parent,new THREE.TubeGeometry(path,28,.048,8,false),color,0,0,0,{roughness:.34});
 cable.castShadow=false;
 for(const point of [a,b])cylinder(parent,point.x,point.y,point.z-.11,.064,.18,'#203047');
 if(wireId&&cableHits){
  const hit=new THREE.Mesh(
   new THREE.TubeGeometry(path,20,.16,7,false),
   new THREE.MeshBasicMaterial({visible:false})
  );
  hit.userData={kind:'cable',wireId};
  parent.add(hit);
  cableHits.push(hit);
 }
 return cable;
}
function group(parent,x=0,y=0,z=0){
 const child=new THREE.Group();
 child.position.set(x,y,z);
 parent.add(child);
 return child;
}
function destroy(root){
 const geometry=new Set(),materials=new Set(),textures=new Set();
 root.traverse(object=>{
  if(object.geometry)geometry.add(object.geometry);
  if(object.material)materials.add(object.material);
  if(object.isInstancedMesh)object.dispose();
 });
 for(const material of materials){
  if(material.map)textures.add(material.map);
  material.dispose();
 }
 geometry.forEach(resource=>resource.dispose());
 textures.forEach(resource=>resource.dispose());
 root.clear();
}
function base(parent,w=11.3,d=6.1,color='#314b63'){
 box(parent,0,0,-.32,w+.16,d+.16,.22,'#142436');
 box(parent,0,0,-.1,w,d,.14,color);
 for(let x=-w/2+.35;x<w/2;x+=.5)box(parent,x,0,.043,.012,d-.42,.005,'#415b72');
 for(let y=-d/2+.36;y<d/2;y+=.5)box(parent,0,y,.044,w-.36,.012,.005,'#415b72');
 for(const x of [-w/2+.34,w/2-.34])for(const y of [-d/2+.32,d/2-.32]){
  cylinder(parent,x,y,.06,.08,.045,'#798d9b',{metalness:.55});
 }
}
function fastener(parent,x,y,z,r){
 cylinder(parent,x,y,z,r,.028,'#aebec8',{metalness:.58,roughness:.32});
 box(parent,x,y,z+.027,r*1.26,.025,.008,'#2b3b4c');
}
function buttonAssembly(unit,x,y,z){
 rounded(unit,x,y,z,.83,.68,.16,.04,'#263648');
 rounded(unit,x,y,z+.145,.70,.61,.16,.027,'#9eabb1',{metal:.62,roughness:.32});
 for(const sx of [-.49,.49])for(const sy of [-.21,.21]){
  box(unit,x+sx,y+sy,z+.015,.19,.062,.043,'#c0ced7',{metalness:.56});
 }
 cylinder(unit,x,y,z+.285,.244,.07,'#112a38');
 return cylinder(unit,x,y,z+.34,.182,.128,palette.amber,{roughness:.25});
}
function lightSensor(unit){
 const tip=group(unit,0,-.1,.14);
 for(const side of [-1,1])box(tip,side*.14,0,0,.06,.065,.30,'#bec7ca',{metalness:.55});
 cylinder(tip,0,0,.24,.294,.12,'#382c2b',{roughness:.55});
 cylinder(tip,0,0,.36,.26,.058,'#d6ae62',{roughness:.38});
 const trace=Array.from({length:15},(_,i)=>new THREE.Vector3(-.182+i*.026,i%2===0?.09:-.09,.425));
 mesh(tip,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trace),35,.014,6,false),'#a55e31',0,0,0,{roughness:.38});
 electronicPart(unit,'res',.32,.18,.19,.29,{bandColors:['#765039','#222329','#ce6651','#c99b46']});
}
function motorCan(parent,x,y,z,scale=1){
 const motor=group(parent,x,y,z);
 motor.scale.setScalar(scale);
 const axial=(at,width,r,color,options={})=>{
  const object=mesh(motor,new THREE.CylinderGeometry(r,r,width,28),color,0,at,.38,options);
  return object;
 };
 axial(0,.67,.35,'#aec0c9',{roughness:.28,metalness:.7});
 axial(.38,.14,.35,'#243747');
 axial(-.38,.14,.365,'#78909d',{metalness:.45});
 axial(-.53,.25,.075,'#d1d9e0',{roughness:.23,metalness:.78});
 for(const sign of [-1,1]){
  box(motor,sign*.22,.45,.34,.08,.18,.10,'#b4a278',{metalness:.55});
  box(motor,sign*.165,-.46,.31,.068,.012,.13,'#1a3445');
 }
 return motor;
}
function servoCase(parent,x,y,z,scale=1){
 const part=group(parent,x,y,z);
 part.scale.setScalar(scale);
 rounded(part,0,0,0,1.09,.70,.47,.055,'#245c9b',{clearcoat:.55});
 rounded(part,0,0,.44,1.10,.69,.14,.044,'#428dd2',{clearcoat:.52});
 for(const a of [-.67,.67]){
  rounded(part,a,0,.16,.33,.56,.087,.028,'#2f73b9');
  fastener(part,a,0,.247,.058);
 }
 cylinder(part,-.28,0,.56,.245,.115,'#397ab7');
 cylinder(part,-.28,0,.675,.107,.12,'#d6e2e0',{metalness:.50});
 const horn=cylinder(part,-.28,0,.791,.157,.042,'#e7edec');
 box(part,.01,0,.796,.58,.134,.047,'#dbe7e6');
 for(const a of [.03,.19]){
  cylinder(part,a,0,.843,.021,.006,'#607786');
 }
 return horn;
}
function specialtyPart(unit,part){
 if(['led','red','amber'].includes(part.kind)){
  const color=part.kind==='red'?palette.red:part.kind==='amber'?palette.amber:'#2adc9b';
  led(unit,-.23,-.13,.18,color,.52);
  electronicPart(unit,'res',.28,.19,.17,.35,{bandColors:['#b63d43','#b63d43','#7c4d38','#c99d40']});
 }else if(part.kind==='sonar'){
  sensorEyes(unit,0,-.04,.23,1.14);
 }else if(part.kind==='servo'){
  servoCase(unit,.02,-.08,.17,.78);
 }else if(part.kind==='button'){
  buttonAssembly(unit,0,-.08,.18);
 }else if(part.kind==='ldr'){
  lightSensor(unit);
 }else if(part.kind==='knob'){
  cylinder(unit,0,-.12,.17,.304,.14,'#81949d',{metalness:.63});
  cylinder(unit,0,-.12,.31,.232,.25,'#183043');
  box(unit,.087,-.12,.56,.17,.031,.018,palette.amber);
  for(let n=0;n<12;n++){
   const a=n*Math.PI/6;
   cylinder(unit,.228*Math.cos(a),-.12+.228*Math.sin(a),.33,.024,.197,'#2e4457');
  }
 }else if(part.kind==='pir'){
  globe(unit,0,-.1,.36,.291,.27,.24,'#d9e6d5',{roughness:.36});
  for(let n=0;n<8;n++){const a=n*Math.PI/4;globe(unit,.218*Math.cos(a),-.1+.205*Math.sin(a),.43,.052,.05,.06,'#c3d1c5')}
 }else if(part.kind==='buzzer'){
  cylinder(unit,0,-.12,.17,.285,.275,'#152738',{roughness:.55});
  cylinder(unit,0,-.12,.445,.067,.006,'#050e11');
  box(unit,-.128,-.16,.447,.084,.020,.006,'#a1aeb0');
  box(unit,-.128,-.16,.447,.020,.084,.006,'#a1aeb0');
 }else if(part.kind==='tmp'){
  for(const x of [-.14,0,.14])box(unit,x,-.12,.17,.04,.045,.27,'#c1c9c8',{metalness:.51});
  rounded(unit,0,-.12,.38,.36,.23,.38,.065,'#232732');
 }else if(part.kind==='motor'||part.kind==='fan'){
  motorCan(unit,0,-.10,.19,.87);
 }else{
  for(const x of [-.16,.16]){
   rounded(unit,x,-.15,.18,.28,.32,.21,.048,'#182d40');
   globe(unit,x,-.15,.386,.08,.08,.048,x<0?'#895977':'#bacfe2');
  }
 }
}
function circuitLayout(parent,project){
 const bench=group(parent);
 base(bench,13.1,6.46,'#314f68');
 const uno=buildUnoR3(parent,{x:-3.82,y:.11,z:.13,scale:.071});
 const pins=uno.pinAnchors;
 const breadboard=group(bench,1.68,-.37,.115);
 const boardPlastic=group(breadboard);
 boardPlastic.scale.set(.477,.55,1);
 buildBreadboard(asLab(boardPlastic));
 const connections={},terminalMeshes={},terminalHits=[],devices=[...project.inputs,...project.outputs];
 const cols=Math.min(3,devices.length);
 const hitMaterial=new THREE.MeshBasicMaterial({visible:false});
 const terminalHitGeo=new THREE.SphereGeometry(.26,12,8);
 devices.forEach((part,i)=>{
  const x=(i%cols-(cols-1)/2)*1.73,y=devices.length>3?(i<cols?-1.19:.96):-.14;
  const unit=group(breadboard,x,y,.343);
  const color=i<project.inputs.length?'#397993':'#4e7581';
  rounded(unit,0,0,0,1.39,1.15,.17,.034,color);
  for(const side of [-1,1]){
   fastener(unit,side*.59,-.42,.17,.053);
   box(unit,side*.62,0,.171,.02,.49,.01,'#90b3ad');
  }
  const specs=project.wiring.filter(wire=>wire.device===part.id);
  specs.forEach((wire,index)=>{
   const px=(index-(specs.length-1)/2)*.42;
   rounded(unit,px,.493,.17,.225,.215,.15,.025,'#142938');
   cylinder(unit,px,.493,.307,.065,.045,'#c8b67e',{metalness:.6});
   const worldPos=new THREE.Vector3(breadboard.position.x+x+px,breadboard.position.y+y+.493,.855);
   connections[wire.id]=worldPos;
   const ball=new THREE.Mesh(
    new THREE.SphereGeometry(.12,18,12),
    new THREE.MeshStandardMaterial({color:'#5bddf3',roughness:.32,metalness:.08,emissive:'#5bddf3',emissiveIntensity:.38})
   );
   ball.position.copy(worldPos);
   bench.add(ball);
   terminalMeshes[wire.id]=ball;
   const hit=new THREE.Mesh(terminalHitGeo,hitMaterial);
   hit.position.copy(worldPos);
   hit.userData={kind:'terminal',wireId:wire.id};
   bench.add(hit);
   terminalHits.push(hit);
   floatingBadge(bench,shortTerminal(wire),worldPos.x,worldPos.y+.24,worldPos.z+.36,wire.color,'#0e2236eb',specs.length>1?.92:1.04,.32);
  });
  specialtyPart(unit,part);
  label(unit,part.name,0,-.78,.62,palette.white,1.56,.24);
 });

 // Interactive 3D pin markers on the usable Arduino Uno R3 pins (D2..D13, A0..A3).
 const pinNodes={},pinHits=[];
 const pinSphereGeo=new THREE.SphereGeometry(.074,14,10);
 const pinHitGeo=new THREE.SphereGeometry(.165,10,8);
 const pinRingGeo=new THREE.TorusGeometry(.118,.024,8,20);
 const pinRings={};
 for(const pinId of USABLE_PINS){
  const anchor=pins[pinId];
  if(!anchor)continue;
  const mat=new THREE.MeshStandardMaterial({color:'#57c7dc',roughness:.34,metalness:.1,emissive:'#26798f',emissiveIntensity:.28});
  const dot=new THREE.Mesh(pinSphereGeo,mat);
  dot.position.set(anchor.x,anchor.y,anchor.z+.068);
  bench.add(dot);
  pinNodes[pinId]=dot;
  const ring=new THREE.Mesh(pinRingGeo,new THREE.MeshBasicMaterial({color:'#67ffd6',depthTest:false,toneMapped:false}));
  ring.position.set(anchor.x,anchor.y,anchor.z+.085);
  ring.visible=false;
  ring.renderOrder=7;
  bench.add(ring);
  pinRings[pinId]=ring;
  const hit=new THREE.Mesh(pinHitGeo,hitMaterial);
  hit.position.set(anchor.x,anchor.y,anchor.z+.05);
  hit.userData={kind:'pin',pin:pinId};
  bench.add(hit);
  pinHits.push(hit);
 }
 // Landmark pin labels along the digital & analog headers so students can locate pins immediately.
 for(const [pinId,dy] of [['D13',.44],['D10',.44],['D6',.44],['D2',.44],['A0',-.42],['A3',-.42]]){
  const anchor=pins[pinId];
  if(anchor)floatingBadge(bench,pinId,anchor.x,anchor.y+dy,anchor.z+.16,'#b7eff9','#0e2438e0',.66,.38);
 }
 const pinTooltip=makePinTooltip(bench);

 const powerRails=group(bench);
 jumper(powerRails,pins['5V'],new THREE.Vector3(-.35,-2.30,.52),'#c95868',.47);
 jumper(powerRails,pins.GND,new THREE.Vector3(-.80,-2.10,.52),'#313c50',.39);
 if(project.outputs.some(out=>out.kind==='fan'||out.kind==='motor')){
  electronicPart(bench,'battery',4.21,2.29,.16,.59);
  label(bench,'Motor beslemesi',4.18,2.41,1.55,palette.amber,2.08);
 }
 const wireGroup=group(bench);
 let cableHits=[];
 function connect(assignment){
  destroy(wireGroup);
  cableHits=[];
  for(const [index,wire] of project.wiring.entries()){
   const a=pins[assignment[wire.id]],b=connections[wire.id];
   if(!a||!b)continue;
   jumper(wireGroup,a,b,wire.color,1.0+index*.055,wire.id,cableHits);
  }
 }
 function updateStyles(assignment,interaction,hovered){
  const faulty=new Set(interaction.faultyIds||[]);
  const hintedPins=new Set(interaction.hintPins||[]);
  const usedPins=new Map();
  for(const wire of project.wiring){
   const pin=assignment[wire.id];
   if(pin)usedPins.set(pin,wire);
  }
  const pickingPin=interaction.mode==='connect'&&Boolean(interaction.selectedWire);
  for(const wire of project.wiring){
   const ball=terminalMeshes[wire.id];
   if(!ball)continue;
   const isSelected=interaction.selectedWire===wire.id;
   const isHovered=hovered?.kind==='terminal'&&hovered.wireId===wire.id;
   const isFaulty=faulty.has(wire.id);
   const isConnected=Boolean(assignment[wire.id]);
   const col=isSelected?'#ffd468':isFaulty?'#ff5b73':isConnected?wire.color:'#5bddf3';
   ball.material.color.set(col);
   ball.material.emissive.set(col);
   ball.material.emissiveIntensity=isSelected||isHovered?1.15:isFaulty?.95:isConnected?.35:.55;
   ball.scale.setScalar(isSelected?1.42:isHovered||isFaulty?1.24:1);
  }
  for(const pinId of USABLE_PINS){
   const dot=pinNodes[pinId],ring=pinRings[pinId];
   if(!dot)continue;
   const wire=usedPins.get(pinId);
   const isSelected=interaction.selectedPin===pinId;
   const isHovered=hovered?.kind==='pin'&&hovered.pin===pinId;
   const isHinted=hintedPins.has(pinId);
   const col=isSelected?'#ffd468':isHinted?'#67ffd6':wire?wire.color:pickingPin?'#7cecff':'#4aa2b8';
   dot.material.color.set(col);
   dot.material.emissive.set(col);
   dot.material.emissiveIntensity=isSelected||isHovered||isHinted?1.2:pickingPin?.65:.24;
   dot.scale.setScalar(isSelected||isHinted?1.5:isHovered?1.35:pickingPin?1.18:1);
   if(ring)ring.visible=isHinted||isSelected||isHovered;
  }
  if(hovered?.kind==='pin'&&pins[hovered.pin]){
   pinTooltip.show(hovered.pin,pins[hovered.pin],'#ffd468');
  }else if(interaction.selectedPin&&pins[interaction.selectedPin]){
   pinTooltip.show(interaction.selectedPin,pins[interaction.selectedPin],'#ffd468');
  }else if(interaction.hintPins?.length&&pins[interaction.hintPins[0]]){
   pinTooltip.show(interaction.hintPins[0],pins[interaction.hintPins[0]],'#67ffd6');
  }else{
   pinTooltip.hide();
  }
 }
 function pulse(now,assignment,interaction){
  const wave=.5+.5*Math.sin(now*.006);
  const faulty=new Set(interaction.faultyIds||[]);
  const hinted=new Set(interaction.hintPins||[]);
  let animated=false;
  for(const wire of project.wiring){
   const ball=terminalMeshes[wire.id];
   if(!ball)continue;
   if(interaction.selectedWire===wire.id)continue;
   if(!assignment[wire.id]||faulty.has(wire.id)){
    ball.scale.setScalar(1.06+wave*.26);
    ball.material.emissiveIntensity=.55+wave*.7;
    animated=true;
   }
  }
  for(const pinId of hinted){
   const ring=pinRings[pinId];
   if(!ring)continue;
   ring.scale.setScalar(1+wave*.38);
   animated=true;
  }
  return animated;
 }
 return {
  bench,uno,connect,connections,pins,terminalHits,pinHits,
  getCableHits:()=>cableHits,
  updateStyles,pulse
 };
}
function sensorEyes(parent,x,y,z,scale=1){
 const face=group(parent,x,y,z);
 face.scale.setScalar(scale);
 rounded(face,0,0,0,1.12,.233,.49,.043,'#23717c',{clearcoat:.26});
 for(const a of [-.291,.291]){
  const sleeve=mesh(face,new THREE.CylinderGeometry(.211,.211,.14,26),'#bdced2',a,-.167,.246,{metalness:.76,roughness:.26});
  sleeve.rotation.x=Math.PI/2;
  const rim=mesh(face,new THREE.TorusGeometry(.169,.035,9,30),'#9dafba',a,-.251,.245,{metalness:.69,roughness:.28});
  rim.rotation.x=Math.PI/2;
  globe(face,a,-.253,.245,.145,.028,.144,'#142633',{roughness:.48});
  for(const axis of [-.065,0,.065]){
   box(face,a+axis,-.281,.245,.012,.008,.213,'#6b8392');
   box(face,a,-.282,.245+axis,.209,.008,.011,'#687e8a');
  }
 }
 for(const side of [-1,1])fastener(face,side*.49,.049,.49,.063);
 for(let i=0;i<4;i++)box(face,-.223+i*.15,.085,-.045,.043,.127,.081,'#c3bc87',{metalness:.51});
 return face;
}
function deskSignal(parent){
 base(parent);
 const deck=group(parent,0,0,.13);
 deck.scale.set(.81,.61,.91);
 buildBreadboard(asLab(deck));
 const buttonBase=group(parent,-2.52,-.04,.44);
 buttonBase.scale.setScalar(1.70);
 const push=buttonAssembly(buttonBase,0,0,.03);
 const up=push.position.z;
 label(buttonBase,'Çağrı butonu',0,0,1.11,palette.amber,1.48);
 const bulb=led(parent,2.37,-.10,.43,'#16bd88',1.70);
 label(parent,'Çağrı LED’i',2.35,.08,2.84,palette.mint,2.3);
 electronicPart(parent,'res',.31,.49,.45,.77,{bandColors:['#b73b44','#b73b44','#71412e','#c99b38']});
 label(parent,'220 Ω',.30,.53,1.53,palette.white,1.1);
 jumper(parent,new THREE.Vector3(-1.7,.55,.52),new THREE.Vector3(-.47,.49,.72),'#f0ad69',.53);
 jumper(parent,new THREE.Vector3(1.01,.49,.72),new THREE.Vector3(1.46,-.10,.86),'#43b8bb',.35);
 return frame=>{
  const pressed=Number(frame.inputs.button)||0;
  push.position.z=up-.088*pressed;
  lightState(bulb,frame.outputs.led);
 };
}
function pathLamp(parent,scene){
 base(parent);
 const pavement=box(parent,0,0,.05,10.25,3.48,.11,'#647687');
 for(const x of [-4.15,-2.65,-1.15,.35,1.85,3.35,4.85]){
  box(parent,x,0,.17,.52,.048,.024,'#c8dbe2');
 }
 const lantern=group(parent,2.48,.65,.17);
 cylinder(lantern,0,0,0,.45,.18,'#738f9e');
 cylinder(lantern,0,0,.16,.09,2.5,palette.ink);
 box(lantern,-.35,0,2.5,.92,.52,.17,'#20344c');
 const bulb=led(lantern,-.53,0,2.38,'#ffe492',1.08);
 label(lantern,'LED',-.52,0,3.18,palette.amber,1.05);
 const sensor=group(parent,-2.62,.85,.16);
 box(sensor,0,0,0,1.73,1.19,.24,'#507384');
 const eye=globe(sensor,0,0,.56,.29,.25,.22,scene==='exhibit'?palette.teal:palette.amber);
 label(sensor,scene==='exhibit'?'PIR ve LDR':'LDR',0,0,1.45,palette.mint,1.8);
 const visitor=group(parent,-3.5,-.85,.16);
 if(scene==='exhibit'){
  cylinder(visitor,0,0,0,.30,.12,'#609d7c');
  cylinder(visitor,0,0,.13,.23,.82,'#499188');
  globe(visitor,0,0,1.18,.21,.21,.24,'#d9a272');
 }
 return frame=>{
  const bright=clamp((frame.inputs.light??500)/1023,0,1);
  eye.material.color.set(scene==='exhibit'&&frame.inputs.motion?palette.mint:palette.amber);
  pavement.material.color.set(new THREE.Color('#23334c').lerp(new THREE.Color('#8da2ad'),bright));
  visitor.position.x=frame.inputs.motion?-.72:-4.02;
  lightState(bulb,frame.outputs.led);
 };
}
function fanRoom(parent,scene){
 base(parent);
 const fan=group(parent,2.05,0,.07);
 box(fan,0,0,0,2.32,1.38,.28,'#597c8f');
 cylinder(fan,0,0,.26,.25,.85,'#2c4c57');
 const rotor=group(fan,0,-.39,1.73);
 rotor.rotation.x=Math.PI/2;
 const shell=mesh(fan,new THREE.TorusGeometry(1.14,.09,10,40),'#9db9c6',0,-.31,1.73,{metalness:.35});
 shell.rotation.x=Math.PI/2;
 const blades=group(rotor);
 for(let i=0;i<4;i++){
  const arm=group(blades);arm.rotation.z=i*Math.PI/2;
  const vane=globe(arm,0,.52,0,.22,.53,.074,'#72c4b7',{metalness:.26});
  vane.rotation.z=.29;
 }
 const cap=cylinder(rotor,0,0,0,.26,.12,'#173147');cap.rotation.x=0;
 const warning=led(fan,.81,.31,.28,palette.red,.57);
 motorCan(fan,0,.07,1.44,1.16);
 for(const a of Array.from({length:16},(_,i)=>i*Math.PI/8)){
  const x=Math.sin(a)*1.065,z=1.73+Math.cos(a)*1.065;
  const support=box(fan,x,-.42,z-.042,.057,.13,.084,'#547b8f',{metalness:.38});
  support.rotation.y=a;
 }
 label(fan,'DC fan',0,0,3.22,palette.mint,1.9);
 const input=group(parent,-2.57,0,.09);
 box(input,0,0,0,2.12,1.63,.28,'#547683');
 const pointer=group(input,0,0,.32);
 cylinder(pointer,0,0,0,.49,.31,'#1c354b');
 box(pointer,0,.28,.30,.068,.28,.035,palette.amber);
 label(input,scene==='greenhouse'?'TMP36 sıcaklık':'Potansiyometre',0,0,1.24,palette.amber,2.15);
 if(scene==='greenhouse'){
  for(const [x,y] of [[-4.4,1.85],[-1.05,1.85],[4.4,1.85]]){
   cylinder(parent,x,y,.07,.23,.42,'#b18269');
   for(const delta of [-.15,.16]){
    globe(parent,x+delta,y,.62,.18,.12,.25,'#59b47f');
   }
  }
  for(const x of [-4.5,4.5]){
   box(parent,x,2.25,.07,.09,.1,2.85,'#9bc3ba');
  }
  box(parent,0,2.25,2.82,9.0,.11,.10,'#9bc3ba');
 }
 return (frame,dt)=>{
  const power=frame.outputs.fan??0;
  blades.rotation.z-=dt*power*.063;
  pointer.rotation.z=lerp(-2.6,2.6,frame.inputs.knob!==undefined?frame.inputs.knob/1023:clamp(((frame.inputs.temperature??20)-10)/40,0,1));
  lightState(warning,frame.outputs.red);
 };
}
function carModel(parent,color){
 const car=group(parent,0,0,.06);
 box(car,0,0,.33,2.0,1.26,.36,color);
 box(car,-.19,0,.68,.90,1.06,.37,'#b8e2ed');
 box(car,.15,0,1.02,.64,1.02,.045,color);
 for(const x of [-.63,.65])for(const y of [-.63,.63]){
  const tire=mesh(car,new THREE.CylinderGeometry(.29,.29,.24,20),'#142432',x,y,.35);
  tire.rotation.x=Math.PI/2;
  const hub=mesh(car,new THREE.CylinderGeometry(.139,.139,.026,18),'#8dacc0',x,y+Math.sign(y)*.123,.35);
  hub.rotation.x=Math.PI/2;
 }
 return car;
}
function parkBay(parent){
 base(parent,11.3,6.1,'#425c6c');
 box(parent,0,0,.05,10.15,3.02,.10,'#293e55');
 for(const y of [-1.28,1.28])box(parent,0,y,.158,9.8,.05,.02,'#c1d5dc');
 for(const x of [-4,-2.8,-1.6,-.4,.8,2])box(parent,x,0,.158,.48,.045,.02,'#9eb4c2');
 box(parent,4.35,0,.14,.26,2.34,1.55,'#9aadc1');
 const sensor=sensorEyes(parent,4.16,0,.6);sensor.rotation.z=-Math.PI/2;
 const car=carModel(parent,'#478ba7');
 const stand=group(parent,3.95,-1.9,.1);
 box(stand,0,0,0,.67,.55,.12,'#7492a3');
 cylinder(stand,0,0,.11,.09,1.14,'#19364a');
 const red=led(stand,-.31,0,1.09,palette.red),amber=led(stand,.30,0,1.09,palette.amber);
 label(stand,'Park uyarısı',0,.12,2.04,palette.amber,2);
 return frame=>{
  car.position.x=lerp(1.78,-3.8,clamp((frame.inputs.distance??55)/110,0,1));
  lightState(red,frame.outputs.red);
  lightState(amber,frame.outputs.amber);
 };
}
function lidBox(parent){
 base(parent);
 const body=group(parent,.55,0,.06);
 box(body,0,0,0,3.55,2.7,.23,'#6b8c9a');
 for(const x of [-1.67,1.67])box(body,x,0,.22,.18,2.63,.97,'#af875e');
 for(const y of [-1.23,1.23])box(body,0,y,.22,3.52,.19,.97,'#b38c6a');
 box(body,0,0,.23,3.12,2.14,.05,'#2d4052');
 const hinge=group(body,0,1.27,1.28);
 box(hinge,0,-1.26,0,3.55,2.74,.18,'#c6a278');
 box(hinge,0,-2.14,.17,.64,.24,.15,'#80614c');
 for(const x of [-1.42,1.42])cylinder(hinge,x,.02,-.03,.11,.23,palette.steel);
 sensorEyes(body,0,-1.33,.54);
 servoCase(body,1.94,.81,.24,.90);
 label(body,'Servo kapak',0,.86,3.12,palette.mint,2.05);
 const object=box(parent,.55,-2.27,.05,.72,.64,.49,'#86a7cb');
 return frame=>{
  object.position.y=lerp(-1.73,-2.82,clamp((frame.inputs.distance??55)/75,0,1));
  hinge.rotation.x=-rad(frame.outputs.lid??0)*.89;
 };
}
function sorter(parent){
 base(parent);
 box(parent,-1.9,0,.05,5.9,1.53,.25,'#25445a');
 for(let x=-4.66;x<=.91;x+=.36)box(parent,x,0,.29,.29,1.43,.09,'#7592a3');
 for(const [y,color,name] of [[-1.04,'#8ba3b9','Açık paket'],[1.04,'#426277','Koyu paket']]){
  box(parent,3.42,y,.05,2.8,1.53,.18,color);
  for(const edge of [-.74,.74])box(parent,3.42,y+edge,.25,2.8,.08,.42,color);
  box(parent,4.80,y,.25,.09,1.52,.42,color);
  label(parent,name,3.47,y,1.53,palette.white,1.7);
 }
 const rotation=group(parent,.98,0,.41);
 cylinder(rotation,0,0,0,.30,.22,'#438fba');
 box(rotation,.85,0,.23,1.75,.14,.14,palette.amber);
 const parcel=box(parent,-2.2,0,.40,.84,.70,.52,'#c7a38a');
 label(parent,'Ayırıcı',.91,0,1.73,palette.amber,1.7);
 return frame=>{
  const angle=frame.outputs.sort??90,exists=frame.inputs.button;
  rotation.rotation.z=rad(angle-90)*.74;
  parcel.visible=Boolean(exists);
  parcel.material.color.set(frame.inputs.reflect>=500?'#e3c8a4':'#63485a');
  parcel.position.x=angle===90?-.75:3.15;
  parcel.position.y=angle===90?0:angle<90?-1.04:1.04;
 };
}
function rover(parent,scene){
 base(parent,11.7,6.35,'#879ca7');
 for(const [x,y,w,d,angle] of [[-3.6,-.70,3.65,.32,0],[-.66,-.48,2.3,.32,.18],
   [1.37,.03,1.91,.32,.35],[3.34,.40,2.28,.32,0],[4.48,1.35,2.1,.32,Math.PI/2]]){
  const tape=box(parent,x,y,.055,w,d,.017,'#101f30');tape.rotation.z=angle;
 }
 const robot=group(parent,-2.8,-.70,.05);
 rounded(robot,0,0,.37,1.92,1.22,.195,.076,'#293c4e',{clearcoat:.42});
 rounded(robot,-.08,0,.56,1.29,.87,.14,.039,'#217b79',{clearcoat:.36});
 rounded(robot,.13,0,.70,.42,.37,.14,.034,'#13333f');
 for(const x of [-.61,.59])for(const y of [-.42,.42])fastener(robot,x,y,.727,.062);
 electronicPart(robot,'battery',-.62,0,.67,.38);
 for(const index of [-1,1]){
  const wheel=mesh(robot,new THREE.CylinderGeometry(.38,.38,.21,22),'#123045',0,index*.65,.40,{roughness:.75});
  wheel.rotation.x=Math.PI/2;
  const mark=mesh(robot,new THREE.CylinderGeometry(.21,.21,.05,20),'#5da0b7',0,index*.774,.40,{metalness:.42,roughness:.32});
  mark.rotation.x=Math.PI/2;
  for(let i=0;i<18;i++){
   const arc=i*Math.PI/9;
   const tread=box(robot,Math.sin(arc)*.368,index*.65,.397+Math.cos(arc)*.368-.038,.101,.231,.059,'#16263a');
   tread.rotation.y=arc;
  }
  const pickup=group(robot,.84,index*.40,.19);
  box(pickup,0,0,0,.26,.22,.15,'#205a68');
  globe(pickup,0,0,.16,.034,.042,.029,palette.mint);
 }
 const alarm=led(robot,-.48,.28,.8,palette.red,.75);
 const eyes=sensorEyes(robot,.83,0,.57);eyes.rotation.z=Math.PI/2;
 const obstacle=box(parent,3.62,-.7,.07,.89,1.12,.85,'#ba8465');
 label(parent,'Siyah şerit',-2.45,-.7,.75,palette.white,1.8);
 label(robot,'Servis robotu',0,0,1.80,palette.mint,2.1);
 let heading=0,x=-2.8,y=-.70;
 return (frame,dt,reset)=>{
  if(reset){heading=0;x=-2.8;y=-.70}
  const left=frame.outputs.motorL??0,right=frame.outputs.motorR??0;
  heading=clamp(heading+((right-left)/255)*1.8*dt,-1.02,1.02);
  const speed=(left+right)/510*1.68*dt;
  x+=Math.cos(heading)*speed;
  y=clamp(y+Math.sin(heading)*speed,-2.35,2.4);
  if(x>4.66){heading=0;x=-3.28;y=-.70}
  robot.position.set(x,y,.05);
  robot.rotation.z=heading;
  lightState(alarm,frame.outputs.red);
  obstacle.visible=scene==='safe-rover'&&(frame.inputs.distance??250)<=80;
  const clearance=clamp((frame.inputs.distance??80)/25,.85,3.9);
  obstacle.position.x=Math.min(4.92,x+clearance+1.02);
  obstacle.position.y=y;
 };
}
const worldBuilders={
 signal:deskSignal,street:pathLamp,exhibit:pathLamp,fan:fanRoom,greenhouse:fanRoom,
 park:parkBay,lid:lidBox,sorter,rover,'safe-rover':rover
};

function create(canvas,project,callbacks={}){
 const {onInspect,onSelectTerminal,onSelectPin,onWire,onUnwire,onHover,onDragPreview}=callbacks;
 const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'low-power'});
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
 renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;
 renderer.shadowMap.enabled=true;
 renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 const scene=new THREE.Scene();
 scene.background=new THREE.Color('#11253a');
 const camera=new THREE.PerspectiveCamera(41,1,.10,80);
 camera.up.set(0,0,1);
 scene.add(new THREE.HemisphereLight('#eaf8ff','#526783',2.18));
 const light=new THREE.DirectionalLight('#fff0df',3.25);
 light.position.set(-4,-6,11);light.castShadow=true;
 light.shadow.mapSize.set(768,768);
 Object.assign(light.shadow.camera,{left:-8,right:8,top:7,bottom:-7,far:24});
 light.shadow.normalBias=.03;scene.add(light);
 const fill=new THREE.DirectionalLight('#b0dcff',1.2);fill.position.set(4,5,4);scene.add(fill);
 const room=new RoomEnvironment();
 const lighting=new THREE.PMREMGenerator(renderer);
 const reflections=lighting.fromScene(room,.035);
 room.dispose();lighting.dispose();
 scene.environmentIntensity=.65;
 scene.environmentRotation.x=Math.PI/2;
 const world=group(scene),circuit=group(scene);
 const animate=worldBuilders[project.scene](world,project.scene);
 const layout=circuitLayout(circuit,project);
 const {bench,uno,connect,connections,pins,terminalHits,pinHits,getCableHits,updateStyles,pulse}=layout;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const controls=new AbortController();
 const orbitStart={
  world:{azimuth:.56,elevation:.79,zoom:1},
  circuit:{azimuth:.22,elevation:.98,zoom:1.04},
  board:{azimuth:-.32,elevation:1.02,zoom:1.05}
 };
 const orbits=Object.fromEntries(Object.entries(orbitStart).map(([name,angle])=>[name,{...angle}]));
 const ray=new THREE.Raycaster(),mouse=new THREE.Vector2();
 const sceneTarget=new THREE.Vector3(0,0,.64);
 const direction=new THREE.Vector3(),cameraRight=new THREE.Vector3(),cameraUp=new THREE.Vector3();
 const offset=new THREE.Vector3();
 const depthScale=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
 let selected='circuit',drag=null,frame=null,loop=0,last=0,disposed=false;
 let assignment={},hovered=null;
 let interaction={mode:'connect',selectedWire:null,selectedPin:null,faultyIds:[],hintPins:[]};

 function cameraPosition(){
  const {azimuth,elevation,zoom}=orbits[selected];
  const pcb=selected==='board';
  const horizontal=(selected==='circuit'?15.5:13.8)/Math.max(.6,camera.aspect);
  const distance=selected==='circuit'?12.4:12.1;
  direction.set(Math.sin(azimuth)*Math.cos(elevation),
    -Math.cos(azimuth)*Math.cos(elevation),Math.sin(elevation));
  const focus=pcb?uno.target:sceneTarget;
  let radius=Math.max(distance,horizontal);
  if(pcb){
   cameraRight.crossVectors(camera.up,direction).normalize();
   cameraUp.crossVectors(direction,cameraRight);
   radius=0;
   for(const point of uno.outlinePoints){
    offset.copy(point).sub(focus);
    const height=Math.abs(offset.dot(cameraUp));
    const screenWidth=Math.abs(offset.dot(cameraRight))/camera.aspect;
    radius=Math.max(radius,offset.dot(direction)+Math.max(height,screenWidth)/(depthScale*.87));
   }
  }
  camera.position.copy(focus).addScaledVector(direction,radius/zoom);
  camera.lookAt(focus);
  camera.updateMatrixWorld();
 }
 function projectPoint(vec3){
  const p=vec3.clone().project(camera);
  return [(p.x+1)/2*canvas.clientWidth,(1-p.y)/2*canvas.clientHeight];
 }
 function render(){
  if(disposed||!canvas.clientWidth||!canvas.clientHeight)return;
  cameraPosition();renderer.render(scene,camera);
 }
 function resize(){
  if(disposed||!canvas.clientWidth||!canvas.clientHeight)return;
  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
  camera.aspect=canvas.clientWidth/canvas.clientHeight;
  camera.updateProjectionMatrix();
  render();
 }
 function active(){
  if(reduced)return false;
  if(selected==='world'){
   const out=frame?.outputs;
   return Boolean(out&&(out.fan>0||out.motorL>0||out.motorR>0));
  }
  if(selected==='circuit'){
   return Boolean(
    interaction.hintPins?.length||
    interaction.faultyIds?.length||
    project.wiring.some(w=>!assignment[w.id])
   );
  }
  return false;
 }
 function tick(now){
  loop=0;
  if(!active()||disposed)return;
  if(!last||now-last>=33){
   if(selected==='world'){
    animate(frame,last?Math.min(.075,(now-last)/1000):0,false);
   }else if(selected==='circuit'){
    pulse(now,assignment,interaction);
   }
   last=now;
   render();
  }
  loop=requestAnimationFrame(tick);
 }
 function wake(){
  if(!loop&&active()){last=0;loop=requestAnimationFrame(tick)}
 }
 function mode(name){
  selected=name;
  world.visible=name==='world';
  circuit.visible=name!=='world';
  bench.visible=name==='circuit';
  scene.environment=name==='world'?null:reflections.texture;
  renderer.toneMappingExposure=name==='world'?1.39:name==='board'?1.12:1.22;
  if(name==='world')onDragPreview?.(null);
  render();wake();
 }
 function inspect(id){
  const info=uno.inspect(id);
  onInspect?.(info);
  if(selected!=='world')render();
  return info;
 }
 function rayAtEvent(event){
  const rect=canvas.getBoundingClientRect();
  mouse.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
  ray.setFromCamera(mouse,camera);
  return [event.clientX-rect.left,event.clientY-rect.top];
 }
 function pickTarget(event,filter=null){
  rayAtEvent(event);
  if(selected==='world')return null;
  if(selected==='board'){
   const hit=ray.intersectObjects(uno.targets,false)[0]?.object;
   return hit?{kind:'pin',pin:hit.userData.pin}:null;
  }
  if(interaction.mode==='delete'){
   const cable=ray.intersectObjects(getCableHits(),false)[0]?.object;
   if(cable)return cable.userData;
   return null;
  }
  const pool=filter==='pin'?pinHits:filter==='terminal'?terminalHits:[...terminalHits,...pinHits];
  const hit=ray.intersectObjects(pool,false)[0]?.object;
  return hit?hit.userData:null;
 }
 function hoverKey(item){
  return item?item.kind+':'+(item.wireId??item.pin):'';
 }
 function powerIndicator(){
  const d13=project.wiring.find(wire=>assignment[wire.id]==='D13');
  uno.builtIn(d13&&Boolean(frame?.outputs[d13.device]));
 }
 function refreshStyles(){
  updateStyles(assignment,interaction,hovered);
  if(selected==='circuit')render();
 }

 const observer=new ResizeObserver(resize);
 observer.observe(canvas);
 const opts={signal:controls.signal};

 canvas.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0)return;
  const hit=pickTarget(event);
  const startWireDrag=selected==='circuit'&&interaction.mode==='connect'&&hit&&(hit.kind==='terminal'||hit.kind==='pin');
  drag={
   id:event.pointerId,x:event.clientX,y:event.clientY,distance:0,
   hit,wireDrag:startWireDrag
  };
  canvas.setPointerCapture(event.pointerId);
  if(!startWireDrag)canvas.classList.add('is-dragging');
 },opts);

 canvas.addEventListener('pointermove',event=>{
  if(!drag){
   const hit=pickTarget(event);
   if(hoverKey(hit)!==hoverKey(hovered)){
    hovered=hit;
    canvas.style.cursor=hit?'pointer':'grab';
    if(hit?.kind==='pin')onHover?.({kind:'pin',pin:hit.pin,info:uno.inspect(hit.pin)});
    else if(hit?.kind==='terminal')onHover?.({kind:'terminal',wireId:hit.wireId});
    else if(hit?.kind==='cable')onHover?.({kind:'cable',wireId:hit.wireId});
    else{uno.inspect(null);onHover?.(null)}
    refreshStyles();
   }
   return;
  }
  if(drag.id!==event.pointerId)return;
  const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
  drag.distance+=Math.abs(dx)+Math.abs(dy);
  if(drag.wireDrag){
   if(drag.distance<6)return;
   const pt=rayAtEvent(event);
   const anchor=drag.hit.kind==='terminal'?connections[drag.hit.wireId]:pins[drag.hit.pin];
   const want=drag.hit.kind==='terminal'?'pin':'terminal';
   const over=pickTarget(event,want);
   const targetPos=over?(over.kind==='terminal'?connections[over.wireId]:pins[over.pin]):null;
   const wireSpec=drag.hit.kind==='terminal'?project.wiring.find(w=>w.id===drag.hit.wireId):null;
   onDragPreview?.({
    from:projectPoint(anchor),
    to:targetPos?projectPoint(targetPos):pt,
    snapped:Boolean(targetPos),
    color:wireSpec?.color||'#67ffd6'
   });
   return;
  }
  if(drag.distance<3)return;
  const orbit=orbits[selected];
  orbit.azimuth+=dx*.009;
  orbit.elevation=clamp(orbit.elevation+dy*.006,selected==='board'?-.96:.32,1.561);
  drag.x=event.clientX;drag.y=event.clientY;render();
 },opts);

 const release=event=>{
  if(!drag||drag.id!==event.pointerId)return;
  const current=drag;
  drag=null;
  canvas.classList.remove('is-dragging');
  onDragPreview?.(null);
  if(event.type!=='pointerup')return;
  if(current.wireDrag&&current.distance>=6){
   const want=current.hit.kind==='terminal'?'pin':'terminal';
   const drop=pickTarget(event,want);
   if(drop){
    const wireId=current.hit.kind==='terminal'?current.hit.wireId:drop.wireId;
    const pinId=current.hit.kind==='pin'?current.hit.pin:drop.pin;
    onWire?.(wireId,pinId);
   }
   return;
  }
  if(current.distance<6){
   const hit=pickTarget(event);
   if(selected==='board'){
    inspect(hit?.pin??null);
    return;
   }
   if(selected==='circuit'&&hit){
    if(hit.kind==='cable')onUnwire?.(hit.wireId);
    else if(hit.kind==='terminal')onSelectTerminal?.(hit.wireId);
    else if(hit.kind==='pin')onSelectPin?.(hit.pin);
   }
  }
 };
 for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,release,opts);
 canvas.addEventListener('pointerleave',()=>{
  if(!drag&&hovered){hovered=null;canvas.style.cursor='grab';uno.inspect(null);onHover?.(null);refreshStyles()}
 },opts);
 canvas.addEventListener('wheel',event=>{
  event.preventDefault();
  const orbit=orbits[selected];
  orbit.zoom=clamp(orbit.zoom*(event.deltaY<0?1.09:.92),.67,selected==='board'?1.9:1.65);
  render();
 },{...opts,passive:false});

 mode('circuit');resize();
 return {
  mode,inspect,
  view(preset){
   if(preset==='world'){mode('world');return}
   if(preset==='board'){mode('board');return}
   mode('circuit');
   if(preset==='top'){orbits.circuit={azimuth:0,elevation:1.54,zoom:1.12}}
   else{orbits.circuit={...orbitStart.circuit}}
   render();
  },
  zoomBy(factor){
   const orbit=orbits[selected];
   orbit.zoom=clamp(orbit.zoom*factor,.67,selected==='board'?1.9:1.65);
   render();
  },
  wire(newPins){
   assignment={...newPins};
   connect(assignment);
   powerIndicator();
   updateStyles(assignment,interaction,hovered);
   if(selected!=='world'){render();wake()}
  },
  setInteraction(next){
   interaction={...interaction,...next};
   updateStyles(assignment,interaction,hovered);
   if(selected!=='world'){render();wake()}
  },
  frame(value,reset){
   frame=value;
   animate(value,0,reset);powerIndicator();render();wake();
  },
  center(){Object.assign(orbits[selected],orbitStart[selected]);render()},
  top(){orbits[selected]={azimuth:0,elevation:1.54,zoom:selected==='board'?1.12:1.12};render()},
  dispose(){
   disposed=true;cancelAnimationFrame(loop);observer.disconnect();controls.abort();
   onDragPreview?.(null);
   destroy(world);destroy(circuit);reflections.dispose();renderer.dispose();renderer.forceContextLoss();
  }
 };
}

window.Robotics3D={create};
window.dispatchEvent(new Event('robotics-3d-ready'));
