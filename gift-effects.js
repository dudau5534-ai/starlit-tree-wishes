import { getConfig, updateConfig, subscribe } from "./config.js";

// 绘制一次远景，近景雪与短暂的鼠标星尘共用一个有上限的动画循环。
export function night(stage, reduced, signal) {
  const woods = stage.querySelector(".gift-woods");
  const canvas = stage.querySelector(".gift-snow");
  const ctx = canvas.getContext("2d");
  const flakes = [], sparks = [];
  let width, height, frame, last = performance.now();
  // 预先绘制小光斑。开盖时复用雪景画布，不临时合成整屏渐变图层。
  const glow = document.createElement("canvas");
  glow.width = glow.height = 192;
  const light = glow.getContext("2d");
  const gradient = light.createRadialGradient(96,96,0,96,96,96);
  gradient.addColorStop(.09,"white");
  gradient.addColorStop(.24,"#fff2c1dd");
  gradient.addColorStop(.5,"#ffb25963");
  gradient.addColorStop(1,"#ffb25900");
  light.fillStyle = gradient;
  light.fillRect(0,0,192,192);
  let shine;

  function flash(actor) {
    const box = actor.getBoundingClientRect();
    shine = { x:box.left+box.width/2, y:box.top+box.height*.45, r:box.width, start:performance.now() };
  }

  function size(layer) {
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    layer.width = layer.clientWidth * dpr;
    layer.height = layer.clientHeight * dpr;
    layer.getContext("2d").setTransform(dpr,0,0,dpr,0,0);
  }

  function resize() {
    size(woods);
    size(canvas);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const bg = woods.getContext("2d"), h = woods.clientHeight;
    let seed = 25;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const [i, color] of ["#235066","#16394d","#0c2438","#081a2f"].entries()) {
      function ground(x) {
        return h * (.54 + .135*i - .34*Math.pow(x/width*2-1,2) + .065*Math.cos(10*x/width+i*2));
      }
      bg.fillStyle = color;
      bg.beginPath();
      bg.moveTo(0,h);
      for(let x=0;x<=width+4;x+=4) bg.lineTo(x,ground(x));
      bg.lineTo(width,h);
      bg.fill();
      for (let x = 0; x < width; x += 6 + random()*h*.105) {
        const top = ground(x);
        const tree = h*(.04 + random()*(.18+i*.13))*(.32 + Math.abs(x/width-.5)*1.9);
        bg.fillStyle = color;
        for (let j=0;j<5;j++) {
          const y = top - tree*(1-j*.18), r = tree*(.075+j*.033);
          bg.beginPath();
          bg.moveTo(x,y);
          bg.quadraticCurveTo(x+r*.5,y+tree*.22,x+r,y+tree*.34);
          bg.lineTo(x-r,y+tree*.34);
          bg.quadraticCurveTo(x-r*.5,y+tree*.22,x,y);
          bg.fill();
        }
        if (random() < .23) {
          bg.fillStyle = "#ffda9399";
          bg.beginPath(); bg.arc(x,top-tree*.47,1.25,0,7); bg.fill();
        }
      }
    }
    flakes.length = 0;
    const count = Math.min(210,Math.max(65,width*height/6200));
    for (let i=0;i<count;i++) flakes.push({
      x: Math.random()*width, y: Math.random()*height,
      r: .4 + Math.random()**3*2, phase: Math.random()*6, fixed: i%3===0
    });
    if (reduced) draw(performance.now());
  }

  function sparkle(x,y,r) {
    ctx.beginPath();
    ctx.moveTo(x,y-r);
    ctx.quadraticCurveTo(x,y,x+.76*r,y);
    ctx.quadraticCurveTo(x,y,x,y+r);
    ctx.quadraticCurveTo(x,y,x-.76*r,y);
    ctx.quadraticCurveTo(x,y,x,y-r);
    ctx.fill();
  }
  function draw(now) {
    const dt = Math.min(.05,(now-last)/1000);
    last = now;
    ctx.clearRect(0,0,width,height);
    for (const f of flakes) {
      const twinkle = Math.sin(now*.0017+f.phase);
      ctx.globalAlpha = .44 + twinkle*.25;
      if (f.fixed) {
        ctx.fillStyle = "#ffdfa1";
        sparkle(f.x,f.y,2+f.r*2.7);
      } else {
        ctx.fillStyle = "#fff";
        f.y += dt*(5+f.r*12);
        if (f.y>height+3) f.y = -3;
        ctx.beginPath(); ctx.arc(f.x+twinkle*7,f.y,f.r,0,7); ctx.fill();
      }
    }
    if (shine) {
      const t = Math.max(0,(now-shine.start)/950);
      if (t>=1) shine=null;
      else {
        const r = shine.r * (.13 + .87 * (1 - (1-t)**3));
        ctx.globalAlpha = Math.min(1,t*5) * (1-t*t);
        ctx.drawImage(glow,shine.x-r,shine.y-r,r*2,r*2);
      }
    }
    for (let i = sparks.length-1;i>=0;i--) {
      const p = sparks[i];
      p.life -= dt;
      if (p.life<=0) { sparks.splice(i,1); continue; }
      p.x += p.vx*dt; p.y += p.vy*dt; p.vy += 120*dt;
      ctx.globalAlpha = Math.min(1,p.life*3);
      ctx.fillStyle = p.color;
      sparkle(p.x,p.y,p.r*ctx.globalAlpha);
    }
    if (!reduced) frame = requestAnimationFrame(draw);
  }
  resize();
  if (!reduced) frame = requestAnimationFrame(draw);
  window.addEventListener("resize", resize, {signal});
  signal.addEventListener("abort", () => cancelAnimationFrame(frame));
  function scatter(x,y,count=1) {
    if (reduced) return;
    for (let i=0;i<count && sparks.length<120;i++) {
      const a = Math.random()*6.28, speed = count===1 ? 15 : 45+Math.random()*240;
      sparks.push({x,y,vx: Math.cos(a)*speed,vy: Math.sin(a)*speed-35,
        life: count===1 ? .42 : .55+Math.random()*.45, r: (count===1?2:4)*(1+Math.random()*2),
        color: ["#ffd485","#fff9d8","#ffa748"][i%3]});
    }
  }
  return {sparks:scatter,flash};
}

// 开场音效单独混音。浏览器锁住音频时不排队，避免解锁后一起响。
export function createFoley(button, signal) {
  let audio, mix, noise, cueTime, entrance;
  let enabled, lastChase = -Infinity;
  const sources = new Set();
  function unlock() {
    if (!enabled || !window.AudioContext) return;
    if (!audio) {
      try {
        audio = new AudioContext();
        audio.addEventListener("statechange", scheduleEntrance, {signal});
        mix = audio.createGain();
        mix.gain.value = .8;
        mix.connect(audio.createDynamicsCompressor()).connect(audio.destination);
        noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
        const data = noise.getChannelData(0);
        for (let i=0; i<data.length; i++) data[i] = Math.random()*2-1;
      } catch { return; }
    }
    if (audio.state === "suspended") audio.resume().catch(()=>{});
  }
  // 同一个短包络可用于扫频振荡器和带通噪声。后者模拟破风、丝带与碰撞。
  function sweep(start, end, duration, level, delay=0, air=false) {
    const t = cueTime + delay;
    const source = air ? audio.createBufferSource() : audio.createOscillator();
    let node = source;
    if (air) {
      source.buffer = noise;
      node = audio.createBiquadFilter();
      node.type = "bandpass";
      node.Q.value = 1.4;
      source.connect(node);
    }
    node.frequency.setValueAtTime(start,t);
    node.frequency.exponentialRampToValueAtTime(end,t+duration);
    const env = audio.createGain();
    env.gain.setValueAtTime(0,t);
    env.gain.linearRampToValueAtTime(level,t+(air ? duration*.28 : .007));
    env.gain.exponentialRampToValueAtTime(.0001,t+duration);
    node.connect(env).connect(mix);
    sources.add(source);
    source.onended = () => sources.delete(source);
    source.start(t);
    source.stop(t+duration);
  }
  function bell(hz, level, delay=0) {
    sweep(hz,hz*.992,.55,level,delay);
    sweep(hz*2.69,hz*2.68,.21,level*.32,delay);
    sweep(5400,2700,.09,level*.6,delay,true);
  }
  function spring(hz, delay=0, level=.067) {
    sweep(hz,hz*2.9,.14,level,delay);
    sweep(hz*2.6,hz*1.3,.21,level*.55,delay+.087);
  }
  const cues = {
    arrive() { bell(1480,.033); bell(1960,.024,.115); },
    rise() { sweep(155,930,.47,.085); spring(300,.24,.046); },
    land() { sweep(410,100,.185,.105); sweep(290,470,.096,.033,.084); },
    jingle() { bell(2140,.019); bell(1780,.014,.074); },
    question() { sweep(650,1150,.13,.054); bell(1320,.03,.06); },
    second() { bell(1050,.051); bell(1575,.033,.1); },
    chase() { sweep(2550,530,.15,.13,0,true); sweep(760,260,.12,.046); },
    bounce() { spring(205+Math.random()*105); },
    puzzled() { sweep(470,830,.16,.037,.06); sweep(860,660,.12,.026,.155); },
    bubble() { sweep(610,1220,.088,.037); },
    confirm() { sweep(510,1070,.26,.065); bell(1610,.028,.068); },
    boot() { sweep(350,3600,.22,.27,0,true); },
    kick() { sweep(240,44,.28,.19); sweep(1230,175,.125,.29,0,true); },
    hat() { sweep(1150,190,.54,.054,.063); },
    slide() { sweep(470,92,.45,.062); sweep(1600,320,.47,.105,.05,true); },
    settle() { sweep(260,75,.22,.09); spring(158,.064); },
    dodge() { spring(315+Math.random()*125,0,.055); },
    rattle() {
      for (const t of [0,.075,.145]) sweep(1310,420,.064,.12,t,true);
      sweep(310,190,.082,.038,.055);
    },
    bow() { sweep(715,1510,.105,.026,.09); },
    windup() { sweep(170,620,.43,.076); sweep(270,2300,.49,.13,0,true); },
    punch() { sweep(174,32,.4,.24); sweep(960,150,.19,.36,0,true); },
    release() { spring(245,.09,.08); },
    ribbon() { sweep(4800,980,.32,.14,0,true); sweep(780,1660,.35,.037); },
    lid() { sweep(260,1050,.22,.085); sweep(550,4200,.4,.25,0,true); },
    stars() {
      for (let i=0; i<8; i++) bell(1300+Math.random()*1800,.019,i*.056);
    }
  };
  function cue(name, delay = 0) {
    if (!enabled || !mix || signal.aborted || document.hidden) return;
    if (audio.state !== "running") return;
    cueTime = audio.currentTime + delay;
    cues[name]();
  }
  function sync({audio: config}) {
    if (enabled === config.giftSound) return;
    enabled = config.giftSound;
    button.setAttribute("aria-pressed", String(enabled));
    button.title = enabled ? "关闭开场音效" : "开启开场音效";
    if (enabled) unlock();
    else for (const source of sources) source.stop();
  }
  sync(getConfig());
  const off = subscribe(sync);
  for (const event of ["pointerdown","touchend","keydown","click"]) {
    window.addEventListener(event, unlock, {capture:true, signal});
  }
  button.onclick = () => {
    updateConfig("audio.giftSound", !enabled);
    if (enabled) cue("jingle");
  };
  // 首屏渲染可能会拖延主线程定时器。由音频线程按动画时间安排各次回弹。
  // 浏览器解锁时只安排尚未发生的动作，避免一次性补播。
  function scheduleEntrance() {
    if (!entrance || !enabled || audio?.state !== "running") return;
    const elapsed = (performance.now() - entrance.start) / 1000;
    if (elapsed < .10) cue("arrive");
    if (!entrance.reduced) {
      for (const [name, time] of [["rise",.17], ["land",.74], ["jingle",.91]]) {
        if (elapsed <= time) cue(name, time-elapsed);
      }
    }
    entrance = null;
  }
  signal.addEventListener("abort", () => {
    off();
    audio?.close().catch(()=>{});
  });
  return {
    cue,
    begin(reduced) {
      entrance = {start:performance.now(), reduced};
      scheduleEntrance();
    },
    chase(round, attempt, bubble) {
      const now = performance.now();
      if (now-lastChase<230) return;
      lastChase = now;
      if (round) {
        cue("dodge"); cue("rattle"); cue("bow");
      } else {
        cue(attempt===1 ? "chase" : "bounce");
        if (attempt<=2) cue("puzzled");
      }
      if (bubble) cue("bubble");
    }
  };
}
