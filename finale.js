import * as THREE from "three";

// 展开后的半径按最远两朵的中心距计算。横屏上下各三朵，竖屏左右各三朵。
function layout(shells, width, height) {
  const wide = width >= height;
  const x = .275 * Math.max(width, height);
  const y = .215 * Math.min(width, height);
  // 半径至少为最远中心距的 0.8 倍，最短外圈射线也能保留五分之一以上的交叠。
  const radius = 1.62 * Math.hypot(x, y);
  shells[0].set(width/2, height/2, radius * 1.23);
  for (let i=0; i<6; i++) {
    const a = i%3===1 ? x*(i<3 ? .27 : -.27) : (i%3 - 1)*x;
    const b = (i<3 ? -1 : 1) * y * (i%3===1 ? 1.38 : 1);
    shells[i+1].set(width/2 + (wide ? a : b), height/2 + (wide ? b : a), radius);
  }
}

// 冲击光、连续的尾迹与飘落的余烬共用弹道。所有坐标均为屏幕像素，旋转相机不影响覆盖范围。
const vertex = `
  uniform vec2 viewport;
  uniform vec3 shells[7], colors[7];
  uniform float age, pixels;
  attribute vec3 trail;
  varying vec3 rgb;
  varying float flare;
  void main(){
    int id = int(trail.x);
    vec3 shell = shells[id];
    vec3 color = colors[id];
    float seed = position.z;
    float lag = trail.y;
    float grain = trail.z;
    float life = 1.57 + 1.1*seed;
    float inner = 1.-smoothstep(.36,.7,length(position.xy));
    #ifndef STREAK
      // 未到达的内圈尾迹不产生像素，避免数万枚透明火星堆在爆心。
      if (age < lag*(1.+.72*inner) || (lag>=0. && age>=life)) {
        gl_Position = vec4(2.,2.,2.,1.);
        gl_PointSize = 1.;
        return;
      }
    #endif
    float time = max(0., age-lag*(.54+.46*seed)*(1.+.72*inner));
    float flight = min(1.,(1.-exp(-(3.1-1.42*inner)*time))*1.017);
    float gravity = (.046+.033*seed)*time*time;
    vec2 offset = position.xy*flight+vec2(0.,gravity);
    float intensity = 1.-smoothstep(.62,life,age);
    float size = 1.;
    flare = 0.;
    #ifdef STREAK
      intensity *= (.45+seed*.49+.27*inner)*(1.-lag/.115)*(1.-smoothstep(.47,1.32,age));
    #else
      if(lag<0.){
        // 每一朵的爆心只闪一次。
        offset = vec2(0.);
        size = shell.z*(.48+.29*age);
        intensity = 2.1*exp(-age*3.5);
        flare = 2.;
      } else if(lag==0.){
        size = (9.+seed*7.)*(id==0 ? 1.28 : 1.);
        intensity *= 1.72+.75*cos(age*14.+seed*169.);
        flare = 1.;
      } else {
        float flicker = .54+.46*sin(grain*371.+age*17.);
        intensity *= (1.-lag/.52)*(.25+flicker*.98);
        offset += lag*.037*vec2(sin(grain*145.),cos(grain*246.));
        size = 1.9 + 2.35*grain;
      }
    #endif
    if(seed>.83) color=mix(color,vec3(1.,.77,.38),.66);
    rgb = color * intensity;
    vec2 p = (shell.xy+offset*shell.z)/viewport;
    gl_Position = vec4(p*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
    gl_PointSize = max(1.,size*pixels);
  }
`;

const fragment = `
  varying vec3 rgb;
  varying float flare;
  void main(){
    vec3 light = rgb;
    #ifndef STREAK
      vec2 uv = abs(gl_PointCoord*2.-1.);
      float r = length(uv);
      if(r>1.) discard;
      if(flare>1.5){
        light = rgb*(exp(-4.4*r)+exp(-min(uv.x,uv.y)*57.-r*8.))*(1.-r*r);
      }else if(flare>.5){
        float core = 1.-smoothstep(.02,.24,r);
        float rays = exp(-min(uv.x,uv.y)*36.)*(1.-r);
        light = rgb*(.78*exp(-3.9*r)+.27*rays) + sqrt(rgb)*core;
      } else light *= 1.-smoothstep(.12,1.,r);
    #endif
    gl_FragColor=vec4(light,1.);
  }
`;

export function createFinale(scene) {
  const shells = Array.from({length:7}, () => new THREE.Vector3());
  const colors = [0xffcd69,0xff537c,0x58dfff,0xff9850,0x56f6c4,0xf78dff,0x968aff]
    .map(c=>new THREE.Color(c).convertLinearToSRGB());
  const uniforms = {
    viewport:{value:new THREE.Vector2()}, shells:{value:shells}, colors:{value:colors},
    age:{value:0}, pixels:{value:1},
  };
  // 按曳光时延分组，爆炸初期只提交已经有机会亮起的组。
  const sparks = [], lines = [];
  const spacing = .019;
  const tails = Array.from({length:27}, () => []);
  for (let id=0; id<7; id++) {
    sparks.push(0,0,0,id,-1,0);
    const n = id===0 ? 322 : 214;
    for (let i=0; i<n; i++) {
      const seed = Math.random();
      const angle = (i+Math.random()*.74)*2*Math.PI/n;
      // 近芯的密集花瓣、中层火星和外圈远射的长枝，避免所有曳光排成一张网。
      const speed = i%5===0 ? .946+.054*Math.random()
        : i%5===1 ? .43+.39*Math.random() : .08+.29*Math.sqrt(Math.random());
      const dx = Math.cos(angle)*speed, dy = Math.sin(angle)*speed;
      sparks.push(dx,dy,seed,id,0,0);
      for (let j=0;j<tails.length;j++) {
        tails[j].push(dx,dy,seed,id,(j+Math.random())*spacing,Math.random());
      }
      for (let j=0;j<3;j++) {
        lines.push(dx,dy,seed,id,.038*j,0,dx,dy,seed,id,.038*(j+1),0);
      }
    }
  }
  const counts = [sparks.length / 6];
  for (const tail of tails) {
    sparks.push(...tail);
    counts.push(sparks.length / 6);
  }
  const group = new THREE.Group();
  function layer(data, streak) {
    const vertices = new THREE.InterleavedBuffer(new Float32Array(data),6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.InterleavedBufferAttribute(vertices,3,0));
    geo.setAttribute("trail",new THREE.InterleavedBufferAttribute(vertices,3,3));
    const mat = new THREE.ShaderMaterial({
      uniforms, defines:streak ? {STREAK:1} : {}, vertexShader:vertex, fragmentShader:fragment,
      transparent:true, depthWrite:false, depthTest:false, blending:THREE.AdditiveBlending,
    });
    const obj = streak ? new THREE.LineSegments(geo,mat) : new THREE.Points(geo,mat);
    obj.frustumCulled=false;
    group.add(obj);
    return obj;
  }
  const streaks = layer(lines,true);
  const points = layer(sparks,false);
  group.renderOrder = 8;
  scene.add(group);

  return (age, width, height, area) => {
    group.visible = age>=0 && age<2.7;
    if (!group.visible) return false;
    streaks.visible = age < 1.32;
    points.geometry.setDrawRange(0, counts[Math.min(tails.length, Math.ceil(age / spacing))]);
    uniforms.viewport.value.set(width,height);
    // 面板打开时，七个爆心全部留在可见的预览区域。
    const previewHeight = area.height < height*.5 && area.top < 20 ? area.bottom : height;
    layout(shells,area.width,previewHeight);
    uniforms.age.value = age;
    uniforms.pixels.value = Math.min(devicePixelRatio,2)*Math.min(1.4,Math.max(.72,Math.max(width,height)/1440));
    return true;
  };
}
