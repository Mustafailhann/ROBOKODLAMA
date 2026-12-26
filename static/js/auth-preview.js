function drawRobotFallback(canvas) {
  const ctx = canvas.getContext('2d');
  if(!ctx) return;
  const {width,height} = canvas;
  const background = ctx.createLinearGradient(0,0,width,height);
  background.addColorStop(0,'#1a3650');
  background.addColorStop(1,'#102036');
  ctx.fillStyle=background;
  ctx.fillRect(0,0,width,height);
  const scale = Math.min(width/440,height/230);
  ctx.save();
  ctx.translate((width-440*scale)/2,(height-230*scale)/2);
  ctx.scale(scale,scale);
  const shape = (x,y,w,h,r,color) => {
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    ctx.fill();
  };
  const circle = (x,y,r,color) => shape(x-r,y-r,r*2,r*2,r,color);
  const panel = ctx.createLinearGradient(0,62,0,188);
  panel.addColorStop(0,'#ecf5f8');
  panel.addColorStop(1,'#9baec2');
  ctx.beginPath();
  ctx.ellipse(220,194,90,13,0,0,Math.PI*2);
  ctx.fillStyle='#0c1b31';
  ctx.fill();
  shape(152,153,28,39,10,'#243747');
  shape(260,153,28,39,10,'#243747');
  shape(165,153,110,26,8,panel);
  shape(183,109,74,52,12,panel);
  shape(200,122,40,26,5,'#273f55');
  circle(220,135,6,'#6aeacf');
  shape(170,115,13,37,6,'#aebfce');
  shape(257,115,13,37,6,'#aebfce');
  shape(209,97,22,15,4,'#5f8198');
  shape(241,36,4,24,2,'#aebfce');
  circle(243,36,4,'#6aeacf');
  shape(153,70,16,23,7,'#546f86');
  shape(271,70,16,23,7,'#546f86');
  shape(163,55,114,53,12,panel);
  shape(172,65,96,33,9,'#162d45');
  for(const x of [201,239]) {
    circle(x,81,10,'#42627c');
    circle(x,81,7,'#6aeacf');
    circle(x-2,79,2,'#d2fff7');
  }
  ctx.restore();
}

function mountAuthPreview(stage) {
  const canvas = stage.querySelector('canvas');
  const surface = canvas.parentElement;
  const events = new AbortController();
  const views = {iso: [.49, .39], front: [0, .08], top: [0, Math.PI / 2]};
  const buttons = [...stage.querySelectorAll('[data-auth-view]')];
  const motionButton = stage.querySelector('[data-auth-motion]');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const state = {theta:views.iso[0], elev:views.iso[1]};
  let target = canvas, engine, frame = null, pointer = null;
  let motionEnabled = true, inView = false, dirty = true;
  let elapsed = 0, lastFrame = null;

  function useSoftware() {
    const previous=engine;
    engine = null;
    previous?.dispose();
    target = canvas.cloneNode(false);
    delete target.dataset.renderer;
    canvas.replaceWith(target);
    stage.dataset.renderer = 'fallback';
  }

  function scheduleDraw(force = true) {
    dirty ||= force;
    if(frame !== null) return;
    frame = requestAnimationFrame(now => {
      frame = null;
      if(engine) {
        const reduce = reducedMotion.matches;
        if(reduce && elapsed !== 0) {
          elapsed = 0;
          dirty = true;
        }
        const playing = motionEnabled && !reduce && !document.hidden && inView && !pointer;
        if(!playing) lastFrame = null;
        const delta = lastFrame === null ? 0 : now-lastFrame;
        if(playing && !dirty && lastFrame !== null && delta < 1000/30 - 1) {
          scheduleDraw(false);
          return;
        }
        if(!playing && !dirty) return;
        elapsed += Math.min(delta/1000,.1);
        lastFrame = playing ? now : null;
        dirty = false;
        try {
          engine.draw(elapsed);
          if(playing) scheduleDraw(false);
          return;
        } catch (_) { useSoftware(); }
      }
      const {width,height} = target.getBoundingClientRect();
      if(!width || !height) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.25);
      const pixels = [Math.round(width * ratio), Math.round(height * ratio)];
      if(target.width !== pixels[0] || target.height !== pixels[1]) [target.width,target.height] = pixels;
      drawRobotFallback(target);
    });
  }

  try {
    engine = window.Robo3D?.createAuthPreview(canvas,state);
    if(engine) stage.dataset.renderer = 'webgl';
    else stage.dataset.renderer = 'fallback';
  } catch (_) { useSoftware(); }

  canvas.addEventListener('webglcontextlost', () => {
    if(!engine) return;
    useSoftware();
    scheduleDraw();
  }, {signal:events.signal});

  motionButton.addEventListener('click', () => {
    motionEnabled = !motionEnabled;
    motionButton.setAttribute('aria-pressed',motionEnabled);
    lastFrame = null;
    scheduleDraw();
  }, {signal:events.signal});
  reducedMotion.addEventListener('change', () => {
    lastFrame = null;
    scheduleDraw();
  }, {signal:events.signal});
  document.addEventListener('visibilitychange', () => {
    lastFrame = null;
    if(!document.hidden) scheduleDraw();
  }, {signal:events.signal});

  function setActiveView(view) {
    for(const button of buttons) button.setAttribute('aria-pressed',button.dataset.authView === view);
    scheduleDraw();
  }

  for(const button of buttons) button.addEventListener('click', () => {
    [state.theta,state.elev] = views[button.dataset.authView];
    setActiveView(button.dataset.authView);
  }, {signal:events.signal});

  surface.addEventListener('pointerdown', event => {
    if(!engine || event.button !== 0 || pointer) return;
    surface.setPointerCapture(event.pointerId);
    pointer = {id:event.pointerId,x:event.clientX,y:event.clientY,theta:state.theta,elev:state.elev};
    lastFrame = null;
    surface.classList.add('dragging');
  }, {signal:events.signal});
  surface.addEventListener('pointermove', event => {
    if(pointer?.id !== event.pointerId) return;
    state.theta = pointer.theta + (event.clientX - pointer.x) * .012;
    state.elev = Math.min(Math.PI / 2,Math.max(.26,pointer.elev + (event.clientY - pointer.y) * .008));
    setActiveView('');
  }, {signal:events.signal});
  for(const type of ['pointerup','pointercancel','lostpointercapture']) surface.addEventListener(type,event => {
    if(pointer?.id !== event.pointerId) return;
    pointer = null;
    surface.classList.remove('dragging');
    scheduleDraw();
  }, {signal:events.signal});

  const observer = new ResizeObserver(() => {
    engine?.resize();
    scheduleDraw();
  });
  observer.observe(surface);
  const visibility = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    lastFrame = null;
    if(inView) scheduleDraw();
  });
  visibility.observe(surface);
  scheduleDraw();

  return () => {
    events.abort();
    observer.disconnect();
    visibility.disconnect();
    if(frame !== null) cancelAnimationFrame(frame);
    engine?.dispose();
  };
}
