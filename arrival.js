// 开场只绘制程序化粒子与光迹。完成后从场景移除，日常漫游不再有这部分绘制开销。
import * as THREE from "three";

const path = `
  uniform float age, pixels;
  uniform bool fromGift;
  vec3 orbit(float t, float arm){
    float f=clamp(t/3.52,0.,1.);
    float r=7.5*pow(1.-f,1.12);
    float a=arm*2.094395 + 1.67 - t*(1.27+.33*max(0.,t));
    vec3 p=vec3(1.30*r*cos(a),.85*r*sin(a),.32*r*sin(a*2.));
    return fromGift ? mix(vec3(0.,1.3,0.),p,smoothstep(0.,1.25,t)) : p;
  }
  vec3 shade(float arm){
    return arm<1. ? vec3(1.,.09,.22) : arm<2. ? vec3(1.,.64,.13) : vec3(.6,.82,1.);
  }
`;

const cometVertex=path+`
  varying vec3 rgb;
  varying float strength;
  varying float flare;
  void main(){
    float id=floor(position.x);
    float seed=fract(position.x);
    float arm=mod(id,3.);
    float tail=position.y;
    float noise=position.z;
    vec3 p;
    float size;
    flare=0.;
    if(id<6.){
      // 取星头曾经经过的位置作为尾迹，外层细屑离开主线后继续漂移。
      float delay=tail*(id<3.?1.08:1.37);
      p=orbit(age-delay,arm);
      float width=(id<3.?.054:.32)*(.15+tail);
      p+=vec3(cos(seed*46.),sin(seed*46.),sin(noise*23.))*width*noise;
      rgb=shade(arm);
      size=(1.5+seed*3.1)*(id<3.?1.:.8);
      strength=(1.-tail)*(.36+noise*.53)*(id<3.?1.:.70);
      if(fromGift) strength*=smoothstep(0.,.19,age-delay);
      strength*=1.-smoothstep(3.08,3.73,age);
    }else if(id<9.){
      p=orbit(age,arm);
      size=139.;
      flare=1.;
      rgb=shade(arm);
      strength=1.-smoothstep(3.28,3.62,age);
    }else{
      p=vec3(0.);
      flare=1.;
      rgb=vec3(1.,.72,.35);
      float flash=smoothstep(3.73,3.98,age);
      size=136.+flash*690.;
      strength=smoothstep(3.0,3.45,age)*(1.+flash*1.85)*(1.-smoothstep(4.0,4.39,age));
    }
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    gl_PointSize=size*pixels;
  }
`;
const cometFragment=`
  varying vec3 rgb;
  varying float strength, flare;
  void main(){
    vec2 p=abs(gl_PointCoord-.5)*2.;
    float r=length(p);
    if(r>1.)discard;
    vec3 c=rgb;
    float a=1.-smoothstep(0.,1.,r);
    if(flare>.5){
      float rays=exp(-min(p.x,p.y)*83.)*pow(1.-r,2.);
      a=1.9*exp(-r*24.)+.38*exp(-r*5.)+rays;
      c=mix(c,vec3(1.),exp(-r*12.)+.22);
    }
    gl_FragColor=vec4(c*a*strength,1.);
  }
`;

// 放射线段与星尘共享相同的速度分布。爆发后逐渐缩短轨迹，形成悬浮的尘埃。
const burstVertex=path+`
  attribute float tip;
  varying vec3 vColor;
  void main(){
    float u=position.x, v=position.y, w=position.z;
    float burst=max(0.,age-3.79);
    float run=1.-exp(-3.4*burst);
    float a=u*6.283185;
    float len=pow(v,.64);
    float t=fract(v+age*(.18+.16*w));
    float radius;
    float amount;
    if(age<3.79){
      radius=t*t*18.;
      radius*=1.-(1.-tip)*.063;
      amount=.36*smoothstep(.1,.74,t)*(1.-smoothstep(.85,1.,t))*(1.-smoothstep(2.9,3.68,age));
    }else{
      radius=(.45+len*18.)*run;
      radius*=1.-(1.-tip)*(.32*w+.03)*exp(-burst*4.);
      amount=smoothstep(.0,.085,burst)*(1.-smoothstep(.78,1.65,burst));
    }
    vec3 p=vec3(cos(a)*radius,sin(a)*radius,(w-.5)*radius*.82);
    float glitter=pow(w,7.);
    vColor=mix(vec3(.98,.56,.26),vec3(1.,.96,.94),fract(v*47.));
    vColor*=amount*(.18+.81*glitter)*(.13+.87*tip);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    gl_PointSize=pixels*(1.5+3.1*glitter);
  }
`;

export function createArrival(root,fromGift=false){
  const group=new THREE.Group();
  const uniforms={age:{value:0},pixels:{value:1},fromGift:{value:fromGift}};
  function draw(data, vert, frag, tips=null){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.Float32BufferAttribute(data,3));
    if(tips)geo.setAttribute("tip",new THREE.Float32BufferAttribute(tips,1));
    const material=new THREE.ShaderMaterial({
      uniforms,vertexShader:vert,fragmentShader:frag,
      blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,transparent:true
    });
    const mesh=tips?new THREE.LineSegments(geo,material):new THREE.Points(geo,material);
    mesh.frustumCulled=false;
    mesh.renderOrder=6;
    group.add(mesh);
    return mesh;
  }
  const tails=[];
  for(let i=0;i<14400;i++)
    tails.push(i%6+Math.random()*.999,Math.random(),Math.random());
  for(let j=6;j<=9;j++)tails.push(j,0,0);
  const comets=draw(tails,cometVertex,cometFragment);
  const rays=[], tips=[];
  for(let i=0;i<15700;i++){
    const a=Math.random(),b=Math.random(),c=Math.random();
    rays.push(a,b,c,a,b,c);
    tips.push(0,1);
  }
  const frag="varying vec3 vColor; void main(){ gl_FragColor=vec4(vColor,1.); }";
  const streaks=draw(rays,burstVertex,frag,tips);
  // 当速度降下来，点接替线段，避免零长度线段突然消失。
  const dust=draw(rays,burstVertex.replace("attribute float tip;","const float tip=1.;"),
    "varying vec3 vColor; void main(){ gl_FragColor=vec4(vColor*(1.-smoothstep(.0,.5,length(gl_PointCoord-.5)))*1.18,1.); }");
  root.add(group);
  return (age,pixels)=>{
    if(!group.parent)return;
    if(age>=5.45){
      root.remove(group);
      for(const o of group.children) {o.geometry.dispose();o.material.dispose();}
      group.clear();
      return;
    }
    comets.visible=age<4.4;
    streaks.geometry.setDrawRange(0,age<3.79?2800:tips.length);
    dust.visible=age>=3.79;
    uniforms.age.value=age;
    uniforms.pixels.value=pixels;
  };
}
