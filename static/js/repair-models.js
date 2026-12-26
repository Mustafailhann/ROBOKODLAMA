import * as THREE from '../vendor/three.module.js';

const deckHeight = .34;
const steel = '#bec9d6';
const plastic = '#293443';
const plated = {metal: .72, roughness: .29};
const glass = {clearcoat: .8, clearcoatRoughness: .22};

export function roundedBox(lab, center, size, radius, color, options) {
  const [width, depth, height] = size;
  const x = width / 2 - radius;
  const y = depth / 2 - radius;
  const outline = new THREE.Shape()
    .moveTo(-x, -y).lineTo(x, -y).lineTo(x, y).lineTo(-x, y).closePath();
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: height - 2 * radius, bevelEnabled: true,
    bevelThickness: radius, bevelSize: radius, bevelSegments: 3
  });
  return lab.mesh(geometry, color, [center[0], center[1], center[2] + radius], options);
}

function axial(lab, point, radius, length, color, options) {
  const mesh = lab.mesh(new THREE.CylinderGeometry(radius, radius, length, 32), color, point, options);
  mesh.rotation.z = Math.PI / 2;
  return mesh;
}

function lead(lab, start, end, radius = .044) {
  const from = new THREE.Vector3(...start);
  const direction = new THREE.Vector3(...end).sub(from);
  const mesh = lab.mesh(
    new THREE.CylinderGeometry(radius, radius, direction.length(), 10),
    steel, from.addScaledVector(direction, .5).toArray(), {metal: .38, roughness: .3}
  );
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return mesh;
}

function printOnBoard(lab, mirrored) {
  const sheet = document.createElement('canvas');
  sheet.width = 1024;
  sheet.height = 683;
  const ctx = sheet.getContext('2d');
  const x = value => (value / 11.8 + .5) * sheet.width;
  const y = value => (value / 7.8 + .5) * sheet.height;
  const colors = {positive: '#bd3e42', negative: '#345886'};
  ctx.lineWidth = 3.6;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const side of [-1, 1]) {
    for (const [lane, mark, color] of [[3.75, '+', colors.positive], [2.83, '−', colors.negative]]) {
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.font = 'bold 22px system-ui';
      for (const end of [-5.57, 5.57]) ctx.fillText(mark, x(end), y(side * lane));
      for (const [start, end] of [[-5.27, -.28], [.28, 5.27]]) {
        ctx.beginPath();
        ctx.moveTo(x(start), y(side * lane));
        ctx.lineTo(x(end), y(side * lane));
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#627181';
    ctx.font = 'bold 15px system-ui';
    for (let column = 1; column <= 23; column += 4) {
      ctx.fillText(String(column), x(-5.28 + .48 * (column - 1)), y(side * 2.58));
    }
    for (let row = 0; row < 5; row++) {
      const rowName = 'ABCDEFGHIJ'[side < 0 ? 4 - row : 5 + row];
      for (const end of [-5.65, 5.65]) ctx.fillText(rowName, x(end), y(side * (.55 + row * .43)));
    }
  }
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, lab.renderer?.capabilities.getMaxAnisotropy() ?? 1);
  const ink = new THREE.Mesh(
    new THREE.PlaneGeometry(11.8, 7.8),
    new THREE.MeshBasicMaterial({map, transparent: true, depthWrite: false, toneMapped: false})
  );
  ink.position.z = deckHeight + .004;
  // The lab mirrors its original board coordinates on Y.
  if (mirrored) ink.scale.y = -1;
  lab.content.add(ink);
}

export function buildRepairBench(lab) {
  lab.box(0, 0, -.48, 42, 34, .16, '#23374a', {roughness: .95, castShadow: false});
  const grid = new THREE.GridHelper(36, 54, '#466379', '#354c60');
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -.31;
  lab.content.add(grid);
  buildBreadboard(lab, true);
}

export function buildBreadboard(lab, mirrored = false) {
  roundedBox(lab, [0, 0, -.16], [12.06, 8.1, .24], .07, '#778a9d');
  roundedBox(lab, [0, 0, .05], [11.9, 7.96, .18], .05, '#c4cbd4');
  for (const side of [-1, 1]) {
    roundedBox(lab, [0, side * 1.51, .19], [11.85, 2.57, .15], .045, '#ecebe3', {roughness: .82});
    roundedBox(lab, [0, side * 3.37, .19], [11.85, 1.05, .15], .045, '#dfe3e5', {roughness: .84});
  }
  lab.box(0, 0, .22, 11.69, .38, .028, '#6c7883', {castShadow: false});

  // Four chamfered faces around a dark recess make the sockets readable at low angles.
  const sockets = [];
  for (let column = 0; column < 23; column++) {
    const x = -5.28 + column * .48;
    for (const side of [-1, 1]) {
      for (let row = 0; row < 5; row++) sockets.push([x, side * (.55 + row * .43)]);
      if (column !== 11) {
        for (const rail of [3.15, 3.51]) sockets.push([x, side * rail]);
      }
    }
  }
  const plug = new THREE.Object3D();
  const bevel = new THREE.BufferGeometry();
  const rimCorners = [[-1,-1],[1,-1],[1,1],[-1,1]];
  bevel.setAttribute('position', new THREE.Float32BufferAttribute([
    ...rimCorners.flatMap(([x,y]) => [x*.093,y*.093,.023]),
    ...rimCorners.flatMap(([x,y]) => [x*.057,y*.057,.003])
  ],3));
  const indices = [];
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    indices.push(i, next, next+4, i, next+4, i+4);
  }
  bevel.setIndex(indices);
  bevel.computeVertexNormals();
  const rim = new THREE.InstancedMesh(bevel, lab.material('#c6c8c8', 0, false, .86), sockets.length);
  const throat = new THREE.InstancedMesh(new THREE.PlaneGeometry(.114, .114), lab.material('#354258', 0, false, .8), sockets.length);
  for (const [index, [x, y]] of sockets.entries()) {
    plug.position.set(x, y, deckHeight + .006);
    plug.updateMatrix();
    rim.setMatrixAt(index, plug.matrix);
    plug.position.z += .002;
    plug.updateMatrix();
    throat.setMatrixAt(index, plug.matrix);
  }
  rim.receiveShadow = throat.receiveShadow = true;
  lab.content.add(rim, throat);
  printOnBoard(lab, mirrored);
}

function battery(lab, {x, y}, ports) {
  roundedBox(lab, [x, y, deckHeight], [2.25, 2.54, .31], .065, plastic);
  for (const offset of [-1.12, 0, 1.12]) {
    roundedBox(lab, [x, y + offset, .57], [2.17, offset ? .2 : .13, .22], .042, '#333c4a');
  }
  const axis = 1.0;
  for (const [side, id] of [[-1, 'p+'], [1, 'p-']]) {
    const lane = y + side * .65;
    const positiveEnd = x - side * .77;
    const springEnd = x + side * .9;
    axial(lab, [x, lane, axis], .39, 1.5, '#27313b', {roughness: .48});
    axial(lab, [x - side * .48, lane, axis], .398, .55, '#d99c50', {metal: .46, roughness: .32});
    axial(lab, [x + side * .68, lane, axis], .396, .064, '#495565', {roughness: .5});
    axial(lab, [positiveEnd, lane, axis], .35, .065, steel, plated);
    axial(lab, [positiveEnd - side * .064, lane, axis], .131, .11, steel, plated);
    axial(lab, [x + side * .75, lane, axis], .34, .06, '#a6b3c3', plated);
    const printedPlus = x - side * .47;
    lab.box(printedPlus,lane,axis+.391,.16,.034,.009,'#3d2b21',{castShadow:false});
    lab.box(printedPlus,lane,axis+.391,.034,.16,.009,'#3d2b21',{castShadow:false});
    lab.box(x+side*.51,lane,axis+.384,.145,.035,.008,'#d0dce3',{castShadow:false});
    const spring = Array.from({length: 32}, (_, index) => {
      const t = index / 31;
      const turn = t * 5 * Math.PI;
      return new THREE.Vector3(springEnd + side * t * .18, lane + .173 * Math.cos(turn), axis + .173 * Math.sin(turn));
    });
    lab.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spring), 28, .024, 7), steel, [0, 0, 0], {metal: .38});
    lead(lab, [x + .92, lane, axis - .04], ports[id].p, .055);
  }
}

function resistor(lab, {id, x, y, bandColors}, ports) {
  const axis = .78;
  const profile = [
    [0,-.65],[.13,-.65],[.21,-.61],[.262,-.52],[.262,-.36],
    [.231,-.22],[.231,.22],[.262,.36],[.262,.52],[.21,.61],[.13,.65],[0,.65]
  ];
  const body = lab.mesh(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 34), '#d8b282', [x,y,axis], {roughness: .62});
  body.rotation.z = Math.PI / 2;
  const bands = [
    [-.47,.264,.09,'#7c3b22'],[-.15,.234,.105,'#222728'],
    [.095,.234,.10,'#a7372c'],[.47,.264,.075,'#b88a34']
  ];
  for (const [index, [offset, radius, width, color]] of bands.entries()) {
    axial(lab, [x + offset, y, axis], radius, width, bandColors?.[index] ?? color,
      offset === .47 ? {metal:.5,roughness:.39} : {roughness:.6});
  }
  for (const [side, suffix] of [[-1, 'a'], [1, 'b']]) {
    const bend = [x + side * .84, y, axis];
    const pin = ports[id + suffix].p;
    lead(lab, [x + side * .64, y, axis], bend);
    lead(lab, bend, pin);
    lead(lab, pin, [pin[0], pin[1], deckHeight]);
  }
}

function led(lab, {id, x, y, col}, ports, lit) {
  const base = .89;
  const epoxy = new THREE.Color(col).multiplyScalar(lit ? 1 : .61);
  lab.cylinder(x, y, base, .42, .097, epoxy, {roughness: .37});
  const profile = [[.35,0],[.35,.255]];
  for (let step = 1; step <= 12; step++) {
    const angle = step / 12 * Math.PI / 2;
    profile.push([.35 * Math.cos(angle), .255 + .35 * Math.sin(angle)]);
  }
  const geometry = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 40);
  const lens = lab.mesh(geometry, epoxy, [x,y,base + .097], {...glass,lit,emissiveIntensity:2.8,roughness:.26,opacity:.86});
  lens.rotation.x = Math.PI / 2;
  lab.box(x+.075,y,1.02,.13,.12,.23,'#9caab4',plated);
  lab.sphere(x-.04, y, 1.26, .104, .093, .074, lit?col:'#8497a2', {lit, emissiveIntensity:2.7,roughness:.29});
  if (lit) lab.glow([x,y,1.53],col,1.84,1.84,.95);
  for (const [side, suffix] of [[-1, '+'], [1, '-']]) {
    const pin = ports[id + suffix].p;
    lead(lab, [x + side * .18, y, base + .035], pin, .048);
    lead(lab, pin, [pin[0], pin[1], deckHeight], .048);
  }
}

function toggle(lab, {x, y}, ports, on) {
  roundedBox(lab, [x,y,deckHeight], [1.72,1.08,.41], .075, '#26313d');
  roundedBox(lab, [x,y,.73], [1.49,.92,.14], .034, '#96a2ac', {metal: .32, control:'switch'});
  lab.cylinder(x, y, .87, .29, .13, '#556578', {metal: .42, control:'switch'});
  lab.cylinder(x, y, .97, .235, .077, steel, {metal:.34, control:'switch'});
  const grip = [x + (on ? .45 : -.45), y, 1.49];
  lead(lab, [x, y, 1.03], grip, .084).userData.control='switch';
  lab.sphere(...grip, .22, .19, .20, on?'#38d5a9':'#ffb757', {roughness:.40, control:'switch'});
  for (const [side, id] of [[-1, 'sa'], [1, 'sb']]) {
    const pin = ports[id].p;
    lead(lab, [x + side * .78, y, .66], pin, .068);
    lead(lab, pin, [pin[0], pin[1], deckHeight], .053);
  }
}

function socketPanel(lab, x, z, pins, width, height) {
  const face = Math.min(...pins.map(pin => pin.p[1])) + .012;
  roundedBox(lab, [x,face+.075,z], [width,.15,height], .035, '#293747');
  for (const xOffset of [-width/2+.12, width/2-.12]) for (const zOffset of [.13,height-.13]) {
    const screw = lab.cylinder(x+xOffset,face,z+zOffset,.05,.025,steel,plated);
    screw.position.set(x+xOffset,face-.012,z+zOffset);
    screw.rotation.set(0,0,0);
  }
  for (const {p} of pins) {
    const sleeve = lab.mesh(new THREE.TorusGeometry(.146,.025,9,24), '#a2b6c1', [p[0],p[1]-.016,p[2]], plated);
    sleeve.rotation.x = Math.PI / 2;
  }
}

function houseWindow(lab, x, face, z, width, height, side, lit) {
  const frame='#f0d8ae';
  const warm='#ffd05d';
  lab.box(x,face,z,width,.085,height,frame);
  lab.box(x,face+side*.052,z+.068,width-.14,.041,height-.135,lit?warm:'#29445e',
    {...glass,lit,emissiveIntensity:2.65,roughness:.30});
  lab.box(x,face+side*.085,z+.069,.05,.035,height-.138,frame);
  if (lit) lab.glow([x,face+side*.14,z+height/2],warm,width+.9,height+.9,.88);
}

function house(lab, {x, y}, ports, lit) {
  roundedBox(lab, [x,y,deckHeight], [3.44,3.02,.17], .045, '#9b7658', {roughness: .8});
  roundedBox(lab, [x,y,.49], [3.3,2.86,2.17], .065, '#d2b38e', {roughness: .87});
  lab.roof(x,y,2.61,3.7,2.88,1.34,'#966050');
  for (const edge of [-1, 1]) {
    for (let row = 0; row < 5; row++) {
      const tile = lab.box(x+edge*.965,y+(row-2)*.64,3.273,2.42,.636,.11,
        row%2?'#854a3d':'#925344',{roughness:.72});
      tile.rotation.y=edge*.607;
    }
    lab.box(x + edge * 1.89, y, 2.55, .15, 3.22, .12, '#704137');
    lab.box(x + edge * 1.55, y + 1.438, .43, .095,.05, 2.13, '#a88161');
  }
  const ridge=lab.mesh(new THREE.CylinderGeometry(.071,.071,3.18,20),'#734136',[x,y,4.037],{roughness:.66});
  ridge.receiveShadow=false;
  const face = y + 1.471;
  lab.box(x+.68,face,.43,.86,.09,1.49,'#5d514a');
  lab.sphere(x+.95,face+.065,1.17,.05,.026,.05,'#c8a063',{metal:.3});
  houseWindow(lab,x-.51,face,1.16,1.25,1.02,1,lit);
  houseWindow(lab,x,y-1.462,2.10,1.25,.47,-1,lit);
  socketPanel(lab,x,1.20,[ports['l1+'],ports['l1-']],1.86,.77);
}

function traffic(lab, {x,y}, config, lit) {
  roundedBox(lab, [x,y,.34], [2.35,1.85,.3], .07, '#526272');
  lab.cylinder(x,y,.63,.18,1.12,'#8d9eae',{metal:.38,roughness:.45});
  roundedBox(lab, [x,y,1.68], [2.12,1.67,3.04], .11, '#2d3744');
  roundedBox(lab, [x,y+.83,1.87], [1.74,.18,2.63], .05, '#1c2432');
  for (const [index, branch] of config.branches.entries()) {
    const z = 4.1 - index * .95;
    const on = lit.includes(branch.l);
    const lensColor = new THREE.Color(branch.col).multiplyScalar(on ? 1 : .6);
    const rim = lab.mesh(new THREE.TorusGeometry(.419,.063,9,36),'#657283',[x,y+1.01,z],{roughness:.61});
    rim.rotation.x = Math.PI / 2;
    lab.sphere(x,y+1.045,z,.38,.15,.38,lensColor,{...glass,lit:on,emissiveIntensity:2.65,roughness:.23});
    if (on) lab.glow([x,y+1.23,z],branch.col,1.58,1.48,.92);
    const visor = new THREE.CylinderGeometry(.48,.46,.33,28,1,true,-Math.PI*.53,Math.PI*1.06);
    const shade = lab.mesh(visor,'#26313e',[x,y+1.12,z],{roughness:.77});
    shade.material.side = THREE.DoubleSide;
  }
  socketPanel(lab,x,1.89,Object.values(config.ports).filter(port=>port.back),1.95,2.59);
}

export function buildRepairParts(lab, config, state) {
  for (const part of config.parts) {
    if (part.type === 'battery') battery(lab, part, config.ports);
    if (part.type === 'res') resistor(lab, part, config.ports);
    if (part.type === 'led') led(lab, part, config.ports, state.lit.includes(part.id));
    if (part.type === 'switch') toggle(lab, part, config.ports, state.sw);
    if (part.type === 'house') house(lab, part, config.ports, state.lit.includes('l1'));
    if (part.type === 'traffic') traffic(lab, part, config, state.lit);
  }
}

export function repairWireCurve(start, end, index, parts) {
  if (start.back !== end.back) {
    const rear = start.back ? start : end;
    const front = start.back ? end : start;
    const housing = parts.find(part => part.type === 'house' || part.type === 'traffic');
    // Route in the housing's own coordinates so its rear sockets and exit
    // direction turn together. Choose the near side when it crosses the board.
    const axis = new THREE.Vector3(0,0,1);
    const center = new THREE.Vector3(housing.x,housing.y,0);
    const local = port => new THREE.Vector3(...port.p).sub(center).applyAxisAngle(axis,-housing.angle);
    const world = p => p.applyAxisAngle(axis,housing.angle).add(center);
    const plug = local(rear), pin = local(front);
    const sign = pin.x > 0 ? 1 : -1;
    const side = sign * (housing.type === 'house' ? 2.05 : 1.49);
    const x = pin.y < plug.y ? (pin.x + plug.x)/2 : sign*Math.max(Math.abs(side),sign*pin.x-.8);
    const corner = new THREE.Vector3(x,plug.y-.66-(index%3)*.13,Math.max(.95,plug.z*.64));
    const path = new THREE.CurvePath();
    path.add(new THREE.CubicBezierCurve3(world(pin.clone()),world(pin.clone().add(new THREE.Vector3(0,-.18,.58))),
      world(corner.clone().add(new THREE.Vector3(sign*.32,0,.19))),world(corner.clone())));
    path.add(new THREE.CubicBezierCurve3(world(corner),world(new THREE.Vector3(x-sign*.48,plug.y-.7,Math.max(.95,plug.z*.64)+.18)),
      world(plug.clone().add(new THREE.Vector3(0,-.64,.14))),world(plug)));
    return path;
  }
  const from = new THREE.Vector3(...start.p);
  const to = new THREE.Vector3(...end.p);
  const span = from.distanceTo(to);
  const rise = Math.min(1.03, .29 + span * .11);
  const track = ((index % 3) - 1) * .18;
  const offset = new THREE.Vector3(0, start.back?-.58+track:track, rise);
  if(start.back)offset.applyAxisAngle(new THREE.Vector3(0,0,1),start.angle);
  return new THREE.CubicBezierCurve3(
    from, from.clone().lerp(to,.15).add(offset), from.clone().lerp(to,.85).add(offset), to
  );
}
