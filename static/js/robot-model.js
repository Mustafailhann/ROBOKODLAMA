import * as THREE from '../vendor/three.module.js';
import {roundedBox} from './repair-models.js';

const shell = '#dce8ed';
const frame = '#24374b';
const rubber = '#182630';
const metal = '#8fa8b8';
const mint = '#59e8cd';
const enamel = {roughness:.33,metal:.12};
const satin = {roughness:.38,metal:.45};
const signal = {lit:true,emissiveIntensity:.64,roughness:.35,castShadow:false};

function hub(lab,x,y,z,radius,width,color,options) {
  const mesh = lab.mesh(new THREE.CylinderGeometry(radius,radius,width,32),color,[x,y,z],options);
  mesh.rotation.z = Math.PI / 2;
  return mesh;
}

function lens(lab,x,y,z,radius,color,options) {
  return lab.mesh(new THREE.CylinderGeometry(radius,radius,.095,36),color,[x,y,z],options);
}

function link(lab,start,end,radius,color) {
  const point = new THREE.Vector3(...start);
  const delta = new THREE.Vector3(...end).sub(point);
  const geometry = new THREE.CapsuleGeometry(radius,delta.length(),6,12);
  const mesh = lab.mesh(geometry,color,point.addScaledVector(delta,.5).toArray(),enamel);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
}

function pivotParts(lab,firstPart,position) {
  const pivot = new THREE.Group();
  pivot.position.set(...position);
  for(const part of lab.content.children.slice(firstPart)) {
    part.position.sub(pivot.position);
    pivot.add(part);
  }
  lab.content.add(pivot);
  return pivot;
}

function stage(lab) {
  lab.box(0,0,-.39,30,22,.16,'#1a2b42',{roughness:.92,castShadow:false});
  const grid = new THREE.GridHelper(28,40,'#3b647e','#2c4760');
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -.225;
  lab.content.add(grid);
  lab.cylinder(0,0,-.22,3.65,.24,'#2a4057',{roughness:.54,metal:.2});
  lab.cylinder(0,0,.02,3.5,.08,'#394e64',{roughness:.6,metal:.12});
  lab.mesh(new THREE.RingGeometry(3.29,3.33,80),'#5cc7c2',[0,0,.103],{lit:true,emissiveIntensity:.22,castShadow:false});
  lab.mesh(new THREE.RingGeometry(4.5,4.52,80),'#3b657f',[0,0,-.222],{castShadow:false});
}

function wheels(lab) {
  const wheel = {x:2.03,y:-.07,z:.99};
  const piece = new THREE.Object3D();
  const axles=[];
  for(const side of [-1,1]) {
    const x = wheel.x * side;
    const firstPart=lab.content.children.length;
    hub(lab,x,wheel.y,wheel.z,.86,.63,rubber,{roughness:.88});
    hub(lab,x+side*.323,wheel.y,wheel.z,.58,.09,metal,satin);
    hub(lab,x+side*.372,wheel.y,wheel.z,.465,.09,'#364e61',satin);
    hub(lab,x+side*.423,wheel.y,wheel.z,.322,.06,mint,{metal:.28,roughness:.34});
    hub(lab,x+side*.458,wheel.y,wheel.z,.185,.075,'#253d52',satin);
    const axle=pivotParts(lab,firstPart,[x,wheel.y,wheel.z]);
    const tread=new THREE.InstancedMesh(new THREE.BoxGeometry(.64,.23,.09),lab.material('#26353d',0,false,.87),16);
    for(let step=0;step<16;step++) {
      const angle=step*Math.PI/8;
      piece.position.set(0,Math.cos(angle)*.835,Math.sin(angle)*.835);
      piece.rotation.x=angle-Math.PI/2;
      piece.updateMatrix();
      tread.setMatrixAt(step,piece.matrix);
    }
    tread.castShadow = tread.receiveShadow = true;
    axle.add(tread);
    axles.push(axle);
  }
  const firstPart=lab.content.children.length;
  hub(lab,0,-1.39,.43,.33,.43,rubber,{roughness:.83});
  const caster=pivotParts(lab,firstPart,[0,-1.39,.43]);
  return {left:axles[0],right:axles[1],caster,radius:.86,halfTrack:wheel.x};
}

function arms(lab) {
  let greetingArm;
  for(const side of [-1,1]) {
    const shoulder=[side*1.52,.04,2.7];
    const elbow=[side*1.82,.13,2.15];
    const tip=[side*1.88,.87,2.23];
    hub(lab,...shoulder,.29,.31,'#415c72',satin);
    const firstPart=lab.content.children.length;
    link(lab,shoulder,elbow,.205,shell);
    lab.sphere(...elbow,.25,.25,.25,frame,{roughness:.42});
    link(lab,elbow,tip,.195,shell);
    for(const offset of [-.12,.12]) {
      const jaw=lab.box(tip[0]+offset,tip[1]+.17,tip[2]-.09,.12,.39,.17,frame,enamel);
      jaw.rotation.z=offset*1.3;
    }
    if(side===1) greetingArm=pivotParts(lab,firstPart,shoulder);
  }
  return greetingArm;
}

function head(lab) {
  lab.cylinder(0,0,3.09,.45,.43,frame,satin);
  lab.cylinder(0,0,3.17,.46,.09,mint,{metal:.24});
  const firstPart=lab.content.children.length;
  const eyes=[];
  roundedBox(lab,[0,0,3.43],[3.72,2.25,1.72],.28,shell,enamel);
  roundedBox(lab,[0,1.09,3.69],[3.29,.31,1.19],.13,'#132439',{roughness:.27});
  for(const side of [-1,1]) {
    const x=side*.74;
    lens(lab,x,1.255,4.31,.4,'#334e63',satin);
    const firstEyePart=lab.content.children.length;
    const ring=lab.mesh(new THREE.TorusGeometry(.265,.035,16,40),mint,[x,1.329,4.31],signal);
    ring.rotation.x=Math.PI/2;
    lens(lab,x,1.285,4.31,.225,'#67e8ee',signal);
    lab.sphere(x-.067,1.353,4.40,.065,.02,.048,'#e5ffff',signal);
    eyes.push(pivotParts(lab,firstEyePart,[x,1.329,4.31]));
    hub(lab,side*1.82,-.07,4.28,.38,.23,frame,satin);
    hub(lab,side*1.96,-.07,4.28,.265,.065,metal,satin);
  }
  roundedBox(lab,[0,1.25,3.93],[.53,.10,.082],.033,'#9ff5e2',signal);
  for(const x of [-.5,-.25,0,.25,.5]) lab.box(x,-1.122,4.05,.12,.035,.50,'#4f6478',{roughness:.65});
  lab.cylinder(.94,-.19,5.12,.22,.13,frame,satin);
  link(lab,[.94,-.19,5.22],[1.10,-.24,5.76],.055,metal);
  const beacon=lab.sphere(1.10,-.24,5.79,.103,.103,.103,mint,signal);
  return {joint:pivotParts(lab,firstPart,[0,0,3.43]),eyes,beacon};
}

export function buildPreviewRobot(lab) {
  stage(lab);
  const firstPart=lab.content.children.length;
  const drive=wheels(lab);
  roundedBox(lab,[0,0,.64],[3.58,2.79,.61],.16,frame,{roughness:.5});
  roundedBox(lab,[0,0,1.14],[3.62,2.88,.66],.17,shell,enamel);
  roundedBox(lab,[0,1.37,.93],[3.38,.21,.28],.09,frame,{roughness:.62});
  for(const x of [-1.2,1.2]) roundedBox(lab,[x,1.46,1.00],[.44,.10,.085],.036,mint,signal);
  roundedBox(lab,[0,-.07,1.64],[2.79,2.12,1.51],.22,shell,enamel);
  roundedBox(lab,[0,.96,1.94],[1.52,.20,.84],.085,frame,{roughness:.31});
  lens(lab,0,1.072,2.36,.21,mint,signal);
  for(const x of [-.43,.43]) lens(lab,x,1.066,2.36,.07,metal,satin);
  const arm=arms(lab);
  const {joint,eyes,beacon}=head(lab);
  const chassis=pivotParts(lab,firstPart,[0,0,0]);
  return seconds => {
    const cycle=seconds%8;
    const ease=(start,end)=>THREE.MathUtils.smoothstep(cycle,start,end);
    const distance=1.32*(ease(0,1.35)-ease(5.25,7.05));
    const turn=-.35*(ease(1.35,2.0)-ease(4.6,5.25));
    chassis.position.y=distance;
    chassis.rotation.z=turn;
    drive.left.rotation.x=-(distance-turn*drive.halfTrack)/drive.radius;
    drive.right.rotation.x=-(distance+turn*drive.halfTrack)/drive.radius;
    drive.caster.rotation.x=-distance/.33;

    const wave=ease(1.98,2.45)*(1-ease(3.78,4.45));
    arm.rotation.x=wave*(1.27+.18*Math.sin((cycle-2.45)*11));
    arm.rotation.z=-.33*wave;
    joint.rotation.z=.16*Math.sin(seconds*1.25);
    joint.rotation.y=.06*Math.sin(seconds*1.6);
    const blink=Math.min(Math.abs(cycle-2.35),Math.abs(cycle-5.16));
    for(const eye of eyes) eye.scale.z=.12+.88*THREE.MathUtils.smoothstep(blink,.025,.15);
    beacon.material.emissiveIntensity=.64+.34*(1-Math.cos(seconds*2.8));
  };
}
