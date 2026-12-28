import * as THREE from '/vendor/three.module.js';
import {RoomEnvironment} from '/vendor/RoomEnvironment.js';
import {buildBreadboard, buildRepairParts, roundedBox} from './repair-models.js';
import {buildUnoR3} from './uno-model.js';
import {createFxSystem} from './fx-3d.js';

const palette={
 ink:'#142d43',steel:'#a8bccd',white:'#eaf7fc',teal:'#1b938e',
 mint:'#72f4cd',amber:'#ffbc67',blue:'#62bbfe',red:'#ff6578',road:'#354b60'
};
const USABLE_PINS=[
 'D2','D3','D4','D5','D6','D7','D8','D9','D10','D11','D12','D13',
 'A0','A1','A2','A3'
];
const rad=degrees=>degrees*Math.PI/180;
const lerp=(a,b,p)=>a+(b-a)*p;
const damp=(a,b,lambda,dt)=>lerp(a,b,1-Math.exp(-lambda*Math.max(dt,.001)));
const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));

function createStudioBackdrop(){
 const canvas=document.createElement('canvas');
 canvas.width=1024;canvas.height=512;
 const ctx=canvas.getContext('2d');
 const grad=ctx.createRadialGradient(512,210,30,512,270,640);
 grad.addColorStop(0,'#1b3652');
 grad.addColorStop(.52,'#112438');
 grad.addColorStop(1,'#091423');
 ctx.fillStyle=grad;
 ctx.fillRect(0,0,1024,512);
 const tex=new THREE.CanvasTexture(canvas);
 tex.colorSpace=THREE.SRGBColorSpace;
 return tex;
}

function createGlowTexture(){
 const canvas=document.createElement('canvas');
 canvas.width=128;canvas.height=128;
 const ctx=canvas.getContext('2d');
 const g=ctx.createRadialGradient(64,64,2,64,64,62);
 g.addColorStop(0,'rgba(255,255,255,1)');
 g.addColorStop(.25,'rgba(255,255,255,0.72)');
 g.addColorStop(.55,'rgba(255,255,255,0.22)');
 g.addColorStop(1,'rgba(255,255,255,0)');
 ctx.fillStyle=g;
 ctx.fillRect(0,0,128,128);
 const tex=new THREE.CanvasTexture(canvas);
 tex.colorSpace=THREE.SRGBColorSpace;
 return tex;
}

function createEsdMatTexture(baseHex='#244056'){
 const canvas=document.createElement('canvas');
 canvas.width=1024;canvas.height=512;
 const ctx=canvas.getContext('2d');
 const baseCol=new THREE.Color(baseHex);
 const darkCol=baseCol.clone().multiplyScalar(.78);
 const grad=ctx.createLinearGradient(0,0,1024,512);
 grad.addColorStop(0,'#'+baseCol.getHexString());
 grad.addColorStop(1,'#'+darkCol.getHexString());
 ctx.fillStyle=grad;
 ctx.fillRect(0,0,1024,512);

 // Subtle matte ESD surface grain
 ctx.fillStyle='rgba(255,255,255,0.018)';
 for(let i=0;i<1600;i++){
  const gx=(i*197)%1024, gy=(i*313)%512;
  ctx.fillRect(gx,gy,2,2);
 }

 // Outer technical border
 ctx.strokeStyle='rgba(146,216,232,0.34)';
 ctx.lineWidth=2.5;
 ctx.strokeRect(26,24,972,464);

 // Sub-grid (minor)
 ctx.strokeStyle='rgba(155,214,232,0.085)';
 ctx.lineWidth=1;
 for(let x=52;x<980;x+=24){ctx.beginPath();ctx.moveTo(x,26);ctx.lineTo(x,486);ctx.stroke()}
 for(let y=48;y<486;y+=24){ctx.beginPath();ctx.moveTo(28,y);ctx.lineTo(996,y);ctx.stroke()}

 // Major centimeter grid
 ctx.strokeStyle='rgba(155,222,238,0.20)';
 ctx.lineWidth=1.4;
 for(let x=52;x<980;x+=96){ctx.beginPath();ctx.moveTo(x,26);ctx.lineTo(x,486);ctx.stroke()}
 for(let y=48;y<486;y+=96){ctx.beginPath();ctx.moveTo(28,y);ctx.lineTo(996,y);ctx.stroke()}

 // Ruler ticks along bottom edge
 ctx.strokeStyle='rgba(165,232,240,0.42)';
 ctx.fillStyle='rgba(170,228,236,0.52)';
 ctx.font='600 11px ui-monospace, monospace';
 ctx.textAlign='center';
 for(let idx=0,x=52;x<=964;x+=48,idx++){
  const tall=idx%2===0;
  ctx.beginPath();ctx.moveTo(x,486);ctx.lineTo(x,tall?472:479);ctx.stroke();
  if(tall&&idx>0&&idx<19)ctx.fillText(String(idx/2),x,468);
 }

 // Corner fiducial crosshairs
 ctx.strokeStyle='rgba(116,242,208,0.45)';
 ctx.lineWidth=1.8;
 for(const [cx,cy] of [[44,42],[980,42],[44,470],[980,470]]){
  ctx.beginPath();ctx.moveTo(cx-7,cy);ctx.lineTo(cx+7,cy);ctx.moveTo(cx,cy-7);ctx.lineTo(cx,cy+7);ctx.stroke();
 }

 // Watermark
 ctx.fillStyle='rgba(148,234,218,0.26)';
 ctx.font='700 13px system-ui, sans-serif';
 ctx.textAlign='left';
 ctx.fillText('ROBOLAB · ESD SAFE 3B ATÖLYE',42,46);

 const tex=new THREE.CanvasTexture(canvas);
 tex.colorSpace=THREE.SRGBColorSpace;
 tex.anisotropy=4;
 return tex;
}

function mesh(parent,geometry,color,x,y,z,options={}){
 const material=options.clearcoat
  ?new THREE.MeshPhysicalMaterial({color,roughness:.44,...options})
  :new THREE.MeshStandardMaterial({color,roughness:.52,...options});
 const object=new THREE.Mesh(geometry,material);
 object.position.set(x,y,z);
 object.castShadow=options.castShadow??true;
 object.receiveShadow=options.receiveShadow??true;
 parent.add(object);
 return object;
}
function box(parent,x,y,z,w,d,h,color,options){
 return mesh(parent,new THREE.BoxGeometry(w,d,h),color,x,y,z+h/2,options);
}
function cylinder(parent,x,y,z,r,h,color,options){
 const object=mesh(parent,new THREE.CylinderGeometry(r,r,h,28),color,x,y,z+h/2,options);
 object.rotation.x=Math.PI/2;
 return object;
}
function globe(parent,x,y,z,rx,ry,rz,color,options){
 const object=mesh(parent,new THREE.SphereGeometry(1,22,16),color,x,y,z,options);
 object.scale.set(rx,ry,rz);
 return object;
}
function label(parent,text,x,y,z,color='#e8f8ff',width=1.9,heightScale=.229){
 const canvas=document.createElement('canvas');
 canvas.width=448;canvas.height=96;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='rgba(12,28,44,0.90)';
 ctx.beginPath();ctx.roundRect(6,8,436,80,20);ctx.fill();
 ctx.strokeStyle='rgba(124,218,234,0.34)';ctx.lineWidth=3;ctx.stroke();
 ctx.font='700 38px system-ui, -apple-system, sans-serif';ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(text,224,49,404);
 const texture=new THREE.CanvasTexture(canvas);
 texture.colorSpace=THREE.SRGBColorSpace;
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:false,toneMapped:false}));
 sprite.scale.set(width,width*heightScale,1);sprite.position.set(x,y,z);sprite.renderOrder=6;
 parent.add(sprite);
 return sprite;
}
function floatingBadge(parent,text,x,y,z,color='#e8f8ff',bg='rgba(11,26,42,0.94)',width=1.0,heightScale=.34){
 const canvas=document.createElement('canvas');
 canvas.width=280;canvas.height=92;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle=bg;
 ctx.beginPath();ctx.roundRect(6,8,268,76,20);ctx.fill();
 ctx.strokeStyle=color;ctx.lineWidth=4.5;ctx.stroke();
 ctx.font='800 42px system-ui, -apple-system, sans-serif';ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(text,140,47,242);
 const texture=new THREE.CanvasTexture(canvas);
 texture.colorSpace=THREE.SRGBColorSpace;
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:false,toneMapped:false}));
 sprite.scale.set(width,width*heightScale,1);sprite.position.set(x,y,z);sprite.renderOrder=9;
 parent.add(sprite);
 return sprite;
}
function makePinTooltip(parent){
 const canvas=document.createElement('canvas');
 canvas.width=240;canvas.height=88;
 const ctx=canvas.getContext('2d');
 const texture=new THREE.CanvasTexture(canvas);
 texture.colorSpace=THREE.SRGBColorSpace;
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:false,toneMapped:false}));
 sprite.scale.set(.98,.36,1);
 sprite.renderOrder=12;
 sprite.visible=false;
 parent.add(sprite);
 let lastKey='';
 return {
  show(text,pos,accent='#7ef7d6'){
   if(!text||!pos){sprite.visible=false;return}
   const key=text+'|'+accent;
   if(key!==lastKey){
    lastKey=key;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='rgba(9,24,39,0.96)';
    ctx.beginPath();ctx.roundRect(6,8,228,72,18);ctx.fill();
    ctx.strokeStyle=accent;ctx.lineWidth=5;ctx.stroke();
    ctx.font='800 42px system-ui, sans-serif';ctx.fillStyle='#f4fdff';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(text,120,45,204);
    texture.needsUpdate=true;
   }
   sprite.position.set(pos.x,pos.y,pos.z+.48);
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
  metalness:cfg.metal??.06,roughness:cfg.roughness??.48,
  emissiveIntensity:cfg.lit?(cfg.emissiveIntensity??2.1):0,transparent:(cfg.opacity??1)<1,
  opacity:cfg.opacity??1
 });
 return {
  content:parent,
  mesh(geometry,color,position,config={}){
   const style={color,...options(config),emissive:config.lit?color:'#000000'};
   const material=config.clearcoat
    ?new THREE.MeshPhysicalMaterial({...style,clearcoat:config.clearcoat,clearcoatRoughness:config.clearcoatRoughness??.26})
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
   const shape=this.mesh(new THREE.CylinderGeometry(r,r,h,30),color,[x,y,z+h/2],config);
   shape.rotation.x=Math.PI/2;
   return shape;
  },
  sphere(x,y,z,rx,ry,rz,color,config={}){
   const object=this.mesh(new THREE.SphereGeometry(1,26,20),color,[x,y,z],config);
   object.scale.set(rx,ry,rz);
   return object;
  },
  glow(){},
  material(color,metalness,lit,roughness){return new THREE.MeshStandardMaterial({color,metalness,roughness})}
 };
}

let sharedGlowTexture=null;
function getGlowTexture(){
 if(!sharedGlowTexture)sharedGlowTexture=createGlowTexture();
 return sharedGlowTexture;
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
  const ledColor=options.col||'#64efce';
  // Volumetric soft halo sprite
  const halo=new THREE.Sprite(new THREE.SpriteMaterial({
   map:getGlowTexture(),color:ledColor,transparent:true,opacity:0,
   blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false
  }));
  halo.position.set(0,0,1.25);
  halo.scale.set(1.55,1.55,1);
  halo.renderOrder=5;
  part.add(halo);
  part.userData.halo=halo;
  if(options.realLight){
   const pLight=new THREE.PointLight(ledColor,0,options.lightRange||4.8,1.7);
   pLight.position.set(0,0,1.35);
   part.add(pLight);
   part.userData.pointLight=pLight;
   part.userData.lightPower=options.lightPower||3.2;
  }
  lightState(part,0);
 }
 return part;
}
function led(parent,x,y,z,color,scale=1,extra={}){
 return electronicPart(parent,'led',x,y,z,scale,{col:color,...extra});
}
function lightState(part,on){
 const active=Boolean(on);
 for(const emitter of part.userData.emitters||[]){
  emitter.material.emissiveIntensity=active?emitter.userData.glow*1.25:0;
  emitter.material.color.copy(emitter.userData.color).multiplyScalar(active?1.06:.42);
 }
 if(part.userData.halo){
  part.userData.halo.material.opacity=active?.72:0;
 }
 if(part.userData.pointLight){
  part.userData.pointLight.intensity=active?(part.userData.lightPower||3.2):0;
 }
}
function rounded(parent,x,y,z,w,d,h,r,color,options){
 return roundedBox(asLab(parent),[x,y,z],[w,d,h],r,color,options);
}
function jumperCurve(a,b,arch=.82){
 const lift=new THREE.Vector3(0,0,arch);
 const midLift=new THREE.Vector3(0,0,arch*1.08);
 return new THREE.CatmullRomCurve3([
  new THREE.Vector3(a.x,a.y,a.z+.06),
  a.clone().lerp(b,.22).add(lift),
  a.clone().lerp(b,.50).add(midLift),
  a.clone().lerp(b,.78).add(lift),
  new THREE.Vector3(b.x,b.y,b.z+.06)
 ]);
}
function dupontPlug(parent,point,color){
 // Gold pin tip inside header + matte black square DuPont housing + colored strain relief
 cylinder(parent,point.x,point.y,point.z-.13,.026,.12,'#e2c16b',{metalness:.88,roughness:.24,castShadow:false});
 box(parent,point.x,point.y,point.z-.06,.115,.115,.22,'#192332',{roughness:.46,metalness:.14});
 cylinder(parent,point.x,point.y,point.z+.15,.058,.085,color,{roughness:.36,clearcoat:.3});
}
function jumper(parent,a,b,color,arch=.82,wireId=null,cableHits=null){
 const path=jumperCurve(a,b,arch);
 const cableMat=new THREE.MeshPhysicalMaterial({
  color,roughness:.30,metalness:.06,clearcoat:.42,clearcoatRoughness:.25
 });
 const cable=new THREE.Mesh(new THREE.TubeGeometry(path,40,.050,12,false),cableMat);
 cable.castShadow=true;
 cable.receiveShadow=true;
 parent.add(cable);
 dupontPlug(parent,a,color);
 dupontPlug(parent,b,color);
 if(wireId&&cableHits){
  const hit=new THREE.Mesh(
   new THREE.TubeGeometry(path,22,.165,8,false),
   new THREE.MeshBasicMaterial({visible:false})
  );
  hit.userData={kind:'cable',wireId};
  parent.add(hit);
  cableHits.push(hit);
 }
 return {cable,path};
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
  if(material.map&&material.map!==sharedGlowTexture)textures.add(material.map);
  material.dispose();
 }
 geometry.forEach(resource=>resource.dispose());
 textures.forEach(resource=>resource.dispose());
 root.clear();
}
function base(parent,w=11.3,d=6.1,color='#264359'){
 // Anodized aluminum outer tray with beveled rubberized feet & textured ESD mat top
 rounded(parent,0,0,-.34,w+.30,d+.30,.26,.10,'#111e2e',{metal:.42,roughness:.44});
 rounded(parent,0,0,-.10,w+.08,d+.08,.12,.045,'#22374b',{metal:.55,roughness:.35});
 const matTex=createEsdMatTexture(color);
 const matTop=new THREE.Mesh(
  new THREE.BoxGeometry(w,d,.05),
  new THREE.MeshStandardMaterial({map:matTex,roughness:.76,metalness:.04})
 );
 matTop.position.set(0,0,.025);
 matTop.receiveShadow=true;
 matTop.castShadow=false;
 parent.add(matTop);
 // Brushed steel corner standoffs
 for(const x of [-w/2+.36,w/2-.36])for(const y of [-d/2+.34,d/2-.34]){
  cylinder(parent,x,y,.05,.09,.042,'#a4b7c6',{metalness:.75,roughness:.26});
  box(parent,x,y,.092,.11,.02,.008,'#2c3d4f');
 }
}
function fastener(parent,x,y,z,r){
 cylinder(parent,x,y,z,r,.028,'#bccbd6',{metalness:.72,roughness:.26});
 box(parent,x,y,z+.027,r*1.26,.025,.008,'#2b3b4c');
}
function buttonAssembly(unit,x,y,z){
 rounded(unit,x,y,z,.83,.68,.16,.04,'#263648');
 rounded(unit,x,y,z+.145,.70,.61,.16,.027,'#aebbc2',{metal:.72,roughness:.26});
 for(const sx of [-.49,.49])for(const sy of [-.21,.21]){
  box(unit,x+sx,y+sy,z+.015,.19,.062,.043,'#d0dce4',{metalness:.68,roughness:.25});
 }
 cylinder(unit,x,y,z+.285,.244,.07,'#112a38');
 return cylinder(unit,x,y,z+.34,.182,.128,palette.amber,{roughness:.22,clearcoat:.55});
}
function lightSensor(unit){
 const tip=group(unit,0,-.1,.14);
 for(const side of [-1,1])box(tip,side*.14,0,0,.06,.065,.30,'#cdd5d8',{metalness:.72,roughness:.24});
 cylinder(tip,0,0,.24,.294,.12,'#3a2d2b',{roughness:.48});
 cylinder(tip,0,0,.36,.26,.058,'#e2b969',{roughness:.30,clearcoat:.45});
 const trace=Array.from({length:15},(_,i)=>new THREE.Vector3(-.182+i*.026,i%2===0?.09:-.09,.425));
 mesh(tip,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trace),35,.014,6,false),'#b46130',0,0,0,{roughness:.32});
 electronicPart(unit,'res',.32,.18,.19,.29,{bandColors:['#765039','#222329','#ce6651','#c99b46']});
}
function motorCan(parent,x,y,z,scale=1){
 const motor=group(parent,x,y,z);
 motor.scale.setScalar(scale);
 const axial=(at,width,r,color,options={})=>{
  return mesh(motor,new THREE.CylinderGeometry(r,r,width,32),color,0,at,.38,options);
 };
 axial(0,.67,.35,'#bcccd5',{roughness:.22,metalness:.82});
 axial(.38,.14,.35,'#243747',{roughness:.48});
 axial(-.38,.14,.365,'#89a0ae',{metalness:.62,roughness:.28});
 axial(-.53,.25,.075,'#e2eaf0',{roughness:.18,metalness:.88});
 for(const sign of [-1,1]){
  box(motor,sign*.22,.45,.34,.08,.18,.10,'#d0b67a',{metalness:.72,roughness:.28});
  box(motor,sign*.165,-.46,.31,.068,.012,.13,'#1a3445');
 }
 return motor;
}
function servoCase(parent,x,y,z,scale=1){
 const part=group(parent,x,y,z);
 part.scale.setScalar(scale);
 rounded(part,0,0,0,1.09,.70,.47,.055,'#1f5c9e',{clearcoat:.72,roughness:.28});
 rounded(part,0,0,.44,1.10,.69,.14,.044,'#3c8dd9',{clearcoat:.68,roughness:.26});
 for(const a of [-.67,.67]){
  rounded(part,a,0,.16,.33,.56,.087,.028,'#2c72ba',{clearcoat:.5});
  fastener(part,a,0,.247,.058);
 }
 cylinder(part,-.28,0,.56,.245,.115,'#377cbe');
 cylinder(part,-.28,0,.675,.107,.12,'#dce7e6',{metalness:.68,roughness:.24});
 const horn=cylinder(part,-.28,0,.791,.157,.042,'#eef4f4',{roughness:.30,clearcoat:.35});
 box(part,.01,0,.796,.58,.134,.047,'#e4eeed',{roughness:.32});
 for(const a of [.03,.19]){
  cylinder(part,a,0,.843,.021,.006,'#607786');
 }
 return horn;
}
function makeSonarWaves(parent,x,y,z,dirX=0,dirY=-1){
 const holder=group(parent,x,y,z);
 const rings=[];
 for(let i=0;i<3;i++){
  const r=new THREE.Mesh(
   new THREE.RingGeometry(.14,.20,28),
   new THREE.MeshBasicMaterial({
    color:'#64f0ff',transparent:true,opacity:0,side:THREE.DoubleSide,
    blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false
   })
  );
  if(Math.abs(dirX)>Math.abs(dirY)){
   r.rotation.y=Math.PI/2;
  }else{
   r.rotation.x=Math.PI/2;
  }
  holder.add(r);
  rings.push(r);
 }
 return (now,active,maxDist=1.5)=>{
  for(let i=0;i<rings.length;i++){
   const ring=rings[i];
   if(!active){ring.visible=false;continue}
   ring.visible=true;
   const phase=((now*.0012+i/rings.length)%1);
   const dist=.18+phase*maxDist;
   ring.position.set(dirX*dist,dirY*dist,0);
   ring.scale.setScalar(.8+phase*2.4);
   ring.material.opacity=Math.sin(phase*Math.PI)*.55;
  }
 };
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
  cylinder(unit,0,-.12,.17,.304,.14,'#93a8b3',{metalness:.75,roughness:.24});
  cylinder(unit,0,-.12,.31,.232,.25,'#183043',{roughness:.36,clearcoat:.4});
  box(unit,.087,-.12,.56,.17,.031,.018,palette.amber);
  for(let n=0;n<12;n++){
   const a=n*Math.PI/6;
   cylinder(unit,.228*Math.cos(a),-.12+.228*Math.sin(a),.33,.024,.197,'#344f66');
  }
 }else if(part.kind==='pir'){
  globe(unit,0,-.1,.36,.291,.27,.24,'#e4efe0',{roughness:.28,clearcoat:.42});
  for(let n=0;n<8;n++){const a=n*Math.PI/4;globe(unit,.218*Math.cos(a),-.1+.205*Math.sin(a),.43,.052,.05,.06,'#cfdcd0')}
 }else if(part.kind==='buzzer'){
  cylinder(unit,0,-.12,.17,.285,.275,'#152738',{roughness:.44,clearcoat:.28});
  cylinder(unit,0,-.12,.445,.067,.006,'#050e11');
  box(unit,-.128,-.16,.447,.084,.020,.006,'#b9c7ca');
  box(unit,-.128,-.16,.447,.020,.084,.006,'#b9c7ca');
 }else if(part.kind==='tmp'){
  for(const x of [-.14,0,.14])box(unit,x,-.12,.17,.04,.045,.27,'#d0d8d8',{metalness:.72,roughness:.22});
  rounded(unit,0,-.12,.38,.36,.23,.38,.065,'#232732',{roughness:.42});
 }else if(part.kind==='motor'||part.kind==='fan'){
  motorCan(unit,0,-.10,.19,.87);
 }else{
  for(const x of [-.16,.16]){
   rounded(unit,x,-.15,.18,.28,.32,.21,.048,'#182d40',{clearcoat:.3});
   globe(unit,x,-.15,.386,.08,.08,.048,x<0?'#9d5b86':'#cde3f6',{clearcoat:.6});
  }
 }
}
function circuitLayout(parent,project){
 const bench=group(parent);
 base(bench,13.1,6.46,'#244359');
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
  const color=i<project.inputs.length?'#2d6e8c':'#3c6b7a';
  rounded(unit,0,0,0,1.39,1.15,.17,.042,color,{clearcoat:.38,roughness:.36});
  for(const side of [-1,1]){
   fastener(unit,side*.59,-.42,.17,.053);
   box(unit,side*.62,0,.171,.02,.49,.01,'#9cc7be');
   // Corner gold solder test pads
   cylinder(unit,side*.59,.42,.17,.044,.016,'#e2c16b',{metalness:.85,roughness:.22,castShadow:false});
  }
  // Tiny SMD status LED on each breakout PCB
  const statusCol=i<project.inputs.length?'#64efce':'#ffcb69';
  box(unit,-.52,.36,.175,.10,.06,.035,statusCol,{emissive:statusCol,emissiveIntensity:1.15,castShadow:false});
  const specs=project.wiring.filter(wire=>wire.device===part.id);
  specs.forEach((wire,index)=>{
   const px=(index-(specs.length-1)/2)*.42;
   rounded(unit,px,.493,.17,.225,.215,.15,.025,'#142938');
   cylinder(unit,px,.493,.307,.065,.045,'#dfc67b',{metalness:.78,roughness:.24});
   const worldPos=new THREE.Vector3(breadboard.position.x+x+px,breadboard.position.y+y+.493,.855);
   connections[wire.id]=worldPos;
   const ball=new THREE.Mesh(
    new THREE.SphereGeometry(.12,20,14),
    new THREE.MeshStandardMaterial({color:'#5bddf3',roughness:.24,metalness:.14,emissive:'#5bddf3',emissiveIntensity:.42})
   );
   ball.position.copy(worldPos);
   bench.add(ball);
   terminalMeshes[wire.id]=ball;
   const hit=new THREE.Mesh(terminalHitGeo,hitMaterial);
   hit.position.copy(worldPos);
   hit.userData={kind:'terminal',wireId:wire.id};
   bench.add(hit);
   terminalHits.push(hit);
   floatingBadge(bench,shortTerminal(wire),worldPos.x,worldPos.y+.24,worldPos.z+.36,wire.color,'rgba(12,28,46,0.94)',specs.length>1?.92:1.04,.32);
  });
  specialtyPart(unit,part);
  label(unit,part.name,0,-.78,.62,palette.white,1.56,.24);
 });

 // Interactive 3D pin markers on the usable Arduino Uno R3 pins (D2..D13, A0..A3).
 const pinNodes={},pinHits=[];
 const pinSphereGeo=new THREE.SphereGeometry(.074,16,12);
 const pinHitGeo=new THREE.SphereGeometry(.165,10,8);
 const pinRingGeo=new THREE.TorusGeometry(.118,.024,10,24);
 const pinRings={};
 for(const pinId of USABLE_PINS){
  const anchor=pins[pinId];
  if(!anchor)continue;
  const mat=new THREE.MeshStandardMaterial({color:'#57c7dc',roughness:.28,metalness:.16,emissive:'#26798f',emissiveIntensity:.32});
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
 for(const [pinId,dy] of [['D13',.44],['D10',.44],['D6',.44],['D2',.44],['A0',-.42],['A3',-.42]]){
  const anchor=pins[pinId];
  if(anchor)floatingBadge(bench,pinId,anchor.x,anchor.y+dy,anchor.z+.16,'#b7eff9','rgba(11,29,48,0.92)',.66,.38);
 }
 const pinTooltip=makePinTooltip(bench);

 const powerRails=group(bench);
 jumper(powerRails,pins['5V'],new THREE.Vector3(-.35,-2.30,.52),'#d44c5f',.47);
 jumper(powerRails,pins.GND,new THREE.Vector3(-.80,-2.10,.52),'#293447',.39);
 if(project.outputs.some(out=>out.kind==='fan'||out.kind==='motor')){
  electronicPart(bench,'battery',4.21,2.29,.16,.59);
  label(bench,'Motor beslemesi',4.18,2.41,1.55,palette.amber,2.08);
 }
 const wireGroup=group(bench);
 const pulseGroup=group(bench);
 let cableHits=[];
 let activePaths=[];
 const beadGeo=new THREE.SphereGeometry(.078,12,10);

 function connect(assignment){
  destroy(wireGroup);
  destroy(pulseGroup);
  cableHits=[];
  activePaths=[];
  const inputSet=new Set(project.inputs.map(i=>i.id));
  for(const [index,wire] of project.wiring.entries()){
   const a=pins[assignment[wire.id]],b=connections[wire.id];
   if(!a||!b)continue;
   const {path}=jumper(wireGroup,a,b,wire.color,1.02+index*.065,wire.id,cableHits);
   const bead=new THREE.Mesh(beadGeo,new THREE.MeshBasicMaterial({
    color:'#ffffff',transparent:true,opacity:.85,toneMapped:false
   }));
   const halo=new THREE.Sprite(new THREE.SpriteMaterial({
    map:getGlowTexture(),color:wire.color,transparent:true,opacity:.8,
    blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false
   }));
   halo.scale.set(.34,.34,1);
   bead.add(halo);
   bead.visible=false;
   pulseGroup.add(bead);
   activePaths.push({
    wire,path,bead,
    reverse:inputSet.has(wire.device),
    offset:index*.23
   });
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
   ball.material.emissiveIntensity=isSelected||isHovered?1.25:isFaulty?1.05:isConnected?.38:.58;
   ball.scale.setScalar(isSelected?1.44:isHovered||isFaulty?1.26:1);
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
   dot.material.emissiveIntensity=isSelected||isHovered||isHinted?1.25:pickingPin?.68:.28;
   dot.scale.setScalar(isSelected||isHinted?1.52:isHovered?1.36:pickingPin?1.18:1);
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
 function pulse(now,assignment,interaction,currentFrame){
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
    ball.material.emissiveIntensity=.55+wave*.75;
    animated=true;
   }
  }
  for(const pinId of hinted){
   const ring=pinRings[pinId];
   if(!ring)continue;
   ring.scale.setScalar(1+wave*.38);
   animated=true;
  }
  // Animate glowing signal flow beads along connected wires when circuit has live telemetry or all wires attached
  const allWired=project.wiring.every(w=>Boolean(assignment[w.id]))&&!faulty.size;
  for(const item of activePaths){
   const show=allWired||Boolean(currentFrame);
   item.bead.visible=show;
   if(show){
    const raw=((now*.00062+item.offset)%1);
    const t=item.reverse?(1-raw):raw;
    item.path.getPointAt(t,item.bead.position);
    animated=true;
   }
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
 rounded(face,0,0,0,1.12,.233,.49,.043,'#1f6c78',{clearcoat:.42,roughness:.32});
 for(const a of [-.291,.291]){
  const sleeve=mesh(face,new THREE.CylinderGeometry(.211,.211,.14,32),'#ccdce0',a,-.167,.246,{metalness:.85,roughness:.18});
  sleeve.rotation.x=Math.PI/2;
  const rim=mesh(face,new THREE.TorusGeometry(.169,.035,12,32),'#b3c5cf',a,-.251,.245,{metalness:.80,roughness:.22});
  rim.rotation.x=Math.PI/2;
  globe(face,a,-.253,.245,.145,.028,.144,'#10202b',{roughness:.44});
  for(const axis of [-.065,0,.065]){
   box(face,a+axis,-.281,.245,.012,.008,.213,'#88a3b2',{metalness:.5});
   box(face,a,-.282,.245+axis,.209,.008,.011,'#829ba8',{metalness:.5});
  }
 }
 for(const side of [-1,1])fastener(face,side*.49,.049,.49,.063);
 for(let i=0;i<4;i++)box(face,-.223+i*.15,.085,-.045,.043,.127,.081,'#d8cc88',{metalness:.72,roughness:.24});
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
 const bulb=led(parent,2.37,-.10,.43,'#16df9f',1.70,{realLight:true,lightRange:5.5,lightPower:4.2});
 label(parent,'Çağrı LED’i',2.35,.08,2.84,palette.mint,2.3);
 electronicPart(parent,'res',.31,.49,.45,.77,{bandColors:['#b73b44','#b73b44','#71412e','#c99b38']});
 label(parent,'220 Ω',.30,.53,1.53,palette.white,1.1);
 jumper(parent,new THREE.Vector3(-1.7,.55,.52),new THREE.Vector3(-.47,.49,.72),'#f0ad69',.53);
 jumper(parent,new THREE.Vector3(1.01,.49,.72),new THREE.Vector3(1.46,-.10,.86),'#43d4c5',.35);
 let pushPos=up;
 return (frame,dt,reset)=>{
  const pressed=Number(frame.inputs.button)||0;
  const target=up-.088*pressed;
  pushPos=reset?target:damp(pushPos,target,14,dt);
  push.position.z=pushPos;
  lightState(bulb,frame.outputs.led);
  return Math.abs(pushPos-target)>.001;
 };
}
function pathLamp(parent,scene){
 base(parent);
 const pavement=box(parent,0,0,.05,10.25,3.48,.11,'#5c7082',{roughness:.74});
 for(const x of [-4.15,-2.65,-1.15,.35,1.85,3.35,4.85]){
  box(parent,x,0,.17,.52,.048,.024,'#d0e2e8');
 }
 const lantern=group(parent,2.48,.65,.17);
 cylinder(lantern,0,0,0,.45,.18,'#7c99a8',{metalness:.55,roughness:.32});
 cylinder(lantern,0,0,.16,.09,2.5,'#19324a',{metalness:.48,roughness:.36});
 box(lantern,-.35,0,2.5,.92,.52,.17,'#203852',{metalness:.42,roughness:.35});
 const bulb=led(lantern,-.53,0,2.38,'#ffe492',1.08,{realLight:true,lightRange:7.5,lightPower:6.0});
 // Soft light cone pool under the lamp
 const beam=new THREE.Mesh(
  new THREE.ConeGeometry(1.55,2.45,28,1,true),
  new THREE.MeshBasicMaterial({
   color:'#ffe69b',transparent:true,opacity:0,side:THREE.DoubleSide,
   blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false
  })
 );
 beam.rotation.x=Math.PI/2;
 beam.position.set(-.53,0,1.22);
 lantern.add(beam);
 label(lantern,'LED',-.52,0,3.18,palette.amber,1.05);
 const sensor=group(parent,-2.62,.85,.16);
 rounded(sensor,0,0,0,1.73,1.19,.24,.06,'#3f687c',{clearcoat:.3});
 const eye=globe(sensor,0,0,.56,.29,.25,.22,scene==='exhibit'?palette.teal:palette.amber,{clearcoat:.55});
 label(sensor,scene==='exhibit'?'PIR ve LDR':'LDR',0,0,1.45,palette.mint,1.8);
 const visitor=group(parent,-3.5,-.85,.16);
 if(scene==='exhibit'){
  cylinder(visitor,0,0,0,.30,.12,'#609d7c');
  cylinder(visitor,0,0,.13,.23,.82,'#499188',{clearcoat:.25});
  globe(visitor,0,0,1.18,.21,.21,.24,'#dfb082');
 }
 let curBright=.5, curVisX=-4.02, curBeam=0;
 return (frame,dt,reset)=>{
  const targetBright=clamp((frame.inputs.light??500)/1023,0,1);
  const targetVis=frame.inputs.motion?-.72:-4.02;
  const targetBeam=frame.outputs.led?.16:0;
  if(reset){curBright=targetBright;curVisX=targetVis;curBeam=targetBeam}
  else{
   curBright=damp(curBright,targetBright,7,dt);
   curVisX=damp(curVisX,targetVis,6,dt);
   curBeam=damp(curBeam,targetBeam,9,dt);
  }
  eye.material.color.set(scene==='exhibit'&&frame.inputs.motion?palette.mint:palette.amber);
  pavement.material.color.set(new THREE.Color('#20314a').lerp(new THREE.Color('#8da4b2'),curBright));
  visitor.position.x=curVisX;
  beam.material.opacity=curBeam;
  lightState(bulb,frame.outputs.led);
  return Math.abs(curBright-targetBright)>.004||Math.abs(curVisX-targetVis)>.01||Math.abs(curBeam-targetBeam)>.003;
 };
}
function fanRoom(parent,scene){
 base(parent);
 const fan=group(parent,2.05,0,.07);
 rounded(fan,0,0,0,2.32,1.38,.28,.08,'#496f85',{clearcoat:.35});
 cylinder(fan,0,0,.26,.25,.85,'#2a4a57',{metalness:.42,roughness:.36});
 const rotor=group(fan,0,-.39,1.73);
 rotor.rotation.x=Math.PI/2;
 const shell=mesh(fan,new THREE.TorusGeometry(1.14,.09,14,48),'#a9c3cf',0,-.31,1.73,{metalness:.58,roughness:.26});
 shell.rotation.x=Math.PI/2;
 const blades=group(rotor);
 for(let i=0;i<4;i++){
  const arm=group(blades);arm.rotation.z=i*Math.PI/2;
  const vane=globe(arm,0,.52,0,.22,.53,.074,'#6ee0cd',{metalness:.28,roughness:.26,clearcoat:.5});
  vane.rotation.z=.29;
 }
 // Motion blur disc when spinning fast
 const blurDisc=new THREE.Mesh(
  new THREE.CircleGeometry(1.02,36),
  new THREE.MeshBasicMaterial({color:'#7ef7df',transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false})
 );
 rotor.add(blurDisc);
 const cap=cylinder(rotor,0,0,0,.26,.12,'#173147',{metalness:.45,roughness:.32});cap.rotation.x=0;
 const warning=led(fan,.81,.31,.28,palette.red,.57,{realLight:true,lightRange:3.8,lightPower:3.0});
 motorCan(fan,0,.07,1.44,1.16);
 for(const a of Array.from({length:16},(_,i)=>i*Math.PI/8)){
  const x=Math.sin(a)*1.065,z=1.73+Math.cos(a)*1.065;
  const support=box(fan,x,-.42,z-.042,.057,.13,.084,'#60889c',{metalness:.52,roughness:.3});
  support.rotation.y=a;
 }
 // Airflow streamlines
 const windGroup=group(fan,0,-.65,1.73);
 const streams=[];
 for(let i=0;i<3;i++){
  const bar=new THREE.Mesh(
   new THREE.BoxGeometry(.055,.55,.045),
   new THREE.MeshBasicMaterial({color:'#8efae7',transparent:true,opacity:0,depthWrite:false})
  );
  bar.position.set((i-1)*.52,0,(i%2===0?.24:-.22));
  windGroup.add(bar);
  streams.push(bar);
 }
 label(fan,'DC fan',0,0,3.22,palette.mint,1.9);
 const input=group(parent,-2.57,0,.09);
 rounded(input,0,0,0,2.12,1.63,.28,.08,'#496f7d',{clearcoat:.3});
 const pointer=group(input,0,0,.32);
 cylinder(pointer,0,0,0,.49,.31,'#1c354b',{metalness:.35,roughness:.35});
 box(pointer,0,.28,.30,.068,.28,.035,palette.amber);
 label(input,scene==='greenhouse'?'TMP36 sıcaklık':'Potansiyometre',0,0,1.24,palette.amber,2.15);
 if(scene==='greenhouse'){
  for(const [x,y] of [[-4.4,1.85],[-1.05,1.85],[4.4,1.85]]){
   cylinder(parent,x,y,.07,.24,.44,'#b87d5e',{roughness:.62});
   cylinder(parent,x,y,.51,.26,.06,'#c68a68',{roughness:.58});
   for(const [dx,dy,dz] of [[-.15,0,.64],[.16,0,.66],[0,.14,.74],[0,-.13,.70]]){
    globe(parent,x+dx,y+dy,dz,.19,.13,.24,'#48be7c',{roughness:.38,clearcoat:.25});
   }
  }
  for(const x of [-4.5,4.5]){
   box(parent,x,2.25,.07,.10,.11,2.85,'#a4cec5',{metalness:.5,roughness:.3});
  }
  box(parent,0,2.25,2.82,9.0,.12,.11,'#a4cec5',{metalness:.5,roughness:.3});
  // Translucent greenhouse glass back & roof pane
  const glassBack=mesh(parent,new THREE.BoxGeometry(8.85,.04,2.70),'#b6f2ff',0,2.28,1.45,{opacity:.18,transparent:true,clearcoat:.9,roughness:.12,castShadow:false});
  glassBack.material.depthWrite=false;
 }
 let curSpeed=0, curPtr=0;
 return (frame,dt,reset,now=0)=>{
  const targetPower=frame.outputs.fan??0;
  const targetPtr=lerp(-2.6,2.6,frame.inputs.knob!==undefined?frame.inputs.knob/1023:clamp(((frame.inputs.temperature??20)-10)/40,0,1));
  if(reset){curSpeed=targetPower;curPtr=targetPtr}
  else{
   curSpeed=damp(curSpeed,targetPower,4.5,dt);
   curPtr=damp(curPtr,targetPtr,9,dt);
  }
  blades.rotation.z-=dt*curSpeed*.072;
  blurDisc.material.opacity=clamp((curSpeed-70)/360,0,.26);
  pointer.rotation.z=curPtr;
  lightState(warning,frame.outputs.red);
  for(let i=0;i<streams.length;i++){
   const s=streams[i];
   if(curSpeed>15){
    const phase=((now*.0022*(curSpeed/180)+i*.33)%1);
    s.position.y=-.2-phase*1.75;
    s.material.opacity=Math.sin(phase*Math.PI)*.48*clamp(curSpeed/200,0,1);
   }else{
    s.material.opacity=0;
   }
  }
  return curSpeed>1||Math.abs(curPtr-targetPtr)>.005;
 };
}
function carModel(parent,color){
 const car=group(parent,0,0,.06);
 rounded(car,0,0,.33,2.0,1.26,.36,.12,color,{clearcoat:.65,roughness:.28});
 rounded(car,-.19,0,.68,.92,1.06,.37,.11,'#c6ebf5',{clearcoat:.8,roughness:.18,opacity:.92});
 rounded(car,.15,0,1.02,.64,1.02,.045,.018,color,{clearcoat:.65});
 // Subtle LED headlights & brake taillights
 const brakeLights=[];
 for(const y of [-.38,.38]){
  box(car,.99,y,.46,.04,.16,.11,'#fff4c2',{emissive:'#ffe699',emissiveIntensity:1.2});
  const tail=box(car,-.99,y,.46,.04,.18,.10,'#7a222e',{emissive:'#ff2e48',emissiveIntensity:.15});
  brakeLights.push(tail);
 }
 car.userData.brakeLights=brakeLights;
 const wheels=[];
 for(const x of [-.63,.65])for(const y of [-.63,.63]){
  const wGroup=group(car,x,y,.35);
  const tire=mesh(wGroup,new THREE.CylinderGeometry(.29,.29,.24,26),'#142432',0,0,0,{roughness:.78});
  tire.rotation.x=Math.PI/2;
  const hub=mesh(wGroup,new THREE.CylinderGeometry(.14,.14,.028,20),'#b6ccda',0,Math.sign(y)*.123,0,{metalness:.75,roughness:.24});
  hub.rotation.x=Math.PI/2;
  box(wGroup,0,Math.sign(y)*.138,0,.18,.012,.03,'#3c566b');
  wheels.push(wGroup);
 }
 car.userData.wheels=wheels;
 return car;
}
function parkBay(parent){
 base(parent,11.3,6.1,'#365164');
 box(parent,0,0,.05,10.15,3.02,.10,'#263b52',{roughness:.76});
 for(const y of [-1.28,1.28])box(parent,0,y,.158,9.8,.05,.02,'#cde0e7');
 for(const x of [-4,-2.8,-1.6,-.4,.8,2])box(parent,x,0,.158,.48,.045,.02,'#9eb4c2');
 rounded(parent,4.35,0,.14,.28,2.34,1.55,.06,'#9ab0c4',{roughness:.5});
 const sensor=sensorEyes(parent,4.16,0,.6);sensor.rotation.z=-Math.PI/2;
 const sonarWaves=makeSonarWaves(parent,3.96,0,.84,-1,0);
 const car=carModel(parent,'#3984a8');
 const stand=group(parent,3.95,-1.9,.1);
 rounded(stand,0,0,0,.67,.55,.12,.05,'#6b8b9c',{metal:.3});
 cylinder(stand,0,0,.11,.09,1.14,'#19364a',{metalness:.45});
 const red=led(stand,-.31,0,1.09,palette.red,1,{realLight:true,lightRange:4.2,lightPower:3.4});
 const amber=led(stand,.30,0,1.09,palette.amber,1,{realLight:true,lightRange:4.2,lightPower:3.2});
 // Buzzer acoustic pulse ring
 const buzzRing=new THREE.Mesh(
  new THREE.TorusGeometry(.42,.03,8,28),
  new THREE.MeshBasicMaterial({color:'#ff7b93',transparent:true,opacity:0,toneMapped:false})
 );
 buzzRing.position.set(0,0,1.5);
 stand.add(buzzRing);
 label(stand,'Park uyarısı',0,.12,2.04,palette.amber,2);
 let carX=-1.0;
 return (frame,dt,reset,now=0)=>{
  const targetX=lerp(1.78,-3.8,clamp((frame.inputs.distance??55)/110,0,1));
  const prevX=carX;
  carX=reset?targetX:damp(carX,targetX,6.5,dt);
  car.position.x=carX;
  const delta=carX-prevX;
  for(const w of car.userData.wheels||[])w.rotation.y+=delta/.29;
  lightState(red,frame.outputs.red);
  lightState(amber,frame.outputs.amber);
  for(const tail of car.userData.brakeLights||[]){
   tail.material.emissiveIntensity=frame.outputs.red?2.2:.18;
  }
  const gap=Math.max(.35,3.8-carX-1.0);
  sonarWaves(now,(frame.inputs.distance??0)>0,Math.min(2.6,gap));
  if(frame.outputs.buzzer){
   const p=(now*.004)%1;
   buzzRing.scale.setScalar(.8+p*1.6);
   buzzRing.material.opacity=(1-p)*.75;
  }else{
   buzzRing.material.opacity=0;
  }
  return Math.abs(carX-targetX)>.008||Boolean(frame.outputs.buzzer)||(frame.inputs.distance??0)>0;
 };
}
function lidBox(parent){
 base(parent);
 const body=group(parent,.55,0,.06);
 rounded(body,0,0,0,3.55,2.7,.23,.07,'#5c8090');
 for(const x of [-1.67,1.67])box(body,x,0,.22,.18,2.63,.97,'#b3895d',{roughness:.62});
 for(const y of [-1.23,1.23])box(body,0,y,.22,3.52,.19,.97,'#b8906b',{roughness:.62});
 box(body,0,0,.23,3.12,2.14,.05,'#253748');
 const hinge=group(body,0,1.27,1.28);
 rounded(hinge,0,-1.26,0,3.55,2.74,.18,.06,'#cba67b',{roughness:.54});
 rounded(hinge,0,-2.14,.17,.64,.24,.15,.04,'#80614c');
 for(const x of [-1.42,1.42])cylinder(hinge,x,.02,-.03,.11,.23,palette.steel,{metalness:.72,roughness:.25});
 sensorEyes(body,0,-1.33,.54);
 const sonarWaves=makeSonarWaves(body,0,-1.52,.78,0,-1);
 servoCase(body,1.94,.81,.24,.90);
 label(body,'Servo kapak',0,.86,3.12,palette.mint,2.05);
 const object=rounded(parent,.55,-2.27,.05,.72,.64,.49,.09,'#7ca4cc',{clearcoat:.42});
 let curY=-2.4, curAngle=0;
 return (frame,dt,reset,now=0)=>{
  const targetY=lerp(-1.73,-2.82,clamp((frame.inputs.distance??55)/75,0,1));
  const targetAngle=-rad(frame.outputs.lid??0)*.89;
  if(reset){curY=targetY;curAngle=targetAngle}
  else{
   curY=damp(curY,targetY,7,dt);
   curAngle=damp(curAngle,targetAngle,8.5,dt);
  }
  object.position.y=curY;
  hinge.rotation.x=curAngle;
  sonarWaves(now,(frame.inputs.distance??0)>0,1.2);
  return Math.abs(curY-targetY)>.008||Math.abs(curAngle-targetAngle)>.005||(frame.inputs.distance??0)>0;
 };
}
function sorter(parent){
 base(parent);
 rounded(parent,-1.9,0,.05,5.9,1.53,.25,.06,'#224157');
 const rollers=[];
 for(let x=-4.66;x<=.91;x+=.36){
  const r=cylinder(parent,x,0,.32,.075,1.42,'#829faf',{metalness:.62,roughness:.3});
  r.rotation.x=0;
  rollers.push(r);
 }
 for(const [y,color,name] of [[-1.04,'#8aa5bc','Açık paket'],[1.04,'#3c5e74','Koyu paket']]){
  rounded(parent,3.42,y,.05,2.8,1.53,.18,.06,color);
  for(const edge of [-.74,.74])box(parent,3.42,y+edge,.25,2.8,.08,.42,color);
  box(parent,4.80,y,.25,.09,1.52,.42,color);
  label(parent,name,3.47,y,1.53,palette.white,1.7);
 }
 const rotation=group(parent,.98,0,.41);
 cylinder(rotation,0,0,0,.30,.22,'#3c8ec2',{metalness:.4,clearcoat:.4});
 rounded(rotation,.85,0,.23,1.75,.14,.14,.04,palette.amber,{clearcoat:.45});
 const parcel=rounded(parent,-2.2,0,.40,.84,.70,.52,.07,'#c7a38a',{roughness:.58});
 label(parent,'Ayırıcı',.91,0,1.73,palette.amber,1.7);
 let curArm=0, curPx=-.75, curPy=0;
 return (frame,dt,reset)=>{
  const angle=frame.outputs.sort??90,exists=frame.inputs.button;
  const targetArm=rad(angle-90)*.74;
  const targetPx=angle===90?-.75:3.15;
  const targetPy=angle===90?0:angle<90?-1.04:1.04;
  if(reset){curArm=targetArm;curPx=targetPx;curPy=targetPy}
  else{
   curArm=damp(curArm,targetArm,9,dt);
   curPx=damp(curPx,targetPx,5.5,dt);
   curPy=damp(curPy,targetPy,5.5,dt);
  }
  rotation.rotation.z=curArm;
  parcel.visible=Boolean(exists);
  parcel.material.color.set(frame.inputs.reflect>=500?'#e6cba5':'#5e4456');
  parcel.position.x=curPx;
  parcel.position.y=curPy;
  if(exists){for(const r of rollers)r.rotation.y+=dt*2.4}
  return Math.abs(curArm-targetArm)>.005||Math.abs(curPx-targetPx)>.01||Boolean(exists);
 };
}
function rover(parent,scene){
 base(parent,11.7,6.35,'#7c93a0');
 for(const [x,y,w,d,angle] of [[-3.6,-.70,3.65,.32,0],[-.66,-.48,2.3,.32,.18],
   [1.37,.03,1.91,.32,.35],[3.34,.40,2.28,.32,0],[4.48,1.35,2.1,.32,Math.PI/2]]){
  const tape=box(parent,x,y,.055,w,d,.017,'#0e1c2b',{roughness:.85});tape.rotation.z=angle;
 }
 const robot=group(parent,-2.8,-.70,.05);
 rounded(robot,0,0,.37,1.92,1.22,.195,.076,'#24394d',{clearcoat:.58,roughness:.30});
 rounded(robot,-.08,0,.56,1.29,.87,.14,.039,'#1d7e7c',{clearcoat:.55,roughness:.28});
 rounded(robot,.13,0,.70,.42,.37,.14,.034,'#13333f',{clearcoat:.4});
 for(const x of [-.61,.59])for(const y of [-.42,.42])fastener(robot,x,y,.727,.062);
 electronicPart(robot,'battery',-.62,0,.67,.38);
 const wheelGroups=[];
 const irDots=[];
 const irBeams=[];
 for(const index of [-1,1]){
  const wg=group(robot,0,index*.65,.40);
  const wheel=mesh(wg,new THREE.CylinderGeometry(.38,.38,.21,26),'#122b3f',0,0,0,{roughness:.76});
  wheel.rotation.x=Math.PI/2;
  const mark=mesh(wg,new THREE.CylinderGeometry(.21,.21,.05,22),'#78bad1',0,index*.124,0,{metalness:.65,roughness:.26});
  mark.rotation.x=Math.PI/2;
  for(let i=0;i<16;i++){
   const arc=i*Math.PI/8;
   const tread=box(wg,Math.sin(arc)*.368,0,Math.cos(arc)*.368-.03,.095,.231,.055,'#152436');
   tread.rotation.y=arc;
  }
  wheelGroups.push(wg);
  const pickup=group(robot,.84,index*.40,.19);
  box(pickup,0,0,0,.26,.22,.15,'#205a68');
  const dot=globe(pickup,0,0,.16,.040,.046,.034,palette.mint,{emissive:palette.mint,emissiveIntensity:.8});
  irDots.push(dot);
  // Downward IR scanner beam cone onto track
  const irBeam=new THREE.Mesh(
   new THREE.ConeGeometry(.14,.22,16,1,true),
   new THREE.MeshBasicMaterial({color:'#64efce',transparent:true,opacity:.26,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false})
  );
  irBeam.rotation.x=-Math.PI/2;
  irBeam.position.set(0,0,-.09);
  pickup.add(irBeam);
  irBeams.push(irBeam);
 }
 const alarm=led(robot,-.48,.28,.8,palette.red,.75,{realLight:true,lightRange:3.8,lightPower:3.4});
 const eyes=sensorEyes(robot,.83,0,.57);eyes.rotation.z=Math.PI/2;
 const sonarWaves=scene==='safe-rover'?makeSonarWaves(robot,1.02,0,.80,1,0):null;
 const obstacle=rounded(parent,3.62,-.7,.07,.89,1.12,.85,.08,'#c28663',{roughness:.6});
 label(parent,'Siyah şerit',-2.45,-.7,.75,palette.white,1.8);
 label(robot,'Servis robotu',0,0,1.80,palette.mint,2.1);
 let heading=0,x=-2.8,y=-.70;
 return (frame,dt,reset,now=0)=>{
  if(reset){heading=0;x=-2.8;y=-.70}
  const left=frame.outputs.motorL??0,right=frame.outputs.motorR??0;
  heading=clamp(heading+((right-left)/255)*1.8*dt,-1.02,1.02);
  const speed=(left+right)/510*1.68*dt;
  x+=Math.cos(heading)*speed;
  y=clamp(y+Math.sin(heading)*speed,-2.35,2.4);
  if(x>4.66){heading=0;x=-3.28;y=-.70}
  robot.position.set(x,y,.05);
  robot.rotation.z=heading;
  // Spin left and right wheels proportionally to motor PWM
  wheelGroups[0].rotation.y+=(left/255)*dt*6.0;
  wheelGroups[1].rotation.y+=(right/255)*dt*6.0;
  // Highlight IR line-sensor LEDs when over black line (>=600)
  const leftOn=(frame.inputs.left??0)>=600, rightOn=(frame.inputs.right??0)>=600;
  irDots[0].material.emissiveIntensity=leftOn?2.1:.15;
  irDots[1].material.emissiveIntensity=rightOn?2.1:.15;
  irBeams[0].material.opacity=leftOn?.48:.12;
  irBeams[1].material.opacity=rightOn?.48:.12;
  lightState(alarm,frame.outputs.red);
  obstacle.visible=scene==='safe-rover'&&(frame.inputs.distance??250)<=80;
  const clearance=clamp((frame.inputs.distance??80)/25,.85,3.9);
  obstacle.position.x=Math.min(4.92,x+clearance+1.02);
  obstacle.position.y=y;
  if(sonarWaves)sonarWaves(now,(frame.inputs.distance??0)>0,Math.min(2.2,clearance));
  return left>0||right>0||Boolean(sonarWaves);
 };
}
const worldBuilders={
 signal:deskSignal,street:pathLamp,exhibit:pathLamp,fan:fanRoom,greenhouse:fanRoom,
 park:parkBay,lid:lidBox,sorter,rover,'safe-rover':rover
};

function create(canvas,project,callbacks={}){
 const {onInspect,onSelectTerminal,onSelectPin,onWire,onUnwire,onHover,onDragPreview}=callbacks;
 const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
 renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;
 renderer.shadowMap.enabled=true;
 renderer.shadowMap.type=THREE.PCFSoftShadowMap;

 const scene=new THREE.Scene();
 const backdrop=createStudioBackdrop();
 scene.background=backdrop;
 const camera=new THREE.PerspectiveCamera(40,1,.10,90);
 camera.up.set(0,0,1);

 // 3-Point Studio Lighting Rig + crisp 2048px soft shadows
 scene.add(new THREE.HemisphereLight('#eef8ff','#283f58',1.55));
 const keyLight=new THREE.DirectionalLight('#fff3e4',2.95);
 keyLight.position.set(-4.5,-6.2,12.5);
 keyLight.castShadow=true;
 keyLight.shadow.mapSize.set(2048,2048);
 Object.assign(keyLight.shadow.camera,{left:-8.5,right:8.5,top:7.2,bottom:-7.2,near:2,far:26});
 keyLight.shadow.normalBias=.022;
 keyLight.shadow.bias=-.0004;
 scene.add(keyLight);

 const rimLight=new THREE.DirectionalLight('#86d6ff',1.45);
 rimLight.position.set(5.5,6.0,5.2);
 scene.add(rimLight);

 const bounceLight=new THREE.DirectionalLight('#5eead4',.45);
 bounceLight.position.set(-3,4,2);
 scene.add(bounceLight);

 const room=new RoomEnvironment();
 const lighting=new THREE.PMREMGenerator(renderer);
 const reflections=lighting.fromScene(room,.035);
 room.dispose();lighting.dispose();
 scene.environment=reflections.texture;
 scene.environmentIntensity=.78;
 scene.environmentRotation.x=Math.PI/2;

 const world=group(scene),circuit=group(scene);
 const fx=createFxSystem(scene);
 const animate=worldBuilders[project.scene](world,project.scene);
 const layout=circuitLayout(circuit,project);
 const {bench,uno,connect,connections,pins,terminalHits,pinHits,getCableHits,updateStyles,pulse}=layout;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const controls=new AbortController();
 const orbitStart={
  world:{azimuth:.54,elevation:.76,zoom:1.02},
  circuit:{azimuth:.22,elevation:.96,zoom:1.05},
  board:{azimuth:-.30,elevation:1.00,zoom:1.06}
 };
 const targetOrbits=Object.fromEntries(Object.entries(orbitStart).map(([name,angle])=>[name,{...angle}]));
 const currentOrbits=Object.fromEntries(Object.entries(orbitStart).map(([name,angle])=>[name,{...angle}]));
 const ray=new THREE.Raycaster(),mouse=new THREE.Vector2();
 const sceneTarget=new THREE.Vector3(0,0,.64);
 const direction=new THREE.Vector3(),cameraRight=new THREE.Vector3(),cameraUp=new THREE.Vector3();
 const offset=new THREE.Vector3();
 const depthScale=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
 let selected='circuit',drag=null,frame=null,loop=0,last=0,disposed=false;
 let worldAnimating=false;
 let assignment={},hovered=null;
 let interaction={mode:'connect',selectedWire:null,selectedPin:null,faultyIds:[],hintPins:[]};

 function cameraSettled(){
  const cur=currentOrbits[selected], tgt=targetOrbits[selected];
  return Math.abs(cur.azimuth-tgt.azimuth)<.0008 &&
   Math.abs(cur.elevation-tgt.elevation)<.0008 &&
   Math.abs(cur.zoom-tgt.zoom)<.0008;
 }

 function stepCamera(dt){
  const cur=currentOrbits[selected], tgt=targetOrbits[selected];
  if(reduced||dt<=0){
   Object.assign(cur,tgt);
   return;
  }
  cur.azimuth=damp(cur.azimuth,tgt.azimuth,13,dt);
  cur.elevation=damp(cur.elevation,tgt.elevation,13,dt);
  cur.zoom=damp(cur.zoom,tgt.zoom,13,dt);
 }

 function cameraPosition(){
  const {azimuth,elevation,zoom}=currentOrbits[selected];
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
  camera.position.copy(focus).addScaledVector(direction,radius/zoom).add(fx.getShakeOffset());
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
  if(fx.isActive())return true;
  if(reduced)return false;
  if(!cameraSettled())return true;
  if(selected==='world'){
   if(worldAnimating)return true;
   const out=frame?.outputs;
   return Boolean(out&&(out.fan>0||out.motorL>0||out.motorR>0||out.buzzer>0));
  }
  if(selected==='circuit'){
   const allWired=project.wiring.every(w=>Boolean(assignment[w.id]));
   return Boolean(
    allWired||
    frame||
    interaction.hintPins?.length||
    interaction.faultyIds?.length||
    project.wiring.some(w=>!assignment[w.id])
   );
  }
  return false;
 }
 function tick(now){
  loop=0;
  if(disposed)return;
  const dt=last?Math.min(.05,(now-last)/1000):.016;
  last=now;
  stepCamera(dt);
  fx.step(dt);
  if(selected==='world'&&frame){
   worldAnimating=Boolean(animate(frame,dt,false,now));
  }else if(selected==='circuit'){
   pulse(now,assignment,interaction,frame);
  }
  render();
  if(active()){
   loop=requestAnimationFrame(tick);
  }else{
   last=0;
  }
 }
 function wake(){
  if(!loop&&active()){last=0;loop=requestAnimationFrame(tick)}
 }
 function mode(name){
  selected=name;
  world.visible=name==='world';
  circuit.visible=name!=='world';
  bench.visible=name==='circuit';
  scene.environment=reflections.texture;
  scene.environmentIntensity=name==='world'?.68:name==='board'?.86:.80;
  renderer.toneMappingExposure=name==='world'?1.24:name==='board'?1.10:1.18;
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

 canvas.addEventListener('dblclick',()=>{
  Object.assign(targetOrbits[selected],orbitStart[selected]);
  wake();
 },opts);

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
  const orbit=targetOrbits[selected];
  orbit.azimuth+=dx*.0085;
  orbit.elevation=clamp(orbit.elevation+dy*.0058,selected==='board'?-.96:.30,1.561);
  drag.x=event.clientX;drag.y=event.clientY;
  if(reduced){stepCamera(0);render();}else wake();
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
  const orbit=targetOrbits[selected];
  orbit.zoom=clamp(orbit.zoom*(event.deltaY<0?1.10:.91),.67,selected==='board'?1.95:1.72);
  if(reduced){stepCamera(0);render();}else wake();
 },{...opts,passive:false});

 mode('circuit');resize();
 return {
  mode,inspect,
  view(preset){
   if(preset==='world'){mode('world');return}
   if(preset==='board'){mode('board');return}
   mode('circuit');
   if(preset==='top'){targetOrbits.circuit={azimuth:0,elevation:1.54,zoom:1.12}}
   else{targetOrbits.circuit={...orbitStart.circuit}}
   if(reduced){stepCamera(0);render();}else wake();
  },
  zoomBy(factor){
   const orbit=targetOrbits[selected];
   orbit.zoom=clamp(orbit.zoom*factor,.67,selected==='board'?1.95:1.72);
   if(reduced){stepCamera(0);render();}else wake();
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
   worldAnimating=Boolean(animate(value,0,reset,performance.now()));
   powerIndicator();render();wake();
  },
  triggerFx(kind,targets=[]){
   const list=Array.isArray(targets)&&targets.length?targets:[null];
   for(const target of list.slice(0,3)){
    let pos=new THREE.Vector3(0,0,1.25);
    if(target&&pins[target]){
     pos=pins[target].clone().add(new THREE.Vector3(0,0,.15));
    }else if(target&&connections[target]){
     pos=connections[target].clone().add(new THREE.Vector3(0,0,.15));
    }else if(selected==='world'){
     pos=new THREE.Vector3(0,0,1.6);
    }
    fx.trigger(kind,pos,{scale:1.1});
   }
   wake();
  },
  center(){
   Object.assign(targetOrbits[selected],orbitStart[selected]);
   if(reduced){stepCamera(0);render();}else wake();
  },
  top(){
   targetOrbits[selected]={azimuth:0,elevation:1.54,zoom:1.12};
   if(reduced){stepCamera(0);render();}else wake();
  },
  dispose(){
   disposed=true;cancelAnimationFrame(loop);observer.disconnect();controls.abort();
   onDragPreview?.(null);
   fx.dispose();
   backdrop.dispose();
   destroy(world);destroy(circuit);reflections.dispose();renderer.dispose();renderer.forceContextLoss();
  }
 };
}

window.Robotics3D={create};
window.dispatchEvent(new Event('robotics-3d-ready'));
