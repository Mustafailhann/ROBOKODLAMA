import * as THREE from '/vendor/three.module.js';
import {boardVias, bottomTraces, mountHoles, topTraces} from './uno-layout.js';

// Arduino UNO R3 A000066, through-hole variant. Use the published dimensions
// and connectors from the Rev3e board design. Scene units are set by the caller.
const width = 68.58;
const depth = 53.34;
const pcbHeight = 1.60;
const headerTop = pcbHeight + 8.50;
const pitch = 2.54;
const headerRows = [
  {x:18.796,y:50.80,ids:['SCL','SDA','AREF','GND_D','D13','D12','D11','D10','D9','D8']},
  {x:45.72,y:50.80,ids:['D7','D6','D5','D4','D3','D2','D1','D0']},
  {x:27.94,y:2.54,ids:['NC','IOREF','RESET','3V3','5V','GND','GND_2','VIN']},
  {x:50.80,y:2.54,ids:['A0','A1','A2','A3','A4','A5']}
];
const pwm = new Set(['D3','D5','D6','D9','D10','D11']);
const namedPins = {
  SCL:['SCL','I²C saat hattı'],SDA:['SDA','I²C veri hattı'],
  AREF:['AREF','Analog ölçüm için referans gerilimi'],
  GND_D:['GND','Toprak ve ortak dönüş'],GND:['GND','Toprak ve ortak dönüş'],
  GND_2:['GND','Toprak ve ortak dönüş'],
  NC:['NC','Bu uç bağlı değil'],IOREF:['IOREF','Giriş ve çıkış gerilim referansı'],
  RESET:['RESET','Kartı yeniden başlatma girişi'],VIN:['VIN','Harici besleme girişi'],
  '3V3':['3.3V','3,3 volt besleme çıkışı'],'5V':['5V','5 volt besleme çıkışı'],
  D0:['D0 · RX','Seri haberleşme girişi'],D1:['D1 · TX','Seri haberleşme çıkışı'],
  D13:['D13','Dijital pin. Kart üzerindeki L LED’i bu pine bağlı.']
};

function pinInfo(id){
  const named = namedPins[id];
  if(named)return {id,label:named[0],description:named[1]};
  if(id.startsWith('A'))return {id,label:id,description:'Analog giriş'};
  return {id,label:id,description:pwm.has(id)?'Dijital pin · PWM çıkışı destekler':'Dijital giriş veya çıkış'};
}
const positions = headerRows.flatMap(({x,y,ids})=>ids.map((id,i)=>({id,x:x+i*pitch,y})));

function pcbOutline(){
  const board = new THREE.Shape();
  board.moveTo(1,0);
  board.lineTo(65.04,0);
  board.quadraticCurveTo(66.04,0,66.04,1);
  board.lineTo(66.04,2.54);
  board.lineTo(width,5.08);
  board.lineTo(width,37.846);
  board.lineTo(66.04,40.386);
  board.lineTo(66.04,51.816);
  board.lineTo(64.516,depth);
  board.lineTo(1,depth);
  board.quadraticCurveTo(0,depth,0,52.34);
  board.lineTo(0,1);
  board.quadraticCurveTo(0,0,1,0);
  for(const [x,y,diameter] of mountHoles){
    const hole=new THREE.Path();
    hole.absarc(x,y,diameter/2,0,Math.PI*2,true);
    board.holes.push(hole);
  }
  return board;
}
function mappedFace(shape){
  const geometry=new THREE.ShapeGeometry(shape,20);
  const pos=geometry.getAttribute('position'),uv=geometry.getAttribute('uv');
  for(let index=0;index<pos.count;index++)uv.setXY(index,pos.getX(index)/width,pos.getY(index)/depth);
  return geometry;
}
function canvasTexture(w,h,paint){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  paint(canvas.getContext('2d'),w,h);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}
function circuitFinish(bottom){
  return canvasTexture(1536,1200,(ctx,w,h)=>{
    const px=x=>x/width*w;
    const py=y=>(1-y/depth)*h;
    const gradient=ctx.createLinearGradient(0,0,w*.72,h);
    gradient.addColorStop(0,bottom?'#005969':'#005d6e');
    gradient.addColorStop(.47,bottom?'#005161':'#005165');
    gradient.addColorStop(1,bottom?'#00363f':'#003b4b');
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,w,h);
    ctx.lineCap='round';
    const traces=bottom?bottomTraces:topTraces;
    // Copper shows faintly under the solder mask. The bright layer is silk ink.
    for(const [x1,y1,x2,y2,track] of traces){
      ctx.beginPath();ctx.moveTo(px(x1),py(y1));ctx.lineTo(px(x2),py(y2));
      ctx.strokeStyle=bottom?'#0b6872':'#0b596d';
      ctx.lineWidth=Math.max(1.4,px(track)*1.7);
      ctx.stroke();
      ctx.strokeStyle=bottom?'#1a7680':'#0e6775';
      ctx.lineWidth=Math.max(1,px(track)*.88);
      ctx.stroke();
    }
    const dot=(x,y,r,color)=>{
      ctx.beginPath();ctx.arc(px(x),py(y),px(r),0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
    };
    for(const [x,y] of boardVias){
      dot(x,y,.35,bottom?'#367a81':'#25707b');
      dot(x,y,.14,bottom?'#123a49':'#163944');
    }
    const letters=(text,x,y,size,{tilt=0,bold=false,align='center',color='#eef5ea'}={})=>{
      ctx.save();
      ctx.translate(px(x),py(y));ctx.rotate(tilt);
      ctx.fillStyle=color;ctx.font=`${bold?'700 ':'600 '}${px(size)}px system-ui,sans-serif`;
      ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(text,0,0);
      ctx.restore();
    };
    const markLine=(x,y,endY)=>{
      ctx.lineWidth=px(.19);ctx.strokeStyle='#e2f1e5';
      ctx.beginPath();ctx.moveTo(px(x-.64),py(y));ctx.lineTo(px(x-.64),py(endY));ctx.stroke();
    };
    for(const {id,x,y} of positions){
      if(bottom){
        dot(x,y,.74,'#c5d3ca');
        dot(x,y,.30,'#627f85');
        continue;
      }
      const digital=y>depth/2;
      const printed=id.startsWith('D') ? (pwm.has(id)?'~':'')+id.slice(1) : id.startsWith('GND')?'GND':id==='NC'?'':id;
      letters(printed,x,y+(digital?-4.45:4.25),digital?1.47:1.36,{tilt:digital?Math.PI/2:-Math.PI/2,bold:true});
    }
    for(const [x,y,d] of mountHoles){
      ctx.strokeStyle=bottom?'#5ba3a8':'#a7c9be';ctx.lineWidth=px(.27);
      ctx.beginPath();ctx.arc(px(x),py(y),px(d*.65),0,Math.PI*2);ctx.stroke();
    }
    if(bottom){
      letters('UNO R3',34,29,6.2,{bold:true,color:'#b3cfcb'});
      letters('A000066',34,23,2.4,{color:'#b3cfcb'});
      return;
    }
    letters('DIGITAL',44.8,43.0,2.30,{bold:true});
    letters('PWM ~',56.1,43.0,1.6);
    letters('POWER',36.4,9.5,2.05,{bold:true});
    letters('ANALOG IN',57.0,9.5,2.05,{bold:true});
    letters('TX',62.0,46.99,.91);
    letters('RX',64.1,46.99,.91);
    letters('RESET',6.5,45.6,1.33,{bold:true});
    letters('ON',58.45,38.55,1.26,{bold:true});
    letters('TX',25.7,36.58,1.16,{bold:true});
    letters('RX',25.7,34.27,1.16,{bold:true});
    letters('L',25.9,42.16,1.32,{bold:true});
    letters('ICSP',61.15,27.90,1.12,{tilt:-Math.PI/2});
    letters('ICSP',18.15,43.25,1.0);
    letters('UNO',43.0,35.0,8.0,{bold:true});
    letters('R3',50.6,28.7,3.27,{bold:true});
    for(const [x,y] of [[1.5,28.9],[34.1,24.8],[55.1,31.5],[22.8,10.2]])markLine(x,y,y-1.8);
  });
}
function surfaceMark(parent,text,x,y,z,w,h,color='#c6c9c1'){
  const texture=canvasTexture(512,104,(ctx,tx,ty)=>{
    ctx.font='640 39px system-ui,sans-serif';ctx.textBaseline='middle';ctx.textAlign='center';
    ctx.fillStyle=color;ctx.fillText(text,tx/2,ty/2,tx-14);
  });
  const mark=new THREE.Mesh(new THREE.PlaneGeometry(w,h),
    new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false}));
  mark.position.set(x,y,z);
  parent.add(mark);
}
function box(parent,material,[x,y,z],[w,d,h]){
  const shape=new THREE.Mesh(new THREE.BoxGeometry(w,d,h),material);
  shape.position.set(x,y,z+h/2);
  shape.castShadow=true;
  shape.receiveShadow=true;
  parent.add(shape);
  return shape;
}
function roundedRect(w,d,r){
  const shape=new THREE.Shape(), x=w/2,y=d/2;
  shape.moveTo(-x+r,-y);shape.lineTo(x-r,-y);
  shape.quadraticCurveTo(x,-y,x,-y+r);shape.lineTo(x,y-r);
  shape.quadraticCurveTo(x,y,x-r,y);shape.lineTo(-x+r,y);
  shape.quadraticCurveTo(-x,y,-x,y-r);shape.lineTo(-x,-y+r);
  shape.quadraticCurveTo(-x,-y,-x+r,-y);
  return shape;
}
function extrude(parent,shape,height,material,x,y,z,bevel=0){
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:bevel>0,
    bevelSegments:2,bevelThickness:bevel,bevelSize:bevel,steps:1,curveSegments:10});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}
function rounded(parent,material,[x,y,z],[w,d,h],radius=.35,bevel=.055){
  return extrude(parent,roundedRect(w,d,radius),h,material,x,y,z,bevel);
}
function cylinder(parent,material,[x,y,z],radius,height,axis='z'){
  const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,height,30),material);
  if(axis==='x'){
    mesh.rotation.z=Math.PI/2;
    mesh.position.set(x+height/2,y,z);
  }else{
    mesh.rotation.x=Math.PI/2;
    mesh.position.set(x,y,z+height/2);
  }
  mesh.castShadow=true;mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}
function repeatedBoxes(parent,material,parts){
  if(!parts.length)return;
  const multi=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),material,parts.length);
  const stamp=new THREE.Object3D();
  for(const [index,[x,y,z,w,d,h,turn=0]] of parts.entries()){
    stamp.position.set(x,y,z+h*.5);stamp.scale.set(w,d,h);stamp.rotation.z=turn;stamp.updateMatrix();
    multi.setMatrixAt(index,stamp.matrix);
  }
  multi.receiveShadow=true;multi.castShadow=true;
  parent.add(multi);
}
function innerSquare(shape,x,y,w,depth){
  const path=new THREE.Path();
  path.moveTo(x-w/2,y-depth/2);path.lineTo(x-w/2,y+depth/2);
  path.lineTo(x+w/2,y+depth/2);path.lineTo(x+w/2,y-depth/2);path.closePath();
  shape.holes.push(path);
}
function header(part,row,mat){
  const {x,y,ids}=row;
  const spine=roundedRect(ids.length*pitch-.18,2.49,.13);
  for(let i=0;i<ids.length;i++)innerSquare(spine,(i-(ids.length-1)/2)*pitch,0,1.48,1.48);
  const center=x+(ids.length-1)*pitch/2;
  extrude(part,spine,8.5,mat.socket,center,y,pcbHeight,.037);
  const surround=[];
  for(let i=0;i<ids.length;i++){
    const pin=x+i*pitch;
    // The contact sits inside the socket. It remains visible from above.
    surround.push([pin-.54,y,headerTop-.72,.17,.98,.35],[pin+.54,y,headerTop-.72,.17,.98,.35]);
  }
  repeatedBoxes(part,mat.gold,surround);
}
function icsp(part,x,y,rotate,mat){
  const grid=new THREE.Group();
  grid.position.set(x,y,pcbHeight);
  grid.rotation.z=rotate;
  part.add(grid);
  rounded(grid,mat.socket,[0,0,0],[7.45,4.93,2.25],.28);
  const contacts=[];
  for(const px of [-pitch,0,pitch])for(const py of [-pitch/2,pitch/2]){
    contacts.push([px,py,2.25,.65,.65,5.0]);
  }
  repeatedBoxes(grid,mat.gold,contacts);
}
function microcontroller(part,mat){
  const x=46.355,y=16.383;
  rounded(part,mat.socket,[x,y,pcbHeight],[37.25,8.50,2.72],.63,.11);
  for(const yy of [-3.79,3.79])box(part,mat.socket,[x,y+yy,3.18],[36.7,.70,1.18]);
  const legs=[];
  for(let index=0;index<14;index++){
    const px=29.845+pitch*index;
    for(const side of [-1,1]){
      legs.push([px,y+side*3.795,3.55,.65,.39,2.03],
                [px,y+side*3.31,5.16,.65,.94,.47]);
    }
  }
  repeatedBoxes(part,mat.tin,legs);
  const body=new THREE.Shape();
  body.moveTo(-18,-2.96);body.lineTo(18,-2.96);
  body.lineTo(18,-1.13);
  body.quadraticCurveTo(16.66,0,18,1.13);
  body.lineTo(18,2.96);body.lineTo(-18,2.96);body.closePath();
  extrude(part,body,2.62,mat.chip,x,y,4.55,.19);
  cylinder(part,mat.indent,[62.7,18.14,7.37],.41,.025);
  surfaceMark(part,'ATMEGA328P-PU',47.6,16.9,7.384,24.8,3.5);
  surfaceMark(part,'MICROCHIP   8-BIT',44.9,14.98,7.39,13.2,1.65,'#8e9290');
}
const alongX=new THREE.Matrix4().makeBasis(
  new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1),new THREE.Vector3(1,0,0));
function portShell(parent,shape,length,material,x,y,z){
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:length,bevelEnabled:false,curveSegments:18});
  geometry.applyMatrix4(alongX);
  const object=new THREE.Mesh(geometry,material);
  object.position.set(x,y,z);
  object.castShadow=true;object.receiveShadow=true;
  parent.add(object);
  return object;
}
function usbConnector(part,mat){
  const shell=roundedRect(11.8,11.2,.59);
  // The device-end USB-B socket has two clipped upper corners.
  const hole=new THREE.Path();
  hole.moveTo(-4.55,-4.37);hole.lineTo(-4.55,2.88);hole.lineTo(-3.22,4.1);
  hole.lineTo(3.22,4.1);hole.lineTo(4.55,2.88);hole.lineTo(4.55,-4.37);hole.closePath();
  shell.holes.push(hole);
  portShell(part,shell,15.35,mat.usb,-1.79,38.1,7.34);
  box(part,mat.insulator,[13.08,38.1,2.18],[.97,10.52,10.16]);
  rounded(part,mat.dark,[5.35,38.1,5.61],[10.85,6.8,1.54],.35);
  for(const side of [-1,1]){
    box(part,mat.gold,[2.6,38.1+side*1.28,7.10],[3.88,.50,.12]);
    box(part,mat.gold,[2.6,38.1+side*1.28,5.49],[3.88,.50,.12]);
    for(const end of [4.43,10.31]){
      box(part,mat.seam,[end,38.1+side*4.1,12.94],[1.37,.64,.025]);
    }
  }
  const seam=roundedRect(11.91,11.30,.62);
  const seamHole=new THREE.Path();seamHole.moveTo(-4.64,-4.42);seamHole.lineTo(-4.64,2.9);
  seamHole.lineTo(-3.25,4.21);seamHole.lineTo(3.25,4.21);seamHole.lineTo(4.64,2.9);
  seamHole.lineTo(4.64,-4.42);seamHole.closePath();seam.holes.push(seamHole);
  portShell(part,seam,.69,mat.tin,-2.04,38.1,7.34);
  for(const y of [32.04,44.16])box(part,mat.tin,[4.19,y,2.11],[3.31,.77,3.9]);
  surfaceMark(part,'USB',5.1,39.4,12.975,8.2,2.1,'#516674');
}
function powerJack(part,mat){
  const housing=roundedRect(9.05,10.65,.85);
  const socket=new THREE.Path();socket.absarc(0,0,3.28,0,Math.PI*2,true);
  housing.holes.push(socket);
  portShell(part,housing,13.76,mat.jack,-1.77,8.85,7.0);
  box(part,mat.jack,[11.72,8.85,2.12],[.55,8.89,10.13]);
  const liner=new THREE.Shape();liner.absarc(0,0,3.33,0,Math.PI*2);
  const opening=new THREE.Path();opening.absarc(0,0,3.00,0,Math.PI*2,true);
  liner.holes.push(opening);
  portShell(part,liner,6.4,mat.insulator,-1.88,8.85,7.0);
  cylinder(part,mat.tin,[.93,8.85,7.0],1.02,8.72,'x');
  surfaceMark(part,'DC',3.8,9.0,12.347,7,2,'#717979');
}


function capacitor(part,x,y,mat){
  const base=pcbHeight+.06;
  rounded(part,mat.jack,[x,y,base],[6.2,6.15,.61],.62);
  cylinder(part,mat.tin,[x,y,base+.57],3.12,5.47);
  cylinder(part,mat.tin,[x,y,base+6.035],2.92,.11);
  box(part,mat.seam,[x,y,base+6.15],[4.16,.15,.017]);
  box(part,mat.seam,[x,y,base+6.15],[.15,4.16,.017]);
  box(part,mat.indent,[x,y+2.04,base+6.17],[2.02,.34,.017]);
}
function smallChip(part,x,y,w,d,count,height,mat){
  rounded(part,mat.chip,[x,y,pcbHeight+.24],[w,d,height],.18);
  const pads=[];
  for(let i=0;i<count;i++){
    const dx=(i-(count-1)/2)*w/(count+1);
    for(const side of [-1,1])pads.push([x+dx,y+side*(d/2+.19),pcbHeight+.055,w/(count+4),.82,.32]);
  }
  repeatedBoxes(part,mat.tin,pads);
}
function tinyControls(part,mat){
  const reset=[6.35,49.403,pcbHeight];
  rounded(part,mat.socket,reset,[5.62,4.05,1.69],.40);
  rounded(part,mat.tin,[reset[0],reset[1],pcbHeight+1.64],[5.05,3.82,.63],.37);
  cylinder(part,mat.red,[reset[0],reset[1],pcbHeight+2.20],1.16,.73);
  repeatedBoxes(part,mat.tin,[-1,1].flatMap(sx=>[-1,1].map(sy=>
    [reset[0]+sx*3.01,reset[1]+sy*1.93,pcbHeight,.74,.61,.26])));
  for(const [x,y] of [[25.527,9.144],[18.415,9.144]])capacitor(part,x,y,mat);
  rounded(part,mat.tin,[18.923,26.162,pcbHeight],[7.5,3.05,1.55],1.41,.11);
  surfaceMark(part,'16.000',18.923,26.162,pcbHeight+1.691,6.45,1.68,'#647279');
  rounded(part,mat.tin,[41.275,24.892,pcbHeight],[3.15,1.25,1.05],.26);
  smallChip(part,19.939,34.671,4.9,4.9,8,.97,mat);
  surfaceMark(part,'16U2',19.939,34.671,pcbHeight+1.275,4.05,1.29);
  smallChip(part,19.05,20.32,2.88,2.31,4,.92,mat);
  smallChip(part,21.971,15.24,2.68,1.37,3,.84,mat);
  rounded(part,mat.chip,[7.747,17.399,pcbHeight+.24],[4.08,6.10,1.66],.29);
  box(part,mat.tin,[10.3,17.39,pcbHeight+.08],[1.55,3.12,.24]);
  box(part,mat.tin,[5.2,17.39,pcbHeight+.08],[1.50,5.88,.28]);
  rounded(part,mat.fuse,[4.064,26.543,pcbHeight],[3.05,4.41,1.15],.30);
  surfaceMark(part,'500',4.064,26.543,pcbHeight+1.237,2.70,1.32,'#423b27');
  const passiveElements=[
    [12.07,29.85,0],[27.94,44.45,0],[27.94,31.50,1],[18.42,15.37,1],
    [27.94,29.85,0],[41.27,22.73,0],[45.72,22.86,0],[12.70,41.91,0],
    [12.70,39.37,0],[12.70,33.66,0],[25.53,15.37,1],[19.05,29.59,0],
    [16.00,29.59,0],[22.22,29.59,0],[44.32,10.54,1],[39.12,8.13,0],
    [7.62,45.09,0],[21.59,2.79,0],[59.44,27.94,1],[13.08,46.23,1]
  ];
  const caps=[], resistors=[], ends=[];
  for(const [index,[x,y,vertical]] of passiveElements.entries()){
    const angle=vertical?Math.PI/2:0;
    const size=index>=16?1.83:1.52;
    (index%3===0?resistors:caps).push([x,y,pcbHeight+.10,size,.81,.53,angle]);
    for(const side of [-1,1]){
      ends.push([x+side*Math.cos(angle)*size*.46,y+side*Math.sin(angle)*size*.46,pcbHeight+.06,.34,.87,.59,angle]);
    }
  }
  for(const [x,y,vertical] of [[27.94,39.37,1],[27.94,23.88,1],[58.42,33.78,1],[12.827,36.83,1]]){
    const a=vertical?Math.PI/2:0;
    resistors.push([x,y,pcbHeight+.12,1.95,1.23,.59,a]);
    for(let i=0;i<4;i++)for(const sign of [-1,1]){
      ends.push([x+sign*.76,y-.74+i*.49,pcbHeight+.067,.47,.20,.47,a]);
    }
  }
  repeatedBoxes(part,mat.ceramic,caps);
  repeatedBoxes(part,mat.chip,resistors);
  repeatedBoxes(part,mat.tin,ends);
}
function tinyLed(part,x,y,tint,active,mat){
  box(part,mat.gold,[x,y,pcbHeight+.06],[2.12,1.33,.15]);
  const lensMaterial=new THREE.MeshPhysicalMaterial({
    color:tint,roughness:.31,metalness:.05,clearcoat:.77,clearcoatRoughness:.20,
    emissive:tint,emissiveIntensity:active?1.75:0
  });
  const lens=rounded(part,lensMaterial,[x,y,pcbHeight+.21],[1.55,1.18,.53],.19);
  const set=on=>{
    lens.material.color.set(on?tint:'#e0cfac');
    lens.material.emissiveIntensity=on?1.75:0;
  };
  set(active);
  return set;
}
function buildPlugs(part,mat){
  for(const row of headerRows)header(part,row,mat);
  icsp(part,64.897,27.94,Math.PI/2,mat);
  icsp(part,18.288,46.228,0,mat);
}
function underside(part,mat){
  const exportedContacts=positions.map(({x,y})=>[x,y]);
  for(let i=0;i<14;i++)for(const y of [12.573,20.193])exportedContacts.push([29.845+i*pitch,y]);
  for(const [centerX,centerY] of [[18.288,46.228],[64.897,27.94]]){
    for(const x of [-pitch,0,pitch])for(const y of [-pitch/2,pitch/2]){
      exportedContacts.push([centerX+x,centerY+y]);
    }
  }
  repeatedBoxes(part,mat.tin,exportedContacts.map(([x,y])=>[x,y,-.84,.73,.73,.85]));
}
function materials(){
  return {
    laminate:new THREE.MeshStandardMaterial({color:'#9c9168',roughness:.86,metalness:.03}),
    socket:new THREE.MeshPhysicalMaterial({color:'#191b20',roughness:.56,metalness:.05,clearcoat:.17}),
    chip:new THREE.MeshStandardMaterial({color:'#171c20',roughness:.66,metalness:.04}),
    indent:new THREE.MeshStandardMaterial({color:'#11171a',roughness:.83}),
    dark:new THREE.MeshStandardMaterial({color:'#11191e',roughness:.54}),
    insulator:new THREE.MeshStandardMaterial({color:'#20232b',roughness:.44}),
    jack:new THREE.MeshPhysicalMaterial({color:'#1a2027',roughness:.42,clearcoat:.28}),
    seam:new THREE.MeshStandardMaterial({color:'#566a73',metalness:.53,roughness:.49}),
    usb:new THREE.MeshPhysicalMaterial({color:'#abb8bd',metalness:.89,roughness:.27,clearcoat:.29}),
    tin:new THREE.MeshStandardMaterial({color:'#c1cbd0',metalness:.75,roughness:.31}),
    gold:new THREE.MeshStandardMaterial({color:'#bd9b59',metalness:.74,roughness:.31}),
    red:new THREE.MeshPhysicalMaterial({color:'#a2222a',roughness:.31,clearcoat:.54}),
    fuse:new THREE.MeshStandardMaterial({color:'#c39c48',roughness:.56}),
    ceramic:new THREE.MeshStandardMaterial({color:'#a17956',roughness:.56})
  };
}

export function buildUnoR3(parent,{x,y,z,scale}){
  const board=new THREE.Group();
  board.position.set(x,y,z);board.scale.setScalar(scale);
  parent.add(board);
  const part=new THREE.Group();
  part.position.set(-width/2,-depth/2,0);
  board.add(part);
  const mat=materials(),outline=pcbOutline();
  extrude(part,outline,pcbHeight,mat.laminate,0,0,0);
  for(const bottom of [false,true]){
    const coating=new THREE.Mesh(mappedFace(outline),new THREE.MeshPhysicalMaterial({
      map:circuitFinish(bottom),side:bottom?THREE.BackSide:THREE.FrontSide,metalness:.12,
      roughness:.54,clearcoat:.13,clearcoatRoughness:.44
    }));
    coating.position.z=bottom?-.011:pcbHeight+.011;
    coating.receiveShadow=true;
    part.add(coating);
  }
  buildPlugs(part,mat);
  microcontroller(part,mat);
  usbConnector(part,mat);
  powerJack(part,mat);
  tinyControls(part,mat);
  const builtIn=tinyLed(part,27.94,42.164,'#ffbb45',false,mat);
  tinyLed(part,27.94,36.576,'#ffa443',false,mat);
  tinyLed(part,27.94,34.29,'#ffa443',false,mat);
  tinyLed(part,58.42,36.576,'#9ee557',true,mat);
  underside(part,mat);

  const anchor=new Map(positions.map(({id,x,y})=>[id,new THREE.Vector3(x,y,headerTop)]));
  const benchPoint=(px,py,pz)=>new THREE.Vector3(x+(px-width/2)*scale,y+(py-depth/2)*scale,z+pz*scale);
  const pinAnchors=Object.fromEntries(positions.map(({id,x:pinX,y:pinY})=>
    [id,benchPoint(pinX,pinY,headerTop)]));
  const outlinePoints=[];
  function boundBox(x1,x2,y1,y2,z1,z2){
    for(const bx of [x1,x2])for(const by of [y1,y2])for(const bz of [z1,z2]){
      outlinePoints.push(benchPoint(bx,by,bz));
    }
  }
  // Component landmarks keep the closest corner in view on short screens.
  boundBox(0,width,0,depth,0,pcbHeight);
  boundBox(-2.04,13.56,32.15,44.05,1.74,12.98);
  boundBox(-1.88,12.0,4.3,13.42,1.67,12.33);
  for(const row of headerRows)boundBox(row.x-1.27,row.x+(row.ids.length-.5)*pitch,row.y-1.25,row.y+1.25,pcbHeight,headerTop);
  const highlight=new THREE.Mesh(new THREE.TorusGeometry(1.14,.145,8,25),
    new THREE.MeshBasicMaterial({color:'#a9ffda',depthTest:false,toneMapped:false}));
  highlight.renderOrder=5;highlight.visible=false;
  part.add(highlight);
  const hitMaterial=new THREE.MeshBasicMaterial({visible:false});
  const hitGeometry=new THREE.BoxGeometry(2.34,2.36,2.4);
  const targets=positions.map(({id,x,y})=>{
    const pick=new THREE.Mesh(hitGeometry,hitMaterial);
    pick.position.set(x,y,headerTop-.60);
    pick.userData.pin=id;part.add(pick);
    return pick;
  });
  return {
    object:board,
    target:new THREE.Vector3(x-.1*scale,y,z+3.4*scale),
    pinAnchors,outlinePoints,targets,builtIn,
    inspect(id){
      const point=anchor.get(id);
      highlight.visible=Boolean(point);
      if(!point)return null;
      highlight.position.copy(point);
      highlight.position.z+=.12;
      return pinInfo(id);
    }
  };
}
