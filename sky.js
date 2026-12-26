import * as THREE from "three";
import { createFinale } from "./finale.js";
import { palettes, scenes } from "./config.js";
import { bus } from "./store.js";

const schemes = Object.keys(palettes);
const colors = Object.values(palettes).map(row => row.map(hex => new THREE.Color(hex).convertLinearToSRGB()));
export function createTheme() {
  const theme = { base: new THREE.Color(), deep: new THREE.Color(), pearl: new THREE.Color() };
  let started, lastName, auto, active;
  return (config, time) => {
    if (auto !== config.audio.autoColor || lastName !== config.colorScheme) {
      started = time;
      lastName = config.colorScheme;
      auto = config.audio.autoColor;
      active = null;
    }
    const elapsed = auto ? time - started : 0;
    const step = Math.floor(elapsed / 12);
    const i = (schemes.indexOf(lastName) + step) % schemes.length;
    if (active !== i) {
      active = i;
      bus.emit("theme:active", schemes[i]);
    }
    const prev = colors[(i + schemes.length - 1) % schemes.length];
    const t = step ? THREE.MathUtils.smoothstep(elapsed % 12, 0, 1.5) : 1;
    theme.base.lerpColors(prev[0], colors[i][0], t);
    theme.deep.lerpColors(prev[1], colors[i][1], t);
    theme.pearl.lerpColors(prev[2], colors[i][2], t);
    theme.glow = config.setting.glow;
    return theme;
  };
}

// 屏幕空间的极光与星云保持在远景，轨道相机只移动前面的星点与树。
function backdrop(scene, renderer) {
  const uniforms = { uTime:{value:0}, uIce:{value:0}, uBase:{value:null}, uDeep:{value:null} };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    uniforms, depthWrite:false, depthTest:false,
    vertexShader:`varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader:`
      varying vec2 v;
      uniform vec3 uBase,uDeep;
      uniform float uTime, uIce;
      float hash(vec2 p){
        vec3 p3=fract(vec3(p.xyx)*.1031);
        p3+=dot(p3,p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec2 p=v;
        float t=uTime*.095;
        vec3 bg=vec3(.008,.022,.061);
        float cloud=noise(p*4.+t*.12)*.55+noise(p*12.-t*.24)*.28+noise(p*33.)*.12+noise(p*83.)*.05;
        if(uIce>.5) {
          float nebula=exp(-abs(p.y-.28-p.x*.55+cloud*.32-.18)*4.);
          bg+=mix(vec3(.13,.22,.48),uDeep,.24)*nebula*cloud*cloud*.97;
          bg+=vec3(.036,.073,.115)*cloud;
        } else {
          for(int i=0;i<2;i++){
            float j=float(i);
            float x=p.x*6.+j*3.+t*.4;
            float y=p.y-.61-.14*j+.113*sin(x+t)+.051*sin(2.75*x-.9*t)+.07*(cloud-.5);
            float light=exp(-abs(y)*mix(24.,6.,smoothstep(-.03,.05,y)));
            float rays=noise(vec2(x*47.+y*22.,t))*.25+noise(vec2(x*13.+y*6.,t))*.6;
            vec3 col=mix(mix(vec3(.03,.97,.71),uBase,.36),mix(vec3(.45,.23,.98),uDeep,.32),.5+.5*sin(x+2.));
            bg+=col*light*(.10+.27*rays)*(.4+.6*cloud);
          }
          bg+=uDeep*cloud*.05;
        }
        bg+=uBase*.067*exp(-abs(p.y-.17)*12.)*cloud;
        gl_FragColor=vec4(bg+(hash(gl_FragCoord.xy)-.5)/255.,1.);
      }`
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  scene.add(mesh);

  // 手势模式下慢速极光单独刷新。树、照片、雪和准星仍逐帧更新。
  const target = new THREE.WebGLRenderTarget(1,1,{depthBuffer:false});
  const cached = new THREE.Mesh(mesh.geometry, new THREE.ShaderMaterial({
    depthWrite:false, depthTest:false, uniforms:{ sky:{value:target.texture} },
    vertexShader:mesh.material.vertexShader,
    fragmentShader:"varying vec2 v; uniform sampler2D sky; void main(){gl_FragColor=texture2D(sky,v);}"
  }));
  cached.frustumCulled = false;
  cached.renderOrder = mesh.renderOrder;
  cached.visible = false;
  scene.add(cached);
  const camera = new THREE.Camera();
  let last = -Infinity;
  function refresh(time, live) {
    mesh.visible = !live;
    cached.visible = live;
    if (!live) {
      if (target.width > 1) target.setSize(1,1);
      last = -Infinity;
      return;
    }
    const w = renderer.domElement.width, h = renderer.domElement.height;
    if (time - last < 1/15 && target.width === w && target.height === h) return;
    last = time;
    target.setSize(w,h);
    mesh.visible = true;
    renderer.setRenderTarget(target);
    renderer.render(mesh,camera);
    renderer.setRenderTarget(null);
    mesh.visible = false;
  }
  return {uniforms,refresh};
}

const tau = Math.PI * 2;
// 小烟花仅占画面一角。把渐变、描边与叠色集中到小画布，避免首次
// 绽放时在全屏雪景画布上启动多种混合和描边管线。
function firework(layer, target, time, area, theme, dpr) {
  const cycle = Math.floor(time / 3.65), age = time % 3.65;
  if (age > 2.75) return;
  const r = Math.min(area.width * .17, area.height * .23);
  const x = area.width * (cycle % 2 ? .78 : .22);
  const y = area.top + area.height * (.25 + .09 * Math.sin(cycle * 18));
  const color = "#" + theme.base.getHexString(THREE.LinearSRGBColorSpace);
  if (r <= 0) return;
  const width = Math.ceil(2.1*r*dpr), height = Math.ceil(2.85*r*dpr);
  if (layer.width !== width || layer.height !== height) {
    layer.width = width;
    layer.height = height;
  }
  const ctx = layer.getContext("2d", {willReadFrequently:true});
  ctx.clearRect(0,0,width,height);
  ctx.save();
  ctx.scale(dpr,dpr);
  ctx.translate(1.05*r,1.05*r);
  ctx.globalCompositeOperation = "lighter";
  const distance = t => 1 - Math.exp(-1.9 * t);
  const halo = ctx.createRadialGradient(0,0,0,0,0,r*.71);
  halo.addColorStop(0, color);
  halo.addColorStop(1, color + "00");
  ctx.globalAlpha=.34*Math.exp(-age*3);
  ctx.fillStyle=halo;
  ctx.fillRect(-r,-r,2*r,2*r);
  ctx.lineCap="round";
  for (let i=0;i<108;i++) {
    const a=i*2.4 + cycle;
    const speed = r * (.46 + .52 * Math.abs(Math.sin(i*812.7)));
    const dx = speed*Math.cos(a), dy = speed*Math.sin(a);
    const light = Math.max(0, 1 - age/(1.7 + i%9*.12)) * (.75 + .23*Math.cos(age*14+i));
    ctx.strokeStyle = i%3 ? color : "#ffe3ab";
    ctx.fillStyle = ctx.strokeStyle;
    const fall = r*(.067+i%5*.009);
    const headX=dx*distance(age), headY=dy*distance(age)+fall*age*age;
    ctx.globalAlpha = light;
    ctx.lineWidth = i%4 ? 1 : 1.6;
    ctx.beginPath();
    ctx.moveTo(headX,headY);
    const t = Math.max(0,age-.085);
    ctx.lineTo(dx*distance(t),dy*distance(t)+fall*t*t);
    ctx.stroke();
    for (let j=1;j<=9;j++) {
      const s=age-j*.044;
      if(s<0) break;
      ctx.globalAlpha=light*(1-j*.1)*.7;
      ctx.fillRect(dx*distance(s),dy*distance(s)+fall*s*s,1.2,1.2);
    }
    ctx.globalAlpha = light;
    ctx.fillStyle="#fff8df";
    ctx.fillRect(headX-1,headY-1,2,2);
  }
  ctx.restore();
  target.drawImage(layer,x-1.05*r,y-1.05*r,width/dpr,height/dpr);
}

export function createSky(scene, renderer) {
  const {uniforms, refresh} = backdrop(scene, renderer);
  const finale = createFinale(scene);
  const layer = document.createElement("canvas");
  const canvas = document.getElementById("weather");
  const ctx = canvas.getContext("2d");
  const flakes = Array.from({ length:1100 }, () => ({
    x: Math.random(), y: Math.random(), depth: Math.random(), phase: Math.random()*tau,
  }));
  const crystal = new Path2D();
  for (let i=0; i<6; i++) {
    const a = i*tau/6, x = Math.cos(a), y = Math.sin(a);
    crystal.moveTo(0,0); crystal.lineTo(x*6,y*6);
    crystal.moveTo(x*4-y*1.5,y*4+x*1.5); crystal.lineTo(x*2.5,y*2.5);
    crystal.lineTo(x*4+y*1.5,y*4-x*1.5);
  }
  let launch;
  return (config, theme, time, age, area, finaleAge, live) => {
    const ice = config.scene === scenes[1];
    uniforms.uIce.value = Number(ice);
    uniforms.uBase.value = theme.base;
    uniforms.uDeep.value = theme.deep;
    uniforms.uTime.value = time;
    refresh(time,live);
    const w = innerWidth, h = innerHeight, d = Math.min(1.5, devicePixelRatio);
    const celebrating = finale(finaleAge,w,h,area);
    if (canvas.width !== Math.round(w*d) || canvas.height !== Math.round(h*d)) {
      canvas.width = Math.round(w*d); canvas.height = Math.round(h*d);
      ctx.setTransform(d,0,0,d,0,0);
    }
    ctx.clearRect(0,0,w,h);
    if (!ice && age>=8.64 && !celebrating) {
      launch ??= time;
      firework(layer, ctx, time-launch, area, theme, d);
    } else launch = null;
    const count = Math.min(flakes.length, Math.round(Math.max(85,w*h/4600)*config.setting.snow));
    ctx.fillStyle = ctx.strokeStyle = "#d8f1ff";
    for (let i=0;i<count;i++) {
      const f = flakes[i], z=f.depth;
      const x = f.x*(w+60)-30+Math.sin(time*.44+f.phase)*25;
      const y = (f.y*(h+28)+time*(13+z*z*58))%(h+28)-14;
      ctx.globalAlpha = .12+.48*z+.1*Math.sin(time*1.4+f.phase);
      if (ice && i%13===0) {
        ctx.save();
        ctx.translate(x,y); ctx.rotate(f.phase+time*.24);
        ctx.stroke(crystal);
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(x,y,.42+z*z*1.48,0,tau); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  };
}
