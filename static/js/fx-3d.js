import * as THREE from '/vendor/three.module.js';

let sparkTexCache = null;
let smokeTexCache = null;

function makeSparkTex() {
  if (sparkTexCache) return sparkTexCache;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,244,200,0.9)');
  g.addColorStop(0.65, 'rgba(255,180,80,0.35)');
  g.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  sparkTexCache = new THREE.CanvasTexture(c);
  sparkTexCache.colorSpace = THREE.SRGBColorSpace;
  return sparkTexCache;
}

function makeSmokeTex() {
  if (smokeTexCache) return smokeTexCache;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  // Soft layered cloud puff
  for (const [x, y, r, a] of [
    [64, 64, 48, 0.55],
    [48, 56, 32, 0.42],
    [80, 58, 30, 0.40],
    [62, 78, 34, 0.36],
  ]) {
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, `rgba(215,222,232,${a})`);
    g.addColorStop(0.55, `rgba(140,152,168,${a * 0.6})`);
    g.addColorStop(1, 'rgba(70,80,95,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  smokeTexCache = new THREE.CanvasTexture(c);
  smokeTexCache.colorSpace = THREE.SRGBColorSpace;
  return smokeTexCache;
}

export function createFxSystem(parent) {
  const root = new THREE.Group();
  root.renderOrder = 14;
  parent.add(root);

  const items = [];
  const lights = [];
  let shakeTime = 0;
  let shakeMag = 0;
  const shakeVec = new THREE.Vector3();
  const sparkTex = makeSparkTex();
  const smokeTex = makeSmokeTex();
  const ringGeo = new THREE.RingGeometry(0.12, 0.22, 32);

  function addSprite(tex, color, pos, size, additive) {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color,
      transparent: true,
      opacity: 1,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.scale.set(size, size, 1);
    sp.renderOrder = additive ? 16 : 15;
    root.add(sp);
    return sp;
  }

  function trigger(kind, rawPos, opts = {}) {
    const pos = rawPos instanceof THREE.Vector3
      ? rawPos.clone()
      : new THREE.Vector3(rawPos?.[0] ?? 0, rawPos?.[1] ?? 0, rawPos?.[2] ?? 0.9);
    const scale = opts.scale ?? 1;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (kind === 'explosion' || kind === 'burn' || kind === 'spark') {
      const isExp = kind === 'explosion';
      const isBurn = kind === 'burn';

      // Flash light burst
      const pLight = new THREE.PointLight(isExp ? '#ff7426' : isBurn ? '#ff5824' : '#64f2ff', isExp ? 9 : isBurn ? 6 : 4, 7.5, 1.5);
      pLight.position.copy(pos).add(new THREE.Vector3(0, 0, 0.35));
      root.add(pLight);
      lights.push({ light: pLight, age: 0, maxAge: isExp ? 0.45 : isBurn ? 0.55 : 0.28, basePower: pLight.intensity });

      // Core flash sprite
      const flash = addSprite(sparkTex, isExp ? '#ff9d42' : isBurn ? '#ff6a33' : '#7ff6ff', pos, (isExp ? 1.5 : 1.0) * scale, true);
      items.push({
        kind: 'flash', mesh: flash, age: 0, maxAge: isExp ? 0.32 : 0.24,
        startScale: (isExp ? 0.65 : 0.45) * scale, endScale: (isExp ? 2.6 : 1.7) * scale,
      });

      // Expanding shockwave ring
      const ringMat = new THREE.MeshBasicMaterial({
        color: isExp ? '#ff7f36' : isBurn ? '#ff5a44' : '#ffcf54',
        transparent: true, opacity: 0.9, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.copy(pos).add(new THREE.Vector3(0, 0, 0.06));
      ring.renderOrder = 15;
      root.add(ring);
      items.push({
        kind: 'ring', mesh: ring, age: 0, maxAge: isExp ? 0.52 : 0.4,
        startScale: 0.5 * scale, endScale: (isExp ? 4.8 : 3.0) * scale,
      });

      // Ballistic electric sparks
      const sparkCount = isExp ? 28 : isBurn ? 18 : 14;
      const sparkColors = isExp
        ? ['#fff4b8', '#ffae42', '#ff5a36', '#74f5ff']
        : isBurn
        ? ['#ffe28a', '#ff8636', '#ff4d4d']
        : ['#78f6ff', '#ffe27a', '#ff6e82'];
      for (let i = 0; i < sparkCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (isExp ? 2.2 : 1.4) + Math.random() * (isExp ? 3.2 : 2.1);
        const vz = (isExp ? 2.6 : 1.8) + Math.random() * 2.8;
        const col = sparkColors[i % sparkColors.length];
        const sp = addSprite(sparkTex, col, pos, (0.19 + Math.random() * 0.16) * scale, true);
        items.push({
          kind: 'spark', mesh: sp, age: 0, maxAge: 0.42 + Math.random() * 0.48,
          vel: new THREE.Vector3(Math.cos(angle) * speed, Math.sin(angle) * speed, vz),
          floorZ: Math.max(0.08, pos.z - 0.85),
          baseScale: sp.scale.x,
        });
      }

      // Billowing rising smoke ("magic smoke" burn / short-circuit plume!)
      const smokeCount = isBurn ? 15 : isExp ? 12 : 5;
      const smokeCol = isBurn ? '#404854' : isExp ? '#333b47' : '#65758a';
      for (let i = 0; i < smokeCount; i++) {
        const delay = i * (isBurn ? 0.10 : 0.06);
        const startPos = pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, 0.08));
        const puff = addSprite(smokeTex, smokeCol, startPos, 0.25 * scale, false);
        puff.material.opacity = 0;
        items.push({
          kind: 'smoke', mesh: puff, age: -delay, maxAge: (isBurn ? 2.2 : isExp ? 1.9 : 1.2) + Math.random() * 0.5,
          vel: new THREE.Vector3((Math.random() - 0.5) * 0.45, (Math.random() - 0.5) * 0.45, 0.95 + Math.random() * 0.65),
          startScale: (0.28 + Math.random() * 0.16) * scale,
          endScale: (isBurn ? 1.65 : isExp ? 1.85 : 1.05) * scale,
          maxOpacity: isBurn ? 0.72 : isExp ? 0.68 : 0.42,
        });
      }

      if (!reduced) {
        shakeTime = Math.max(shakeTime, isExp ? 0.45 : isBurn ? 0.32 : 0.20);
        shakeMag = Math.max(shakeMag, isExp ? 0.20 : isBurn ? 0.11 : 0.065);
      }
    } else if (kind === 'celebrate') {
      const colors = ['#64efce', '#ffd468', '#66cfff', '#ff809b', '#a8ff8a'];
      for (let i = 0; i < 26; i++) {
        const angle = (i / 26) * Math.PI * 2 + Math.random() * 0.25;
        const speed = 1.4 + Math.random() * 2.4;
        const sp = addSprite(sparkTex, colors[i % colors.length], pos, (0.24 + Math.random() * 0.16) * scale, true);
        items.push({
          kind: 'spark', mesh: sp, age: 0, maxAge: 0.75 + Math.random() * 0.55,
          vel: new THREE.Vector3(Math.cos(angle) * speed, Math.sin(angle) * speed, 2.8 + Math.random() * 2.4),
          floorZ: 0.1,
          baseScale: sp.scale.x,
        });
      }
    }
  }

  function step(dt) {
    const d = Math.min(0.05, Math.max(0.001, dt));
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - d);
      const decay = shakeTime > 0 ? shakeMag * (shakeTime / 0.45) : 0;
      shakeVec.set((Math.random() - 0.5) * decay, (Math.random() - 0.5) * decay, (Math.random() - 0.5) * decay * 0.6);
    } else {
      shakeVec.set(0, 0, 0);
    }

    for (let i = lights.length - 1; i >= 0; i--) {
      const l = lights[i];
      l.age += d;
      if (l.age >= l.maxAge) {
        root.remove(l.light);
        lights.splice(i, 1);
      } else {
        const t = l.age / l.maxAge;
        l.light.intensity = l.basePower * Math.pow(1 - t, 1.8);
      }
    }

    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.age += d;
      if (it.age < 0) continue;
      if (it.age >= it.maxAge) {
        root.remove(it.mesh);
        it.mesh.material.dispose();
        items.splice(i, 1);
        continue;
      }
      const t = it.age / it.maxAge;
      if (it.kind === 'flash') {
        const s = it.startScale + (it.endScale - it.startScale) * Math.sqrt(t);
        it.mesh.scale.set(s, s, 1);
        it.mesh.material.opacity = Math.pow(1 - t, 1.6);
      } else if (it.kind === 'ring') {
        const s = it.startScale + (it.endScale - it.startScale) * (1 - Math.pow(1 - t, 2.5));
        it.mesh.scale.set(s, s, 1);
        it.mesh.material.opacity = (1 - t) * 0.85;
      } else if (it.kind === 'spark') {
        it.vel.z -= 9.5 * d;
        it.mesh.position.addScaledVector(it.vel, d);
        if (it.mesh.position.z < it.floorZ) {
          it.mesh.position.z = it.floorZ;
          it.vel.z = Math.abs(it.vel.z) * 0.42;
          it.vel.x *= 0.72;
          it.vel.y *= 0.72;
        }
        const s = it.baseScale * (1 - t * 0.65);
        it.mesh.scale.set(s, s, 1);
        it.mesh.material.opacity = Math.pow(1 - t, 1.2);
      } else if (it.kind === 'smoke') {
        it.mesh.position.addScaledVector(it.vel, d);
        it.vel.x *= (1 - 0.8 * d);
        it.vel.y *= (1 - 0.8 * d);
        const s = it.startScale + (it.endScale - it.startScale) * Math.pow(t, 0.7);
        it.mesh.scale.set(s, s, 1);
        const fadeIn = Math.min(1, t * 5);
        const fadeOut = Math.pow(1 - t, 1.3);
        it.mesh.material.opacity = it.maxOpacity * fadeIn * fadeOut;
      }
    }
    return items.length > 0 || lights.length > 0 || shakeTime > 0;
  }

  function isActive() {
    return items.length > 0 || lights.length > 0 || shakeTime > 0;
  }

  function dispose() {
    for (const it of items) {
      root.remove(it.mesh);
      it.mesh.material.dispose();
    }
    for (const l of lights) root.remove(l.light);
    items.length = 0;
    lights.length = 0;
    ringGeo.dispose();
    parent.remove(root);
  }

  return { trigger, step, getShakeOffset: () => shakeVec, isActive, dispose };
}
