// 红金树的几何与材质。所有装饰读同一组展开、心愿淡出与开场参数。
import * as THREE from "three";
import { createArrival } from "./arrival.js";

const TAU = 2 * Math.PI;
const H = 10.55, BASE = -5.10, R = 4.02;
const clamp = (v, lo=0, hi=1) => Math.min(hi, Math.max(lo, v));
const ease = (a,b,x) => { const t = clamp((x-a)/(b-a)); return t*t*(3-2*t); };
const radius = t => R * Math.pow(Math.max(0, 1-t), 0.89);
const xyz = (r, a, y) => [r * Math.sin(a), y, r * Math.cos(a)];

export function treePoint(t, angle, offset) {
  const [x,y,z] = xyz(radius(t) + offset, angle, BASE + t*H);
  return {x,y,z};
}

const vertex = `
  attribute vec3 aScatter;
  attribute vec3 aTint;
  attribute vec4 aData;
  uniform float uTime, uAge, uSpread, uFade, uDpr;
  uniform vec3 uBase,uDeep,uPearl;
  uniform float uGlow;
  varying vec3 tint;
  varying float kind, phase, alpha;
  void main(){
    float t = aData.w;
    float size = aData.x;
    kind = aData.z;
    phase = aData.y;
    // 照片墙完全展开后，地面倒影和灯光晕已透明，不再覆盖屏幕像素。
    if (kind>4.5 && uSpread>.999) {
      gl_Position = vec4(2.,2.,2.,1.);
      gl_PointSize = 1.;
      alpha = 0.;
      return;
    }
    // 原装饰的亮度和冷暖分布作为着色权重，切换主题只需改变 uniform。
    float brightness=max(aTint.r,max(aTint.g,aTint.b));
    tint = mix(uDeep,uBase,smoothstep(.02,.68,aTint.g));
    if(kind<.5) tint = mix(tint,uPearl,.22*aTint.b)*brightness*.87;
    else if(kind>2.5 && kind<3.5) tint=mix(tint,uPearl,smoothstep(.51,.83,aTint.b));
    else tint=mix(tint,uPearl,smoothstep(.1,.94,aTint.g)*.89);
    if(kind>5.5) size *= .65+.76*uGlow;
    float k = uSpread;
    float light = 1.;
    vec3 p = position;
    float gathering = 0.;
    float build = clamp((uAge-4.70)/1.50, 0., 1.);
    if(kind > 4.5 && kind < 5.5){
      // 先由中心向外撒出一层星砂。外圈越过树裙，跳动几下后落回倒影的位置。
      float seed = fract(phase*53.7);
      float roll = clamp((build-.078*seed)/(.115+.09*phase),0.,1.);
      float fan = 1.-pow(1.-roll,3.);
      float settle = smoothstep(.18,.47,build);
      p.xz *= .035+fan*(.965+(.45*seed-.08)*(1.-settle));
      p.y += (1.-settle)*(.1*aScatter.y + abs(sin(roll*8.))*1.1*(1.-roll));
      light = smoothstep(0.,.27,roll) * (1.-k);
      size *= 1.+(1.-settle)*(.55+seed);
      tint = mix(mix(vec3(1.,.68,.27),uPearl,phase), tint, settle);
    } else {
      if(build<1.){
        // 按目标高度堆积。每粒从已落定的枝层上方翻起，再落在自己的枝梢。
        float ripple = sin(p.x*1.6+t*10.)*cos(p.z*1.3-t*6.);
        float end = .246 + .694*t + .060*phase + .046*ripple*t*(1.-t)*4.;
        float rise = clamp((build-end+.123)/.123,0.,1.);
        if(rise<=0.){
          gl_Position=vec4(2.,2.,2.,1.);
          gl_PointSize=1.;
          alpha=0.;
          return;
        }
        float form = smoothstep(0.,1.,rise);
        if(kind>2.5){
          light = smoothstep(.54,1.,rise);
        }else{
          gathering = 1.-form;
          vec2 drift = aScatter.xz*(.12+.055*phase);
          p.xz += gathering*(drift+vec2(-p.z,p.x)*.31);
          p.y -= gathering * min(1.5, .2 + 10.55*t);
          p.y += sin(3.14159*rise)*(.26+1.04*fract(phase*27.1));
          light = smoothstep(.0,.42,rise);
          tint = mix(mix(uBase,vec3(1.,.78,.41),step(.78,phase)),tint,form);
          size *= 1.+gathering*.48;
        }
      }
      vec3 wave = vec3(sin(uTime*.7 + phase*63.),cos(uTime*.55+phase*17.),sin(uTime*.65+phase*54.));
      p = mix(p, aScatter + wave*.52, k);
    }
    vec4 mv = modelViewMatrix * vec4(p,1.);
    float scale = 19. / max(-mv.z, .2);
    // 远处的枝条更暗，近处彩灯偶尔闪出十字高光。
    float z = (modelViewMatrix * vec4(p,0.)).z;
    float front = smoothstep(-1.9,1.15,z);
    float tw = .5 + .5*sin(uTime * (1.45+phase*1.22) + phase*357.);
    float intensity = .43 + .55*tw;
    if(kind<.5) intensity *= mix(.71,.22,k);
    else if(kind<1.5) intensity *= mix(1.08,.39,k);
    else if(kind<2.5) {
      float pulse = pow(tw,12.);
      size *= (.5+.8*pulse);
      intensity = .22+1.12*pulse;
    }
    else if(kind<3.5) intensity = .97;
    else if(kind<4.5) intensity *= 1.12;
    else if(kind<5.5) intensity *= .50;
    else intensity *= .13 * (1.-k);
    if(kind < 4.5 || kind > 5.5) intensity *= mix(mix(.32,1.,front),.80,max(k,gathering));
    if(kind<1.5 || kind>5.5) intensity *= mix(1.,.87-.45*smoothstep(.56,1.,t),1.-max(gathering,k));
    if(kind>5.5) intensity *= 1.7*uGlow;
    else if(kind<2.5 || kind>3.5) intensity *= .7+.64*uGlow;
    alpha = clamp(intensity * light * uFade,0.,1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = max(1.,size * scale * uDpr * (1.-.3*k));
  }
`;

const fragment = `
  varying vec3 tint;
  varying float kind, phase, alpha;
  void main(){
    vec2 uv = (gl_PointCoord-.5)*2.;
    float r2 = dot(uv,uv);
    if (r2>1.) discard;
    if (kind>2.5 && kind<3.5){
      // 球形饰品在掠射角带一圈反射，表面映出两扇亮窗与下方的暖光。
      vec3 n = vec3(uv.x,-uv.y,sqrt(1.-r2));
      vec3 refl = reflect(vec3(0.,0.,-1.), n);
      float horizon = smoothstep(-.34,.33,refl.y+refl.x*.26);
      float rim = pow(1.-n.z,1.6);
      vec3 c = tint * (.22 + .47*horizon + .25*max(0.,-refl.y));
      c += vec3(1.,.93,.78) * (.12*horizon + .64*rim);
      c += (.15+.12*sin(phase*100.))*vec3(1.,.88,.56)*exp(-26.*pow(abs(refl.y+.52+refl.x*.32),2.));
      c += vec3(1.,.97,.88)*pow(max(dot(n,normalize(vec3(-.43,.56,.82))),0.),45.)*1.85;
      c += vec3(1.,.81,.65)*pow(max(dot(n,normalize(vec3(.59,.48,.64))),0.),100.);
      gl_FragColor=vec4(c,alpha*(1.-smoothstep(.80,1.,r2)));
      return;
    }
    float r = sqrt(r2);
    float core = 1.-smoothstep(0.,.47,r);
    float halo = pow(1.-r,2.);
    float glow = .78*core+.72*halo;
    vec3 c = tint;
    if(kind>1.5 && kind<2.5){
      vec2 ray = abs(uv);
      float spike = exp(-min(ray.x,ray.y)*55.) * (1.-r);
      glow = 1.48*exp(-r*16.) + .24*halo + .77*spike;
      c = mix(c,vec3(1.,.97,.9),exp(-r*7.));
    }
    gl_FragColor = vec4(c, alpha*glow);
  }
`;

// 按层生成枝条，枝梢成簇、枝内有空隙。用固定种子让装饰在刷新后保持原位。
function makePine(root, uniforms) {
  let seed = 12252026;
  const rnd = () => { seed = Math.imul(1664525,seed) + 1013904223 | 0; return (seed>>>0)/4294967296; };
  const range = (lo,hi) => lo + (hi-lo)*rnd();
  const choose = list => list[Math.floor(rnd()*list.length)];
  const base = [], dust = [], tint = [], data = [];
  const baubles = [], halos = [];
  const needles = [0x662a31,0x84232c,0xad3540,0x693033,0xc68162,0x914343,0xefabb0,0xa26456,0xe8ac76];
  const lights = [0xffb75e,0xffdf95,0xffdbba,0xfff2e1,0xffded8,0xffaf8e,0xff3b23];
  function put(pos,hex,size,kind){
    base.push(...pos);
    const a = rnd()*TAU, u = rnd()*2-1, r = range(5.5,12.5);
    const b = r * Math.sqrt(1-u*u);
    dust.push(b*Math.sin(a),u*r*.74,b*Math.cos(a));
    tint.push((hex>>16)/255,((hex>>8)&255)/255,(hex&255)/255);
    data.push(size, rnd(), kind, clamp((pos[1]-BASE)/H));
  }

  for(let tier=0;tier<14;tier++){
    const t = tier/14, branches = Math.round(26-15*t);
    for(let j=0;j<branches;j++){
      const a = TAU*(j + range(-.24,.24))/branches + tier*2.4;
      const height = BASE+t*H+range(-.21,.20);
      const len = radius(t)*range(.88,1.06);
      const bend = range(-.22,.22);
      for(let k=0;k<Math.floor(295-125*t);k++){
        const f = .08+.92*Math.sqrt(rnd());
        const offset = (rnd()+rnd()-1);
        const w = (.14+.33*(1-f))*(1-.6*t);
        const l = len*f;
        const side = w*offset;
        const y = height + (1-f)*(.88-.35*t) + .16*Math.sin(f*6.+.5)
                  + range(-.11,.13) + Math.abs(side)*.48;
        const pos = xyz(l+range(-.09,.13),a+bend*(1.-f)+side/(l+.15),y);
        const lamp = rnd()<.089 && f>.5;
        const hue = choose(lamp?lights:needles);
        put(pos,hue,lamp?range(2.3,7.6):range(1.35,3.85),lamp?1:0);
        if(lamp && k%4===0) halos.push([pos,hue,19+f*17,6]);
        if(lamp && rnd()<.045) put(pos,choose(lights),range(12,38),2);
      }
      if((j+tier)%2===0 && rnd()<.91){
        const color = choose([0xffac34,0xffcb52,0xffd889,0xec111c,0xe40610,0xff1a0c,0xfff3d4,0xd9d7ce]);
        const p = xyz(len+.08,a,height+.14);
        const size = range(8,19)*(1-.53*t);
        baubles.push([p,color,size,3]);
        if(rnd()<.4) put([p[0]-.07,p[1]+.12,p[2]],0xffdeb2,range(9,22),2);
      }
    }
  }
  // 顶梢与伸出树冠的零散星尘
  for(let i=0;i<5000;i++){
    const t = i<1100 ? range(.895,1) : rnd();
    put(xyz(radius(t)*range(.62,1.12),rnd()*TAU,BASE+t*H),choose(needles),range(.9,3.0),0);
  }
  // 贴枝下垂的珍珠灯串
  for(let row=0;row<7;row++){
    const level=.057+.133*row, segments= Math.round(8-level*4);
    const count=Math.round(185*(1-level)+24);
    for(let i=0;i<count;i++){
      const a = i*TAU/count;
      const t = level+.018*Math.cos(segments*a+row*1.3)+.009*Math.cos(3*a+row);
      const p = xyz(radius(t)*1.005,a,BASE+H*t);
      put(p, i%4?0xffd187:0xffefd2,i%4?range(3.1,5.1):range(5.7,8.4),4);
      if(i%14===0) put(p,0xffcd7b,range(14,32),2);
    }
  }
  for(const args of halos) put(...args);
  // 树裙的细枝比上层更长，稍向下垂，避免底部只留下悬空的装饰球。
  for(let i=0;i<7600;i++){
    const a=rnd()*TAU,r=R*Math.sqrt(rnd());
    const y=BASE+.16+.16*Math.sin(a*18.)+range(-.24,.37);
    const lamp=i%14===0;
    put(xyz(r,a,y),choose(lamp?lights:needles),lamp?range(3,7):range(1.2,3.7),lamp?1:0);
  }
  // 地面的金色倒影围绕树脚，不随手势散到空中。
  for(let i=0;i<4800;i++){
    const r = i%3 ? 4.26+range(-.27,.27) : Math.sqrt(rnd())*4.8;
    put(xyz(r,rnd()*TAU,BASE-.38+range(-.06,.07)),choose([0xffb968,0xe8612b,0xff9672]),range(.7,3.8),5);
  }
  const n = base.length/3;
  baubles.sort((a,b)=>a[0][2]-b[0][2]).forEach(args=>put(...args));
  const geo = new THREE.BufferGeometry();
  for(const [key,arr,stride] of [["position",base,3],["aTint",tint,3],["aData",data,4],["aScatter",dust,3]]){
    geo.setAttribute(key,new THREE.Float32BufferAttribute(arr,stride));
  }
  geo.addGroup(0,n,0);
  geo.addGroup(n,baubles.length,1);
  const material = blending => new THREE.ShaderMaterial({
    uniforms,vertexShader:vertex,fragmentShader:fragment, transparent:true,depthWrite:false,blending
  });
  const points = new THREE.Points(geo,[material(THREE.AdditiveBlending),material(THREE.NormalBlending)]);
  points.frustumCulled = false;
  points.renderOrder = 1;
  root.add(points);
  return points;
}

// 螺旋缎带为双面网格。两道金线随弧长和视角闪光，树后那段渐隐。
function makeRibbon(root,uniforms){
  const vertices=[],uv=[],index=[];
  const steps=720;
  for(let i=0;i<=steps;i++){
    const s=i/steps, t=1-s;
    const a=TAU*(t*3.90-.24);
    const r=radius(t)*1.105+.17;
    const h=BASE+H*t+.07;
    const mid=h+.045*(1.2-h)*r*Math.cos(a);
    const w=(.06+.126*s)*(.55+.45*ease(0,.043,s))*(1-.87*ease(.96,1,s));
    const roll=.42*Math.sin(a+1)+.25*Math.sin(a*1.7);
    for(const side of [-1,1]){
      vertices.push(...xyz(r+side*w*Math.sin(roll),a,mid+side*w*Math.cos(roll)));
      uv.push((side+1)/2,s);
    }
    const k=i*2;
    if(i)index.push(k-2,k-1,k,k,k-1,k+1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  const material=new THREE.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:`
      varying vec2 st;
      varying float front;
      void main(){
        st=uv;
        vec3 radial=normalize(vec3(position.x,0.,position.z));
        front=(modelViewMatrix*vec4(radial,0.)).z;
        gl_Position=projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader:`
      uniform float uAge, uTime, uFade, uSpread, uGlow;
      uniform vec3 uBase,uDeep,uPearl;
      varying vec2 st;
      varying float front;
      void main(){
        float u=st.x, v=st.y;
        float tip=clamp((uAge-6.72)/1.92,0.,1.025);
        if(v>tip)discard;
        float hem = abs(u-.5)*2.;
        float spec=.5+.5*cos(v*102.+sin(v*62.)*2. + u*.72 + uTime*.43);
        float glint=pow(spec,9.);
        float grain=fract(sin(dot(floor(st*vec2(26.,2300.)),vec2(31.27,17.25)))*356.21);
        float silk=.84+.14*cos(u*24.+v*13.)+.14*grain;
        vec3 lacquer=mix(uDeep*.47,uBase,.12+spec*.37+glint*.46)*silk;
        vec3 trim=mix(uBase,uPearl,spec*.74+glint*.26);
        vec3 c=mix(lacquer,trim,smoothstep(.72,.91,hem));
        c+=uPearl*.38*exp(-abs(hem-.85)*6.);
        c+=uPearl*.66*pow(grain,14.)*(.4+glint);
        c+=uPearl*exp(-abs(v-tip)*350.);
        c*=.89+.24*uGlow;
        float opacity = .94*smoothstep(-.56,-.055,front) * uFade * (1.-smoothstep(.015,.39,uSpread));
        gl_FragColor=vec4(c,opacity);
      }
    `
  });
  material.forceSinglePass=true;
  const mesh=new THREE.Mesh(g,material);
  mesh.renderOrder=2;
  root.add(mesh);
  return mesh;
}

function makeStar(root,radialTexture){
  const star=new THREE.Group();
  star.position.y=BASE+H+.64;
  const points=[];
  const triangles=[],colors=[],edges=[];
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5, r=i%2?.326:.714;
    points.push(new THREE.Vector3(Math.sin(a)*r,Math.cos(a)*r,0));
  }
  const center=new THREE.Vector3(0,0,.245);
  for(let i=0;i<10;i++){
    const a=points[i],b=points[(i+1)%10];
    triangles.push(...a,...b,...center);
    const color=new THREE.Color(i%2?0x939393:0xf6f6f6);
    colors.push(...color,...color,...new THREE.Color(0xffffff));
    edges.push(a,b,a,center,a.clone().multiplyScalar(.81),b.clone().multiplyScalar(.81));
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(triangles,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  const faces=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({
    vertexColors:true,side:THREE.DoubleSide,transparent:true,depthWrite:false,toneMapped:false
  }));
  const wire=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edges),
    new THREE.LineBasicMaterial({color:0xffecab,transparent:true,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending}));
  const glow=new THREE.Sprite(new THREE.SpriteMaterial({
    map:radialTexture("#fff","rgba(255,255,255,.52)","rgba(255,255,255,0)"),
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false
  }));
  glow.scale.setScalar(3.6);
  faces.renderOrder=3;
  wire.renderOrder=4;
  glow.renderOrder=5;
  star.add(glow,faces,wire);
  root.add(star);
  return (camera,age,time,fade,theme)=>{
    const a=ease(6.03,6.42,age);
    star.visible=a*fade>.001;
    if(!star.visible)return;
    const pulse=Math.sin(time*2.15)*.5+.5;
    faces.material.color.copy(theme.base).convertSRGBToLinear();
    wire.material.color.copy(theme.pearl).convertSRGBToLinear();
    glow.material.color.copy(faces.material.color);
    star.lookAt(camera.position);
    star.rotateY(.42*Math.sin(time*.72));
    star.scale.setScalar(a*(1+.23*Math.sin(Math.PI*ease(6.21,6.88,age))));
    faces.material.opacity=fade*(.39+.12*pulse);
    glow.material.opacity=fade*theme.glow*2*(.26+.13*pulse+.65*Math.exp(-((age-6.36)**2)/.063));
    wire.material.opacity=fade*.98;
  };
}

export function createTree(root,radialTexture,fromGift=false){
  const uniforms = {uTime:{value:0},uAge:{value:0},uSpread:{value:0},uFade:{value:1},uDpr:{value:1}};
  Object.assign(uniforms,{uBase:{value:null},uDeep:{value:null},uPearl:{value:null},uGlow:{value:0}});
  const pine=makePine(root,uniforms);
  const ribbon=makeRibbon(root,uniforms);
  const star=makeStar(root,radialTexture);
  let intro;
  return (camera, time, age, spread, fade, pixelScale, theme, cometAge)=>{
    uniforms.uBase.value=theme.base;
    uniforms.uDeep.value=theme.deep;
    uniforms.uPearl.value=theme.pearl;
    uniforms.uGlow.value=theme.glow;
    uniforms.uDpr.value=pixelScale;
    uniforms.uTime.value=time;
    uniforms.uAge.value=age;
    uniforms.uSpread.value=spread;
    uniforms.uFade.value=fade;
    pine.visible=age>4.7;
    ribbon.visible=age>6.72 && spread<.39;
    star(camera,age,time,fade*(1-ease(.09,.7,spread)),theme);
    if(cometAge<5.45 && !intro) {
      intro=createArrival(root,fromGift);
      fromGift=false;
    }
    if(intro) {
      intro(cometAge,pixelScale);
      if(cometAge>=5.45) intro=null;
    }
  };
}
