import * as THREE from '../vendor/three.module.js';
import {roundedBox} from './repair-models.js';

const deck=.38;
const lane=-2.2;
const steel='#879dad';
const housing='#24394b';
const moving={castShadow:false};

export function buildWorkshopModule(lab, part, ports, canRun){
  const {type,x,y,pins}=part;
  const control=type==='control';
  const color={sensor:'#3a7396',control:'#12695d',actuator:'#665596'}[type];
  roundedBox(lab,[x,y,deck],[control?2.45:1.84,1.35,.30],.09,color);
  roundedBox(lab,[x,y-.20,deck+.29],[control?1.23:.85,.57,.26],.065,housing);
  if(control){
    const options={control:canRun?'machine':undefined};
    lab.cylinder(x,y-.50,.79,.36,.49,'#102f40',{...options,metal:.32});
    lab.cylinder(x,y-.50,1.26,.31,.19,canRun?'#67e3fa':'#547585',{...options,roughness:.36});
  }
  for(const [i,id] of pins.entries()){
    const [px,py,pz]=ports[id].p;
    lab.box(px,py,pz-.21,.35,.33,.19,'#162b3c');
    lab.box(px,py-.31,deck+.3,.06,.48,.014,'#a1c1bc');
    if(control)lab.box(px-.10,y-.45,deck+.32,.14,.14,.07,i%2?'#1f2d38':'#bfccb7');
  }
  if(type==='sensor'){
    for(const offset of [-.2,.2])lab.sphere(x+offset,y+.13,.85,.105,.075,.105,'#95dbea');
  }else if(type==='actuator'){
    lab.box(x+.56,y-.27,.70,.16,.25,.10,'#aac1c8');
  }
}

function group(lab){
  const result=new THREE.Group();
  lab.content.add(result);
  return result;
}

function road(lab){
  const surface=lab.box(0,lane,deck,10.65,2.12,.10,'#344754');
  for(const y of [lane-.98,lane+.98])lab.box(0,y,.49,10.5,.045,.016,'#b3c5cf');
  for(let x=-4.6;x<=4.6;x+=.84)lab.box(x,lane,.49,.43,.05,.012,'#c6d3d9');
  return surface;
}

function vehicle(lab,color){
  const car=group(lab);
  car.add(roundedBox(lab,[0,0,.70],[1.42,.83,.35],.14,color,moving));
  car.add(roundedBox(lab,[-.17,0,1.00],[.67,.69,.35],.115,'#729cb3',moving));
  car.add(lab.box(-.18,0,1.25,.43,.61,.11,color,moving));
  for(const x of [-.45,.43])for(const y of [-.403,.403]){
    car.add(lab.mesh(new THREE.CylinderGeometry(.20,.20,.11,24),'#182330',[x,y,.69],moving));
    car.add(lab.mesh(new THREE.CylinderGeometry(.094,.094,.014,16),steel,[x,y*1.14,.69],moving));
  }
  for(const y of [-.27,.27])car.add(lab.box(.683,y,.87,.06,.17,.08,'#fff1ba',moving));
  return car;
}

function light(lab,x,y,z,r,color,realLight=false){
  const m=lab.sphere(x,y,z,r,r,r,color,{clearcoat:.72,castShadow:false});
  if(realLight){
    const pl=new THREE.PointLight(color,0,5.2,1.6);
    pl.position.set(x,y,z);
    lab.content.add(pl);
    m.userData.pointLight=pl;
  }
  return m;
}

function illuminate(mesh,on,color){
  mesh.material.color.set(color);
  mesh.material.emissive.set(color);
  mesh.material.emissiveIntensity=on*2.6;
  if(mesh.userData.pointLight){
    mesh.userData.pointLight.color.set(color);
    mesh.userData.pointLight.intensity=on*4.5;
  }
}

function gateScene(lab){
  road(lab);
  const car=vehicle(lab,'#288fbc');
  const shutter=group(lab);
  for(const y of [lane-1.05,lane+1.05])roundedBox(lab,[0,y,deck],[.31,.27,1.88],.075,housing);
  roundedBox(lab,[0,lane,2.08],[.39,2.47,.25],.085,steel);
  for(let i=0;i<9;i++)shutter.add(lab.box(0,lane,i*.177,.13,1.86,.167,i%2?'#7f98aa':'#a3b9c6',moving));
  shutter.add(lab.box(.01,lane,0,.17,1.91,.066,'#e7b54f',moving));
  lab.box(-1.52,lane+1.05,.48,.18,.18,.84,housing);
  roundedBox(lab,[-1.52,lane+1.05,1.29],[.28,.29,.30],.055,'#376984');
  const sensor=light(lab,-1.52,lane+.88,1.45,.077,'#74ecd6');
  return (frame,enabled)=>{
    car.position.set(frame.car,lane,0);
    shutter.position.z=.49+1.56*frame.gate;
    shutter.scale.z=Math.max(.035,1-frame.gate);
    illuminate(sensor,enabled?frame.signal:0,'#6ff3d4');
  };
}

function lightScene(lab){
  const surface=road(lab);
  lab.cylinder(.25,lane,.49,.53,.14,steel);
  lab.cylinder(.25,lane,.60,.105,1.60,housing);
  roundedBox(lab,[.06,lane,2.12],[.66,.55,.22],.08,housing);
  const lamp=light(lab,.05,lane,2.13,.158,'#ffedbb',true);
  for(const x of [-2.8,2.4])roundedBox(lab,[x,lane,.51],[1.45,.65,.10],.045,'#7892a8');
  const day=new THREE.Color('#536b7a'),night=new THREE.Color('#172b47');
  return (frame,enabled)=>{
    surface.material.color.copy(day).lerp(night,frame.dark);
    illuminate(lamp,enabled?frame.lamp:0,'#ffdc84');
  };
}

function sortScene(lab){
  lab.box(-2.36,lane,.44,5.45,1.25,.18,housing);
  for(let x=-4.9;x<=.35;x+=.24)lab.box(x,lane,.62,.19,1.08,.07,'#678495');
  for(const direction of [-1,1]){
    const trayY=lane+direction*.74;
    lab.box(2.84,trayY,.47,4.13,1.23,.15,direction===1?'#8b445a':'#4275a1');
    for(const edge of [-.57,.57])lab.box(2.84,trayY+edge,.62,4.13,.07,.11,steel);
  }
  const sensor=light(lab,-1.55,lane+.81,1.08,.12,'#70eed7');
  lab.box(-1.55,lane+.81,.49,.23,.26,.61,housing);
  const arm=group(lab);
  arm.position.set(.49,lane,.66);
  arm.add(roundedBox(lab,[.51,0,0],[1.13,.12,.18],.045,'#f5c76d',moving));
  const pack=color=>roundedBox(lab,[0,0,.68],[.78,.66,.48],.075,color,moving);
  const red=pack('#e16864'),blue=pack('#388dd8');
  return (frame,enabled)=>{
    red.position.set(frame.red,lane+frame.redLane*.74,.755);
    blue.position.set(frame.blue,lane+frame.blueLane*.74,.755);
    red.visible=frame.red>-4.5;
    blue.visible=frame.blue>-4.5;
    arm.rotation.z=frame.arm*.52;
    const overSensor=[frame.red,frame.blue].some(x=>x>-2.4&&x<-.65);
    illuminate(sensor,enabled&&overSensor?1:0,'#70eed7');
  };
}

function parkScene(lab){
  road(lab);
  const car=vehicle(lab,'#e5a342');
  car.rotation.z=Math.PI;
  lab.box(-.45,lane,.49,.10,1.92,.022,'#efbb61');
  roundedBox(lab,[.37,lane,.49],[.42,2.15,.6],.09,steel);
  lab.box(.4,lane,.98,.15,.15,1.19,housing);
  roundedBox(lab,[.4,lane,1.83],[.57,.51,.57],.10,housing);
  const indicator=light(lab,.4,lane+.255,2.11,.184,'#426c59',true);
  const colors=['#50d891','#ffc950','#fc606c'];
  return (frame,enabled)=>{
    car.position.set(frame.car,lane,0);
    illuminate(indicator,enabled?1:0,enabled?colors[Math.round(frame.signal)]:'#506473');
  };
}

function fanScene(lab){
  lab.box(0,lane,deck,6.9,2.3,.16,'#527e68');
  for(const x of [-3.2,3.2])for(const y of [lane-1.04,lane+1.04])lab.box(x,y,.54,.12,.12,2.14,'#83b6aa');
  for(const y of [lane-1.04,lane+1.04])lab.box(0,y,2.61,6.5,.12,.13,'#83b6aa');
  for(const x of [-2.4,-1.5,-.6]){
    lab.cylinder(x,lane,.53,.31,.28,'#b17654');
    lab.sphere(x,lane,.95,.29,.35,.29,'#408962');
  }
  lab.box(2.1,lane,.54,.13,.25,1.3,housing);
  roundedBox(lab,[2.1,lane,1.35],[1.40,.23,1.40],.13,housing);
  const rotor=group(lab);
  rotor.position.set(2.1,lane+.18,2.03);
  for(let i=0;i<5;i++){
    const blade=new THREE.Group();
    blade.rotation.y=i*2*Math.PI/5;
    blade.add(roundedBox(lab,[.27,0,-.07],[.48,.055,.17],.025,'#9dd9db',moving));
    rotor.add(blade);
  }
  rotor.add(light(lab,0,.05,0,.14,steel));
  const thermometer=light(lab,-3,lane+.9,1.10,.12,'#87c6e6');
  lab.box(-3,lane+.9,.54,.12,.12,.62,housing);
  let lastTime=0;
  return (frame,enabled,time)=>{
    if(enabled&&frame.spin)rotor.rotation.y+=Math.min(.045,(time-lastTime)/1000)*frame.spin*13;
    lastTime=time;
    illuminate(thermometer,enabled?1:0,frame.heat>.5?'#fa6857':'#85cce6');
  };
}

function waterScene(lab){
  const tankX=-.4;
  lab.cylinder(tankX,lane,deck,1.1,.19,steel);
  lab.cylinder(tankX,lane,2.57,1.10,.09,steel);
  const wall=lab.mesh(new THREE.CylinderGeometry(1.08,1.08,2.08,40,1,true),'#a9e4f7',[tankX,lane,1.60],{opacity:.27,clearcoat:.64});
  wall.rotation.x=Math.PI/2;
  wall.material.side=THREE.DoubleSide;
  wall.material.depthWrite=false;
  const fluid=lab.cylinder(tankX,lane,.57,1.014,1,'#249bc8',{clearcoat:.75,castShadow:false});
  const threshold=lab.mesh(new THREE.TorusGeometry(1.086,.024,8,48),'#e2b04c',[tankX,lane,2.19]);
  threshold.material.emissive.set('#765010');
  lab.box(1.3,lane,.53,.22,.22,1.48,housing);
  const alarm=light(lab,1.3,lane,2.2,.235,'#5e353e',true);
  return (frame,enabled)=>{
    const height=frame.water*2.05;
    fluid.position.z=.57+height/2;
    fluid.scale.y=height;
    illuminate(alarm,enabled?frame.lamp:0,frame.lamp?'#ff4b5e':'#6c4352');
  };
}

const scenes={gate:gateScene,light:lightScene,sort:sortScene,park:parkScene,fan:fanScene,water:waterScene};

export function buildAutomationScene(lab, kind){
  return scenes[kind](lab);
}
