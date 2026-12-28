import * as THREE from '/vendor/three.module.js';
import {RoomEnvironment} from '/vendor/RoomEnvironment.js';
import {MeshBVH, acceleratedRaycast} from '/vendor/three-mesh-bvh.js';
import {buildRepairBench, buildRepairParts, repairWireCurve} from './repair-models.js';
import {buildPreviewRobot} from './robot-model.js';
import {buildAutomationScene, buildWorkshopModule} from './automation-models.js';
import {createFxSystem} from './fx-3d.js';

function makeStudioBackdrop(){
  const c=document.createElement('canvas');c.width=1024;c.height=512;
  const ctx=c.getContext('2d');
  const g=ctx.createRadialGradient(512,210,30,512,265,640);
  g.addColorStop(0,'#1c3854');g.addColorStop(.55,'#112438');g.addColorStop(1,'#091423');
  ctx.fillStyle=g;ctx.fillRect(0,0,1024,512);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}

/* Offline WebGL renderer. Z is up, matching the original project coordinates. */
const palette=['#ff657c','#63cfff','#ffcf64','#a68aff','#4ce0ad','#ff9d65','#c7d7ff'];
const terminalRadius=.127;
let active=null;
const vec=p=>new THREE.Vector3(...p);

function makeGlowTexture(){
  const size=64, pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const radius=Math.hypot(x+.5-size/2,y+.5-size/2)/(size/2);
    const index=(y*size+x)*4;
    pixels[index]=pixels[index+1]=pixels[index+2]=255;
    pixels[index+3]=Math.round(255*Math.max(0,1-radius)**2.4);
  }
  const map=new THREE.DataTexture(pixels,size,size);
  map.minFilter=map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

function framedDistance(camera, target, direction, up, bounds) {
  const right=new THREE.Vector3().crossVectors(up,direction);
  const vertical=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
  const horizontal=vertical*camera.aspect;
  const corner=new THREE.Vector3();
  let distance=13;
  for(const box of bounds) {
    for(const x of [box.min.x,box.max.x]) for(const y of [box.min.y,box.max.y]) for(const z of [box.min.z,box.max.z]) {
      corner.set(x,y,z).sub(target);
      const reach=Math.max(Math.abs(corner.dot(right))/horizontal,Math.abs(corner.dot(up))/vertical);
      distance=Math.max(distance,corner.dot(direction)+reach*1.17);
    }
  }
  return distance;
}

class LabScene {
  constructor(canvas,dark,{preview=false}={}){
    this.canvas=canvas;this.dark=dark;this.preview=preview;this.signature='';this.labels=[];this.terminals=[];this.bodyMeshes=[];
    this.repairMode=dark&&!preview;
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,preview?1.5:2));
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    if(dark){this.renderer.shadowMap.autoUpdate=false;this.renderer.shadowMap.needsUpdate=true;}
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=this.repairMode?THREE.ACESFilmicToneMapping:THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=this.repairMode?1.12:dark?1.18:1.35;
    this.scene=new THREE.Scene();
    if(this.repairMode){
      this.backdropTex=makeStudioBackdrop();
      this.scene.background=this.backdropTex;
    }else{
      this.scene.background=new THREE.Color(dark?'#101e35':'#edf3fc');
    }
    this.camera=new THREE.PerspectiveCamera(38,1,.1,150);this.camera.up.set(0,0,1);
    this.scene.add(new THREE.HemisphereLight(dark?'#edf6ff':'#d7edff',dark?'#354b66':'#8796ac',this.repairMode ? 1.25 : dark ? 1.65 : 2.1));
    const key=new THREE.DirectionalLight(dark?'#fff3e4':'#fff0d2',this.repairMode?2.65:dark?2.65:3.5);key.position.set(-5,4,13);key.castShadow=true;
    key.shadow.mapSize.set(this.repairMode?2048:1024,this.repairMode?2048:1024);Object.assign(key.shadow.camera,{left:-12,right:12,top:12,bottom:-12,near:.1,far:40});key.shadow.bias=-.001;
    this.keyShadow=key.shadow;
    if(this.repairMode){key.shadow.normalBias=.018;key.shadow.bias=-.00035;}
    this.scene.add(key);
    const fill=new THREE.DirectionalLight(dark?'#8cd6ff':'#80dfff',this.repairMode ? 1.15 : dark ? .85 : 1.8);fill.position.set(6,-7,6);this.scene.add(fill);
    if(this.repairMode){
      const rim=new THREE.DirectionalLight('#62ebd2',.52);rim.position.set(-7,-5,4);this.scene.add(rim);
    }
    this.content=new THREE.Group();this.content.scale.y=-1;this.scene.add(this.content);
    this.fxRoot=new THREE.Group();this.fxRoot.scale.y=-1;this.scene.add(this.fxRoot);
    this.fx=this.repairMode?createFxSystem(this.fxRoot):null;
    this.flowGroup=new THREE.Group();this.flowGroup.scale.y=-1;this.scene.add(this.flowGroup);
    this.flowBeads=[];this.fxRaf=0;this.fxLast=0;
    if(this.repairMode){
      const warehouse=new RoomEnvironment(), pmrem=new THREE.PMREMGenerator(this.renderer);
      try {
        this.environment=pmrem.fromScene(warehouse,.035);
        this.scene.environment=this.environment.texture;
        this.scene.environmentRotation.x=Math.PI/2;
        this.scene.environmentIntensity=.72;
      } catch (error) {
        console.warn('Ortam yansımaları yüklenemedi.',error.message);
      } finally {
        warehouse.dispose();pmrem.dispose();
      }
      buildRepairBench(this);
      this.bench=new THREE.Group();
      this.bench.scale.copy(this.content.scale);
      this.bench.add(...this.content.children.slice());
      this.scene.add(this.bench);
    }
    this.ray=new THREE.Raycaster();this.pointer=new THREE.Vector2();
    if(!preview){this.resizeObserver=new ResizeObserver(()=>{this.resize();if(this.options)this.render(this.options);});this.resizeObserver.observe(canvas);}
    canvas.dataset.renderer='webgl';this.resize();
  }
  resize(){
    const rect=this.canvas.getBoundingClientRect(), width=rect.width||900;
    const height=(this.dark&&rect.height)||width/(this.dark?1000/560:1100/700);
    this.renderer.setSize(width,height,false);
    this.camera.aspect=width/height;this.camera.updateProjectionMatrix();
  }
  disposeTree(root){
    root.traverse(object=>{
      if(!object.isSprite)object.geometry?.dispose();
      if(!object.material)return;
      for(const material of Array.isArray(object.material)?object.material:[object.material]){
        if(material.map!==this.glowMap)material.map?.dispose();
        material.dispose();
      }
    });
  }
  clear(){
    this.disposeTree(this.content);this.content.clear();
    this.disposeTree(this.flowGroup);this.flowGroup.clear();this.flowBeads=[];
    this.labels=[];this.terminals=[];this.bodyMeshes=[];
  }
  material(color,metalness=.05,emissive=false,roughness=.48,emissiveIntensity=1.8){
    return new THREE.MeshStandardMaterial({color,roughness,metalness,emissive:emissive?color:'#000000',emissiveIntensity:emissive?emissiveIntensity:0});
  }
  mesh(geometry,color,p=[0,0,0],options={}){
    const material=options.clearcoat ? new THREE.MeshPhysicalMaterial({
      color,metalness:options.metal??0,roughness:options.roughness??.48,
      clearcoat:options.clearcoat,clearcoatRoughness:options.clearcoatRoughness??.25,
      emissive:options.lit?color:'#000000',emissiveIntensity:options.lit?(options.emissiveIntensity??1.8):0,
      opacity:options.opacity??1,transparent:(options.opacity??1)<1
    }) : this.material(color,options.metal||0,options.lit,options.roughness,options.emissiveIntensity);
    const m=new THREE.Mesh(geometry,material);m.position.set(...p);m.castShadow=options.castShadow??true;m.receiveShadow=true;
    if(options.id)m.userData.objectId=options.id;if(options.wire!==undefined)m.userData.wire=options.wire;
    if(options.control)m.userData.control=options.control;
    this.content.add(m);if(options.id)this.bodyMeshes.push(m);return m;
  }
  box(x,y,z,w,d,h,color,options={}){return this.mesh(new THREE.BoxGeometry(w,d,h),color,[x,y,z+h/2],options);}
  cylinder(x,y,z,r,h,color,options={}){const m=this.mesh(new THREE.CylinderGeometry(r,r,h,24),color,[x,y,z+h/2],options);m.rotation.x=Math.PI/2;return m;}
  sphere(x,y,z,rx,ry,rz,color,options={}){const m=this.mesh(new THREE.SphereGeometry(1,24,16),color,[x,y,z],options);m.scale.set(rx,ry,rz);return m;}
  glow(position,color,width,height,opacity=.8){
    this.glowMap??=makeGlowTexture();
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:this.glowMap,color,opacity,
      blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false}));
    glow.position.set(...position);
    glow.scale.set(width,height,1);
    glow.renderOrder=4;
    this.content.add(glow);
  }
  cable(a,b,color,index,radius=.055){const distance=vec(a).distanceTo(vec(b)),height=Math.min(1.35,.35+distance*.12),mid=a.map((v,i)=>(v+b[i])/2);mid[2]+=height;mid[1]+=.25+(index%3)*.15;
    const curve=new THREE.CatmullRomCurve3([vec(a),vec(mid),vec(b)]);
    return this.mesh(new THREE.TubeGeometry(curve,28,radius,8,false),color,[0,0,0],{wire:index});
  }
  label(text,p,color='#ddf9ff',compact=false){
    text=text.replace('Direnç ','R').replace('Anahtar ','SW ');
    const cv=document.createElement('canvas'),ctx=cv.getContext('2d');ctx.font='bold 22px system-ui';cv.width=Math.max(compact?34:62,Math.min(220,Math.ceil(ctx.measureText(text).width)+(compact?10:18)));cv.height=40;
    ctx.textAlign='center';ctx.font='bold 22px system-ui';
    if(compact){
      ctx.strokeStyle='#102038';ctx.lineJoin='round';ctx.lineWidth=4;
      ctx.strokeText(text,cv.width/2,28,cv.width-8);
    }else{
      ctx.fillStyle=this.dark?'#10243eea':'#ffffffed';ctx.beginPath();ctx.roundRect(1,1,cv.width-2,38,8);ctx.fill();
    }
    ctx.fillStyle=this.dark?color:'#1f3856';ctx.fillText(text,cv.width/2,28,cv.width-(compact?8:10));
    const texture=new THREE.CanvasTexture(cv);texture.colorSpace=THREE.SRGBColorSpace;
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:false,transparent:true,toneMapped:false}));
    sprite.position.set(p[0],p[1],p[2]+.48);sprite.userData.aspect=cv.width/cv.height;sprite.scale.set(1.65,.335,1);sprite.renderOrder=10;this.content.add(sprite);return sprite;
  }
  terminal(id,p,label,back,selected,compact=false){
    const color=selected?'#ffd368':this.dark&&id.endsWith('+')?'#fe7980':this.dark?'#63d9eb':'#71eff5';
    const m=this.sphere(...p,terminalRadius,terminalRadius,terminalRadius,color,{metal:.07,roughness:.35,castShadow:false});m.userData.terminal=id;
    const sprite=this.repairMode&&rpowerPorts.includes(id)?null:this.label(label,p,selected?'#ffe18a':'#ddf9ff',compact);
    this.terminals.push({id,p,back,mesh:m,sprite});
  }
  floor(){
    this.box(0,0,-.4,17,13,.2,this.dark?'#173954':'#dbeaf4');
    const grid=new THREE.GridHelper(16,32,this.dark?'#3d7396':'#88b2c8',this.dark?'#284a65':'#bdd2df');grid.rotation.x=Math.PI/2;grid.position.z=-.285;this.content.add(grid);
  }
  roof(x,y,z,w,d,h,color,id){
    const points=[[-w/2,-d/2,0],[w/2,-d/2,0],[0,-d/2,h],[-w/2,d/2,0],[w/2,d/2,0],[0,d/2,h]];
    let geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));geom.setIndex([0,2,1,3,4,5,0,3,5,0,5,2,1,2,5,1,5,4,0,1,4,0,4,3]);
    if(this.repairMode)geom=geom.toNonIndexed();
    geom.computeVertexNormals();return this.mesh(geom,color,[x,y,z],{id});
  }
  repair(config,state){
    this.partGroups=new Map();
    this.partMeshes=[];
    for(const part of config.parts){
      const start=this.content.children.length;
      if(part.pins){
        buildWorkshopModule(this,part.origin,config.base.ports,state.experiment!==config.automation.steps.length);
      }else{
        buildRepairParts(this,{...config.base,parts:[part.origin]},state);
      }
      // Keep meshes, leads and emissive details together under a single pivot.
      const group=new THREE.Group();
      for(const child of this.content.children.slice(start)){
        child.position.x-=part.origin.x;
        child.position.y-=part.origin.y;
        child.userData.part=part.key;
        if(child.isMesh)this.partMeshes.push(child);
        group.add(child);
      }
      this.content.add(group);
      this.partGroups.set(part.key,group);
    }
    this.applyAutomation=null;
    if(config.automation){
      this.applyAutomation=buildAutomationScene(this,config.automation.kind);
      this.applyAutomation(rmachineFrame(),state.experiment!==null,performance.now());
    }
    this.repairMeshes=[...this.partMeshes,...this.content.children.filter(object=>object.isMesh)];
    this.wirePickTargets=[...this.repairMeshes,
      ...this.bench.children.filter(object=>object.isMesh&&!object.isInstancedMesh)];
    this.repairCablePaths=[];
    this.cables=state.w.map((wire,index)=>{
      const tube=this.mesh(new THREE.BufferGeometry(),rwireColor(wire,index),undefined,
        {wire:index,roughness:.42,clearcoat:.30,clearcoatRoughness:.26});
      const hit=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({visible:false}));
      hit.userData.wire=index;
      hit.raycast=acceleratedRaycast;
      this.content.add(hit);
      this.wirePickTargets.push(hit);
      return {tube,hit};
    });
    for(const port of Object.values(config.ports)){
      this.terminal(port.id,port.p,port.short??port.label,port.back,false,Boolean(config.automation));
      this.terminals.at(-1).mesh.userData.part=port.owner;
    }
    this.repairPose=null;
  }
  updateWorkbench(config,state){
    const pose=JSON.stringify(rlayout());
    const changed=pose!==this.repairPose;
    if(changed){
      this.repairPose=pose;
      for(const part of config.parts){
        const group=this.partGroups.get(part.key);
        group.position.set(part.x,part.y,0);
        group.rotation.z=part.angle;
      }
      for(const t of this.terminals){
        t.p=config.ports[t.id].p;
        t.mesh.position.set(...t.p);
      }
      this.renderer.shadowMap.needsUpdate=true;
    }
    state.w.forEach(([a,b],index)=>{
      const cable=this.cables[index],{tube,hit}=cable;
      tube.material.color.set(rwireColor([a,b],index));
      const start=config.ports[a],end=config.ports[b];
      if(changed&&(start.p!==cable.a||end.p!==cable.b)){
        cable.a=start.p;cable.b=end.p;
        const path=repairWireCurve(start,end,index,config.parts);
        cable.path=path;
        cable.flowCurve=path;
        this.repairCablePaths[index]=path.getPoints(20).map(point=>point.toArray());
        tube.geometry.dispose();
        tube.geometry=new THREE.TubeGeometry(path,48,.063,12,false);
      }
      // Hit volumes are only needed for paint/erase. Skip BVH builds during drags.
      if(cable.path&&state.mode!=='move'){
        hit.geometry.dispose();
        hit.geometry=new THREE.TubeGeometry(cable.path,32,.145,7,false);
        hit.geometry.boundsTree=new MeshBVH(hit.geometry);
        cable.path=null;
      }
    });
    if(changed)this.boundsPending=true;
    if(this.boundsPending&&(!state.drag?.placement||!this.repairBounds)){
      this.boundsPending=false;
      this.content.updateWorldMatrix(true,true);
      const bounds=new THREE.Box3();
      for(const item of this.repairMeshes)bounds.expandByObject(item);
      for(const cable of this.cables)bounds.expandByObject(cable.tube);
      this.repairBounds=[new THREE.Box3(vec([-6.10,-4.08,-.17]),vec([6.10,4.08,.35])),bounds];
    }
  }
  studio(project,selected,lit){
    this.floor();const objects=project.content.objects,byId=id=>objects.find(o=>o.id===id);
    for(const o of objects){
      const parent=byId(o.parent),pa=(parent?.rot||0)*Math.PI/180;
      const p=parent?[parent.x+o.x*Math.cos(pa)-o.y*Math.sin(pa),parent.y+o.x*Math.sin(pa)+o.y*Math.cos(pa),parent.z+parent.h+o.z]:[o.x,o.y,o.z];
      const [x,y,z]=p,w=o.w??o.size??2,d=o.d??o.size??2,h=o.h??o.size??2;let mesh;
      if(['cube','battery','resistor','switch'].includes(o.type))mesh=this.box(x,y,z,w,d,h,o.color,{id:o.id});
      if(o.type==='cylinder'||o.type==='cone'){mesh=this.mesh(new THREE.CylinderGeometry(o.type==='cone'?0:w/2,w/2,h,32),o.color,[x,y,z+h/2],{id:o.id});mesh.rotation.x=Math.PI/2;mesh.scale.z=d/w;}
      if(o.type==='sphere'||o.type==='led')mesh=this.sphere(x,y,z+h/2,w/2,d/2,h/2,o.color,{id:o.id,lit:lit.includes(o.id)});
      if(o.type==='roof')mesh=this.roof(x,y,z,w,d,h,o.color,o.id);
      if(o.type==='wedge'){const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute([-w/2,-d/2,0,w/2,-d/2,0,-w/2,-d/2,h,-w/2,d/2,0,w/2,d/2,0,-w/2,d/2,h],3));geom.setIndex([0,2,1,3,4,5,0,3,5,0,5,2,1,2,5,1,5,4,0,1,4,0,4,3]);geom.computeVertexNormals();mesh=this.mesh(geom,o.color,p,{id:o.id});}
      if(o.type==='tube'){mesh=this.mesh(new THREE.TorusGeometry(w*.38,w*.12,12,40),o.color,[x,y,z+h/2],{id:o.id});mesh.scale.set(1,d/w,h/(w*.24));}
      if(mesh){if(o.type==='cube'||o.type==='battery'||o.type==='resistor'||o.type==='switch'||o.type==='roof'||o.type==='wedge')mesh.rotation.z=((o.rot||0)+(parent?.rot||0))*Math.PI/180;
        if(o.id===selected){const helper=new THREE.BoxHelper(mesh,'#5985ff');this.content.add(helper);}}
      if(['battery','led','resistor','switch'].includes(o.type)){
        const a=((o.rot||0)+(parent?.rot||0))*Math.PI/180;
        if(o.type==='switch'){
          const on=studioSwitchOn(o);
          const rocker=this.box(x,y,z+h,w*.68,d*.68,h*.24,studioSwitchColor(on),
            {id:o.id,control:'switch',roughness:.45});
          const tilt=Math.min(.24,h*.55/w);
          rocker.rotation.set(0,on?-tilt:tilt,a,'ZYX');
        }
        const labels=['battery','led'].includes(o.type)?['+','-']:['a','b'];
        labels.forEach((label,i)=>{const dx=(i?1:-1)*(w/2+.13);this.terminal(o.id+':'+label,[x+dx*Math.cos(a),y+dx*Math.sin(a),z+h*.22],label,false,false);});
      }
    }
    project.content.wires.forEach(([a,b],i)=>{const A=this.terminals.find(t=>t.id===a),B=this.terminals.find(t=>t.id===b);if(A&&B)this.cable(A.p,B.p,palette[i%palette.length],i,.035);});
  }
  render(options){
    this.options=options;const {theta,elev,zoom}=options;
    if(options.signature!==this.signature){
      this.clear();options.build(this);this.signature=options.signature;
      if(this.dark)this.renderer.shadowMap.needsUpdate=true;
    }
    if(this.repairMode)this.updateWorkbench(rconf,rr);
    if(options.machineFrame)this.applyAutomation(options.machineFrame,options.machineEnabled,performance.now());
    const targetHeight=this.repairMode?Math.max(.36,this.repairBounds[1].max.z*.42*Math.cos(elev)):this.preview?2.65:1.5;
    const target=options.focus?vec(options.focus):new THREE.Vector3(0,0,targetHeight);
    const direction=new THREE.Vector3(Math.sin(theta)*Math.cos(elev),-Math.cos(theta)*Math.cos(elev),Math.sin(elev));
    if(this.dark)this.camera.up.set(-Math.sin(theta)*Math.sin(elev),Math.cos(theta)*Math.sin(elev),Math.cos(elev));
    const distance=(options.focus?10:this.repairMode?framedDistance(this.camera,target,direction,this.camera.up,this.repairBounds):this.dark?17.4:24)/zoom;
    this.camera.position.copy(target).addScaledVector(direction,distance);
    this.baseCameraPos=this.camera.position.clone();
    if(this.fx){
      this.camera.position.add(this.fx.getShakeOffset());
    }
    this.camera.lookAt(target);this.camera.updateMatrixWorld();
    const labelUp=new THREE.Vector3(0,1,0).applyQuaternion(this.camera.quaternion);
    labelUp.y*=-1;
    for(const terminal of this.terminals){
      const {id,p,mesh,sprite}=terminal;
      const show=!terminal.back||rvisible(rconf.ports[id]);
      mesh.visible=show;
      if(this.repairMode){
        const selected=options.pick===id;
        mesh.material.color.set(selected?'#ffd468':id.endsWith('+')?'#f77780':'#5bddf3');
        mesh.scale.setScalar(terminalRadius*(selected?1.20:1));
      }
      if(!sprite)continue;
      sprite.visible=show&&(this.repairMode?!['move','paint'].includes(rr.mode):this.dark||mode==='wire');
      const distance=this.camera.position.distanceTo(new THREE.Vector3(p[0],-p[1],p[2]));
      const height=18*2*distance*Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2))/(this.canvas.clientHeight||400);
      sprite.scale.set(height*sprite.userData.aspect,height,1);
      if(this.dark)sprite.position.set(...p).addScaledVector(labelUp,-height*.88);
    }
    this.renderer.render(this.scene,this.camera);
    if(this.dark&&!this.preview)this.updateRepairTargets();
    if(this.repairMode)this.syncFlowAndFx();
  }
  syncFlowAndFx(){
    const energized=Boolean((rr.lit&&rr.lit.length)||rr.solved||(rconf.automation&&rr.experiment!==null));
    if(energized&&this.cables?.length&&this.flowBeads.length!==this.cables.length){
      this.disposeTree(this.flowGroup);this.flowGroup.clear();this.flowBeads=[];
      this.glowMap??=makeGlowTexture();
      const geo=new THREE.SphereGeometry(.075,10,8);
      for(let i=0;i<this.cables.length;i++){
        const bead=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.9,toneMapped:false}));
        const halo=new THREE.Sprite(new THREE.SpriteMaterial({
          map:this.glowMap,color:'#7ef7d6',transparent:true,opacity:.82,
          blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false
        }));
        halo.scale.set(.38,.38,1);
        bead.add(halo);
        this.flowGroup.add(bead);
        this.flowBeads.push({bead,offset:i*.21});
      }
    }
    for(const item of this.flowBeads)item.bead.visible=energized;
    if((energized&&this.flowBeads.length)||this.fx?.isActive()){
      this.wakeFxLoop();
    }
  }
  wakeFxLoop(){
    if(this.fxRaf)return;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(reduced&&!this.fx?.isActive())return;
    this.fxLast=0;
    const loop=now=>{
      this.fxRaf=0;
      const dt=this.fxLast?Math.min(.05,(now-this.fxLast)/1000):.016;
      this.fxLast=now;
      const fxAlive=this.fx?this.fx.step(dt):false;
      const energized=Boolean((rr.lit&&rr.lit.length)||rr.solved||(rconf.automation&&rr.experiment!==null));
      let flowAlive=false;
      if(energized&&!reduced&&this.cables){
        for(let i=0;i<this.flowBeads.length;i++){
          const curve=this.cables[i]?.flowCurve;
          if(!curve)continue;
          const t=((now*.00072+this.flowBeads[i].offset)%1);
          curve.getPointAt(t,this.flowBeads[i].bead.position);
          this.flowBeads[i].bead.visible=true;
          flowAlive=true;
        }
      }
      if(this.options){
        if(this.baseCameraPos&&this.fx){
          this.camera.position.copy(this.baseCameraPos).add(this.fx.getShakeOffset());
        }
        this.renderer.render(this.scene,this.camera);
      }
      if(fxAlive||flowAlive)this.fxRaf=requestAnimationFrame(loop);
    };
    this.fxRaf=requestAnimationFrame(loop);
  }
  triggerFx(kind,targetKey){
    if(!this.fx)return;
    let pos=[0,0,1.0];
    if(targetKey&&rconf){
      if(targetKey==='battery'){
        const p=rconf.parts.find(x=>x.type==='battery');
        if(p)pos=[p.x+.6,p.y,1.05];
      }else if(targetKey==='sensor'){
        const p=rconf.parts.find(x=>x.type==='sensor');
        if(p)pos=[p.x,p.y,1.05];
      }else if(targetKey==='center'){
        pos=[0,0,1.6];
      }else{
        const p=rconf.parts.find(x=>x.id===targetKey||x.key===targetKey);
        if(p)pos=[p.x,p.y,1.25];
        else{
          const port=rconf.ports[targetKey+'+']||rconf.ports[targetKey+'a'];
          if(port)pos=[port.p[0],port.p[1],port.p[2]+.35];
        }
      }
    }
    this.fx.trigger(kind,pos,{scale:1.15});
    this.wakeFxLoop();
  }
  updateRepairTargets(){
    const visible=this.terminals.filter(t=>t.mesh.visible);
    rr.ports=visible.map(({id,p})=>{const [x,y]=this.project(p);return {id,x,y};});
    const terminalLabels=visible.filter(({sprite})=>sprite?.visible).map(({sprite})=>({
      point:this.project(sprite.position.toArray()),
      labelWidth:18*sprite.userData.aspect,
      labelHeight:18
    }));
    const wireSegments=this.repairCablePaths.flatMap(path=>{
      const points=path.map(point=>this.project(point));
      return points.slice(1).map((b,i)=>({a:points[i],b}));
    });
    rpositionParts(this.canvas,p=>this.project(p),terminalLabels,wireSegments);
  }
  project(p){const q=new THREE.Vector3(p[0],-p[1],p[2]).project(this.camera);return [(q.x+1)/2*this.canvas.width,(1-q.y)/2*this.canvas.height,q.z];}
  rayAt(p){this.pointer.set(p[0]/this.canvas.width*2-1,1-p[1]/this.canvas.height*2);this.ray.setFromCamera(this.pointer,this.camera);return this.ray;}
  pickWire(p){
    const ray=this.rayAt(p);
    ray.firstHitOnly=true;
    return ray.intersectObjects(this.wirePickTargets,false)[0]?.object.userData.wire;
  }
  pickRepairControl(p){
    return this.rayAt(p).intersectObjects(this.repairMeshes,false)[0]?.object.userData.control;
  }
  hit(p){return this.rayAt(p).intersectObjects(this.content.children,true).find(h=>h.object.visible&&(h.object.userData.objectId||h.object.userData.terminal||h.object.userData.wire!==undefined));}
  plane(p,z){const target=new THREE.Vector3();return this.rayAt(p).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),-z),target)?[target.x,-target.y]:[0,0];}
  dispose(){cancelAnimationFrame(this.fxRaf);this.resizeObserver?.disconnect();this.fx?.dispose();this.clear();if(this.bench)this.disposeTree(this.bench);this.backdropTex?.dispose();this.glowMap?.dispose();this.environment?.dispose();this.keyShadow.dispose();this.renderer.dispose();this.renderer.forceContextLoss();}
}

function use(canvas,dark){if(active?.canvas!==canvas){active?.dispose();active=new LabScene(canvas,dark);}return active;}
const legacyRepair=rdraw,legacyStudio=drawScene,legacyUnproject=unproject;
let disabled=false;
rdraw=function(){const canvas=$('#rscene');if(!canvas)return;
  if(disabled){canvas.dataset.renderer='fallback';legacyRepair();$('.rlabel').textContent='TEMEL 3B · WEBGL KULLANILAMIYOR';return;}
  try {
    const lab=use(canvas,true);
    rr.plane=(p,z)=>lab.plane(p,z);
    lab.render({theta:rr.theta,elev:rr.elev,zoom:rr.zoom,pick:rr.pick,focus:rr.focus,
      machineFrame:rconf.automation?rmachineFrame():null,machineEnabled:rr.experiment!==null,
      signature:JSON.stringify([rr.i,rr.w,rr.sw,rr.lit,rr.experiment===rconf.automation?.steps.length]),
      build:s=>s.repair(rconf,rr)});
    $('.rlabel').textContent='WEBGL · GERÇEK 3B ATÖLYE';
    rmachineFanFrame();
  } catch(error){fallback(error,canvas,true);}
};
drawScene=function(){const canvas=$('#scene');if(!canvas)return;
  if(disabled){canvas.dataset.renderer='fallback';legacyStudio();$('.canvaslabel').textContent='TEMEL 3B · WEBGL KULLANILAMIYOR';return;}
  try{const lab=use(canvas,false),lit=circuit().lit;
    lab.render({theta:angle,elev:Math.max(.015,elev),zoom,signature:JSON.stringify([project.content,selected,mode,lit]),build:s=>s.studio(project,selected,lit)});
    pins=lab.terminals.map(t=>({id:t.id,p:lab.project(t.p),label:t.id.split(':')[1]}));
    hit=project.content.objects.map(o=>({id:o.id,p:lab.project(pos(o))}));
    $('.canvaslabel').innerHTML='GERÇEK 3B ATÖLYE <span>· 1 birim = 10 mm</span>';
  }catch(error){fallback(error,canvas,false);}
};
unproject=function(p,z){if(active&&!active.dark&&!disabled){return active.plane(p,z).map(v=>Math.round(v*2)/2);}return legacyUnproject(p,z);};
function fallback(error,canvas,dark){
  // A 2D canvas cannot reuse a canvas that already owns a WebGL context.
  active?.dispose();active=null;disabled=true;const replacement=canvas.cloneNode(true);delete replacement.dataset.renderer;canvas.replaceWith(replacement);
  console.warn('WebGL kullanılamıyor; temel 3B görünüm etkin.',error.message);
  if(dark){repair();$('.rlabel').textContent='TEMEL 3B · WEBGL KULLANILAMIYOR';}else studio();
  toast('Bu bilgisayarda WebGL kullanılamıyor. Temel 3B görünüm açıldı.');
}
window.Robo3D={
  dispose(){active?.dispose();active=null;},
  get mode(){return disabled?'fallback':'webgl';},
  reuseRepairCanvas(canvas){return active?.repairMode&&active.canvas===canvas;},
  pickPart(canvas,p){
    if(!active?.repairMode||active.canvas!==canvas)return;
    const targets=[...active.partMeshes,...active.terminals.filter(t=>t.mesh.visible).map(t=>t.mesh)];
    const hit=active.rayAt(p).intersectObjects(targets,false)[0];
    if(hit)return {key:hit.object.userData.part,z:hit.point.z};
  },
  pickRepairWire(p){if(active?.repairMode)return active.pickWire(p);},
  pickRepairControl(canvas,p){if(active?.repairMode&&active.canvas===canvas)return active.pickRepairControl(p);},
  triggerRepairFx(kind,target){if(active?.repairMode)active.triggerFx(kind,target);},
  pickStudio(canvas,p){if(active?.canvas===canvas&&!active.dark)return active.hit(p)?.object.userData;},
  createAuthPreview(canvas,state){
    if(disabled)return null;
    const lab=new LabScene(canvas,true,{preview:true});
    let pose, lastTime;
    return {
      resize:()=>lab.resize(),
      draw(time){
        if(pose && time!==lastTime){
          pose(time);
          lab.renderer.shadowMap.needsUpdate=true;
        }
        lab.render({theta:state.theta,elev:state.elev,zoom:1.24,
          signature:'auth-preview-robot',build(scene){
            pose=buildPreviewRobot(scene);
            pose(time);
          }
        });
        lastTime=time;
      },
      dispose:()=>lab.dispose()
    };
  }
};
