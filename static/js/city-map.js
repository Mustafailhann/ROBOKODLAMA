// Orthographic 3D scene. The same geometry runs on school PCs without WebGL.
function mountCityMap(root, counts, select) {
  const canvas=root.querySelector('canvas'), ctx=canvas.getContext('2d');
  const markers=[...root.querySelectorAll('.mapPin')];
  const still=matchMedia('(prefers-reduced-motion: reduce)');
  const islands=[[-6,-4],[0,-4],[6,-4],[6,4],[0,4],[-6,4]];
  const hues=['#ffd177','#81deff','#be98ff','#5aebda','#ff927c','#9be779'];
  const TAU=2*Math.PI;
  let w,h,scale,yaw=-.075,pitch=.65,drag=null,frame,last=0,weather=0,cheap=false;
  let cx,sz,sy,cy;
  const project=([x,y,z])=>[w*.5+(x*cx-z*sz)*scale,h*.53+((z*cx+x*sz)*sy-y*cy)*scale+(w<540?Math.max(-1,Math.min(1,z/1.5))*12:0)];
  const depth=([x,y,z])=> (z*cx+x*sz)*cy+y*sy;
  function poly(points,color,edge){
    ctx.beginPath();
    for(const p of points)ctx.lineTo(...project(p));
    ctx.closePath();ctx.fillStyle=color;ctx.fill();
    if(edge){ctx.strokeStyle=edge;ctx.lineWidth=1;ctx.stroke()}
  }
  function dot(point,r,color,glow=0){
    const [x,y]=project(point);
    if(glow&&!cheap){ctx.shadowColor=color;ctx.shadowBlur=glow}
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r*scale,0,TAU);ctx.fill();ctx.shadowBlur=0;
  }
  function line(a,b,color,width){
    ctx.beginPath();ctx.moveTo(...project(a));ctx.lineTo(...project(b));
    ctx.lineWidth=width*scale;ctx.strokeStyle=color;ctx.stroke();
  }
  const shades=new Map();
  function shade(color,f){
    const key=color+Math.round(f*16);
    if(!shades.has(key))shades.set(key,'rgb('+color.slice(1).match(/../g).map(a=>Math.round(parseInt(a,16)*f)).join(',')+')');
    return shades.get(key);
  }
  function ring(x,y,z,r,d,n){
    return Array.from({length:n},(_,i)=>{
      const a=TAU*(i+.5)/n;
      return [x+Math.sin(a)*r,y,z+Math.cos(a)*d];
    });
  }
  function solid(base,top,side,roof,edge){
    for(let i=0;i<base.length;i++){
      const j=(i+1)%base.length;
      const dx=base[j][0]-base[i][0],dz=base[j][2]-base[i][2],dy=top[i][2]-base[i][2],dh=top[i][1]-base[i][1];
      const nx=-dz*dh, nz=dx*dh,ny=dz*(top[i][0]-base[i][0])-dx*dy;
      if((nz*cx+nx*sz)*cy+ny*sy<0)continue;
      poly([base[i],base[j],top[j],top[i]],shade(side,.77+(.2*nz-.29*nx+.22*ny)/(Math.hypot(nx,nz,ny)||1)));
    }
    poly(top,roof||side,edge);
  }
  const prism=(x,y,z,r,height,color,rt=r,n=12,roof,edge)=>solid(ring(x,y,z,r,r,n),ring(x,y+height,z,rt,rt,n),color,roof,edge);
  function box(x,y,z,b,a,d,color,roof,top=1){
    const corners=(Y,s)=>[[1,1],[1,-1],[-1,-1],[-1,1]].map(([u,v])=>[x+u*b*s/2,Y,z+v*d*s/2]);
    // Winding matches the circular profiles.
    solid(corners(y,1),corners(y+a,top),color,roof);
  }
  function island(i,t){
    const [x,z]=islands[i],n=counts[i],power=n===6,accent=hues[i],lit=n?accent:'#577696';
    const pale=n?'#d0eafa':'#91adc9',dark='#335275',teal='#3bacae';
    prism(x,-1.05,z,1.64,.59,'#163356',2.27,8);
    prism(x,-.48,z,2.27,.12,lit,2.39,8);
    prism(x,-.36,z,2.39,.32,'#375776',2.39,8);
    prism(x,-.04,z,2.4,.06,'#b7d7f1',2.4,8,n?'#428b8e':'#426383',power?accent:'#89b4d6');
    prism(x,.02,z,1.78,.04,'#597b93',1.78,12,dark);
    // Six lamps around the waterfront track the six missions.
    for(let j=0;j<6;j++){
      const a=(j-2.5)*.365;
      const pos=[x+1.99*Math.sin(a),.14,z+1.99*Math.cos(a)];
      prism(pos[0],.03,pos[2],.108,.095,'#173755');
      dot(pos,.082,j<n?accent:'#829bb7',j<n?10:0);
    }
    const buildings=[];
    const add=(u,v,fn)=>buildings.push([depth([u,0,v]),()=>fn(x+u,z+v)]);
    function house(u,v,b,a,c,roof=false){
      add(u,v,(X,Z)=>{
        box(X,.05,Z,b,a,b*.92,pale);
        box(X,a,Z,b+.09,.14,b+.09,c);
        if(roof)box(X,a+.14,Z,b+.12,.5,b+.12,c,c,.12);
        else box(X+.08,a+.14,Z,b*.45,.17,b*.45,dark);
        for(let k=0;k<Math.floor(a/.4);k++){
          box(X,.23+k*.4,Z+b*.46,b*.76,.2,.025,dark);
          for(let j=-1;j<=1;j++)box(X+j*b*.24,.265+k*.4,Z+b*.48,b*.15,.125,.03,n>k?accent:'#5b90b3');
        }
      });
    }
    for(const [u,v] of [[-1.64,-.84],[1.57,-.92],[-1.53,.79],[1.54,.71]]){
      add(u,v,(X,Z)=>{
        const s=v<0?1:.8;
        prism(X,.06,Z,.07,.33,dark,.065,5);
        prism(X,.22,Z,.29*s,.66*s,n?'#3bc494':'#4d96a6',.04,7);
        prism(X,.5,Z,.23*s,.57*s,n?'#79ebad':'#70b7b8',.015,7);
      });
    }
    if(i===0){
      house(-.77,-.29,1,1.39,'#ed7858',true);house(.52,-.62,1.12,1.95,'#5491ef',true);
      house(.61,.68,.88,.94,'#fa9c56',true);
      add(-.64,.77,(X,Z)=>{
        prism(X,0,Z,.14,1.38,dark,.075,8);
        prism(X,1.36,Z,.2,.4,accent,.32,6);
        prism(X,1.76,Z,.4,.31,dark,.04,6);dot([X,1.59,Z+.09],.2,accent,18);
      });
    } else if(i===1){
      house(-.68,-.42,1.1,1.08,'#468ade');
      add(.45,.18,(X,Z)=>{
        prism(X,.05,Z,.71,1.43,dark,.48,8);
        for(let j=0;j<3;j++)prism(X,.38+j*.36,Z,.7-j*.045,.084,lit);
        prism(X,1.46,Z,.89,.22,pale);
        prism(X,1.68,Z,.73,.48,'#3976ad',.83,10);
        prism(X,2.16,Z,.98,.23,pale,.58,10);
        prism(X,2.39,Z,.056,.72,pale);dot([X,3.14,Z],.1,accent,10);
        if(power)for(let j=0;j<2;j++)poly(ring(X,3.1+j*.16,Z,.36+j*.25,.36+j*.25,20),'#7bffff29','#7bffff90');
      });
    } else if(i===2){
      for(let j=0;j<2;j++)add(-.94+j*.71,-.67,(X,Z)=>{
        prism(X,.05,Z,.28,2.55-j*.44,'#df886f',.18,9);
        for(let k=0;k<2;k++)prism(X,1.67+k*.51-j*.44,Z,.227,.21,pale);
      });
      house(.93,-.32,.75,1.81,accent);
      add(0,.38,(X,Z)=>{
        box(X,.05,Z,2.2,1.02,1.2,pale);
        for(let k=-1;k<=1;k++){
          box(X+k*.7,1.07,Z,.72,.44,1.25,accent,accent,.43);
          box(X+k*.7,.35,Z+.61,.49,.36,.04,dark);
          box(X+k*.7,.45,Z+.64,.36,.15,.04,lit);
        }
      });
    } else if(i===3){
      for(const j of [-1,1])add(.94*j,-.32,(X,Z)=>{
        prism(X,.05,Z,.36,1.89,dark,.29,6);
        for(let k=0;k<3;k++)prism(X,.52+k*.58,Z,.36,.15,accent);
        prism(X,1.94,Z,.42,.45,pale,.06,6);
      });
      add(0,.43,(X,Z)=>{
        for(const j of [-1,1])box(X+j*.84,0,Z,.29,1.24,.56,pale);
        box(X,1.14,Z,2.32,.25,.79,teal);
        box(X,1.39,Z,2.32,.08,.79,lit);
        for(let k=-1;k<=1;k++)box(X+k*.76,.12,Z+.57,.65,.08,.67,'#4485bf');
      });
    } else if(i===4){
      for(const j of [-1,1])box(x,.06,z,j===1?3.5:.89,.036,j===1?.89:3.5,'#243e5e');
      house(.84,-.78,.82,2.05,'#e47862');
      house(-.86,-.88,.82,1.18,'#4085cc');
      add(-.66,.71,(X,Z)=>{
        prism(X,.05,Z,.084,1.27,pale);
        box(X,1,Z,.68,1.56,.5,'#142c45');
        ['#4beebc','#ffcb5f','#ff716e'].forEach((c,j)=>dot([X,1.33+j*.46,Z+.28],.17,c,power?12:0));
      });
      add(.75,.83,(X,Z)=>{box(X,.1,Z,.54,.31,.84,accent);box(X,.41,Z,.5,.2,.44,pale)});
    } else {
      add(.82,-.78,(X,Z)=>{
        prism(X,.05,Z,.56,1.6,pale,.56,10);
        prism(X,1.46,Z,.6,.25,teal);
        prism(X,1.71,Z,.61,.29,accent,.1,10);
        prism(X,2,Z,.05,.47,pale);
      });
      add(-.32,.07,(X,Z)=>{
        prism(X,.05,Z,1.21,.38,pale);
        for(let j=0;j<4;j++){
          const r=k=>1.22*Math.cos(k*Math.PI/8);
          prism(X,.43+j*.29,Z,r(j),.29,j%2?'#76e3d5':'#42c6c2',r(j+1),10);
          prism(X,.43+j*.29,Z,r(j)+.03,.05,pale,r(j)+.03,10);
        }
        dot([X,1.66,Z],.1,accent,8);
      });
    }
    buildings.sort((a,b)=>a[0]-b[0]).forEach(([,draw])=>draw());
    if(power&&!cheap)for(let k=0;k<10;k++)dot([x+2*Math.cos(k*4),.4+(t*.6+k*.31)%2.5,z+2*Math.sin(k*4)],.029,accent,7);
    const pos=project([x,-.24,z+2.12]);
    markers[i].style.left=pos[0]+'px';markers[i].style.top=pos[1]+'px';
  }
  function draw(t){
    cx=Math.cos(yaw);sz=Math.sin(yaw);sy=Math.sin(pitch);cy=Math.cos(pitch);
    const ratio=canvas.width/w;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,w,h);
    scale=Math.min(w/(18.7+8*Math.abs(sz)),h/(8.2*sy+6.1+8*Math.abs(sz)));
    for(let j=-20;j<=20;j++){
      line([j*2,-1.4,-40],[j*2,-1.4,40],'#6396ce1c',.016);
      line([-40,-1.4,j*2],[40,-1.4,j*2],'#6396ce1c',.016);
    }
    for(let i=1;i<6;i++){
      const [x,z]=islands[i-1],[u,v]=islands[i];
      const a=[x,-.47,z],b=[u,-.47,v];
      line(a,b,'#345b84',.46);line(a,b,'#1c385a',.32);
      line(a,b,counts[i-1]===6?'#80ffe0':'#6087ab',.055);
      if(counts[i-1]){const p=(t*.21+i*.3)%1;dot([x+p*(u-x),-.47,z+p*(v-z)],.095,'#aeffed',10)}
    }
    islands.map(([x,z],i)=>[depth([x,0,z]),i]).sort((a,b)=>a[0]-b[0]).forEach(([,i])=>island(i,t));
    if(weather===2)for(let i=0;i<95;i++){
      const x=(i*173)%w,y=(i*37+t*210)%h;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-3,y+9);ctx.strokeStyle='#a1dfff66';ctx.lineWidth=1;ctx.stroke();
    }
  }
  function refresh(){if(!frame)frame=requestAnimationFrame(tick)}
  function tick(now){
    frame=null;
    const moving=!cheap&&!still.matches&&!document.hidden;
    if(!moving||drag||now-last>65){draw(moving?now/1000:0);last=now}
    if(moving)refresh();
  }
  function resize(){
    w=canvas.clientWidth;h=canvas.clientHeight;
    const ratio=cheap?1:Math.min(devicePixelRatio,2);
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    if(w&&h){draw(0);refresh()}
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas);
  markers.forEach((button,i)=>button.onclick=()=>select(i));
  canvas.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,a:yaw,b:pitch};canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{
    if(!drag)return;
    yaw=Math.max(-.32,Math.min(.32,drag.a+(e.clientX-drag.x)*.002));
    pitch=Math.max(.48,Math.min(.88,drag.b+(e.clientY-drag.y)*.003));refresh();
  };
  canvas.onpointerup=e=>{
    if(drag&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6){
      const r=canvas.getBoundingClientRect();
      islands.forEach(([x,z],i)=>{
        const [a,b]=project([x,.58,z]);
        if(Math.hypot(a-e.clientX+r.left,b-e.clientY+r.top)<scale*2.23)select(i);
      });
    }
    drag=null;
  };
  canvas.onpointercancel=()=>drag=null;
  root.querySelector('#mapCenter').onclick=()=>{yaw=-.075;pitch=.65;draw(0)};
  root.querySelector('#weather').onclick=e=>{
    weather=(weather+1)%3;root.dataset.sky=weather;
    e.currentTarget.textContent=['☾ Gece','☀ Gündüz','☂ Yağmur'][weather];draw(0);
  };
  root.querySelector('#quality').onclick=e=>{
    cheap=!cheap;e.currentTarget.textContent=cheap?'Ekonomik':'Yüksek kalite';resize();
  };
  document.addEventListener('visibilitychange',refresh);
  return ()=>{observer.disconnect();cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',refresh)};
}
