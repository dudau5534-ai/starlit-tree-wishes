// ============================================================
// main.js — 3D 场景、交互、相机和照片
// ============================================================
import { createTree, treePoint } from "./festive-tree.js";
import { getConfig, subscribe, previewUrl, photoLimit } from "./config.js";
import { chime } from "./audio.js";
import { createSky, createTheme } from "./sky.js";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { gesture, roaming, photos, bus, nextPhotoId } from "./store.js";

export let scene, camera, renderer, controls;

let booted = false;
let clock;
let treeRoot;
let paintTree, paintSky;
const themeAt = createTheme();
const experience = document.getElementById("experience");
const stage = document.getElementById("tree-space");
const blessing = document.getElementById("blessing");
const countdown = document.getElementById("countdown");
let area, age = 0, arrivalStart = 0, replaying = false;
const slot = new THREE.Vector3(), world = new THREE.Vector3();

function updateGreeting({ text }) {
  const greeting = document.getElementById("greeting");
  const subtitle = document.getElementById("subtitle");
  if (greeting.textContent === text.main && subtitle.textContent === text.sub) return;
  greeting.textContent = text.main;
  subtitle.textContent = text.sub;
  fitGreeting();
}
function fitGreeting() {
  for (const line of blessing.children) {
    const scale = Math.min(1, line.clientWidth / Math.max(1, line.scrollWidth));
    line.style.transform = "scale(" + scale + ")";
  }
}

function replay() {
  if (gesture.wishActive) { bus.emit("ui:toast", {msg:"心愿结束后即可重播"}); return; }
  bus.emit("tree:restart");
  replaying = true;
  skipArrival = false;
  arrivalStart = clock.getElapsedTime() + (getConfig().audio.countdownReplay ? 3 : 0);
  age = -Infinity;
  spreadCur = spinCur = 0;
  scaleCur = fadeCur = 1;
  controls.reset();
}

// 首次成树与手势收束独立计时，树长成后星光、题字和缎带恢复原速。
const gatherRate = 0.6;
const growthDuration = 5.8;
const treeComplete = 6.20;
function arrivalAge(elapsed) {
  const start = 4.70;
  if (elapsed <= start) return elapsed;
  const progress = (elapsed - start) / growthDuration;
  if (progress < 1) return start + (treeComplete - start) * progress;
  return treeComplete + (elapsed - start - growthDuration);
}

function advanceArrival(time) {
  const previous = age;
  if (!replaying && (gesture.handPresent || gesture.wishActive || roaming.spread || roaming.spin)) skipArrival = true;
  age = skipArrival ? Math.max(9, time) : arrivalAge(time - arrivalStart);
  if (previous < 6.48 && age >= 6.48) experience.classList.remove("gift-reveal");
  if (age >= 8.64) replaying = false;
  const digit = age < 0 ? String(Math.ceil(-age)) : "";
  if (countdown.textContent !== digit) countdown.textContent = digit;
  if (skipArrival) return;
  if (previous < 0 && age >= 0) bus.emit("tree:start");
  if (previous < 4 && age >= 4) chime(784);
  if (previous < treeComplete && age >= treeComplete) chime(1318);
}
let skipArrival = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let photoObjects = [];

const _v = new THREE.Vector3();
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rand = (a, b) => a + Math.random() * (b - a);

/* ============================================================
   一、程序化贴图
   ============================================================ */
function radialTexture(inner = "rgba(255,255,255,0.95)", mid = "rgba(180,220,255,0.35)", outer = "rgba(120,180,255,0)") {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(0.3, mid);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 树和照片墙共用 256×320 相框。长边 512 的预览足够覆盖最大显示尺寸。
function frameTexture(img) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 320;
  const ctx = c.getContext("2d",{willReadFrequently:true});
  ctx.scale(.5,.5);
  const g = ctx.createLinearGradient(0, 0, 512, 640);
  g.addColorStop(0, "#f6ead0"); g.addColorStop(0.5, "#d9bd8c"); g.addColorStop(1, "#9a7742");
  ctx.fillStyle = g; roundRect(ctx, 6, 6, 500, 628, 16); ctx.fill();
  ctx.strokeStyle = "rgba(70,44,16,0.5)"; ctx.lineWidth = 3; roundRect(ctx, 14, 14, 484, 612, 12); ctx.stroke();
  ctx.fillStyle = "#0b1610"; roundRect(ctx, 30, 30, 452, 580, 6); ctx.fill();
  ctx.clip();
  drawCover(ctx, img, 30, 30, 452, 580);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 开场星光阶段不解码相框。每帧最多上传一张，删除时丢弃仍在途的结果。
let decoding = false;
async function loadNextFrame() {
  if (decoding) return;
  const o = photoObjects.find(p => !p.tex && !p.failed);
  if (!o) return;
  decoding = true;
  try {
    const url = await previewUrl(o.assetId);
    if (!url || !o.group.parent) return;
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!o.group.parent) return;
    o.tex = frameTexture(img);
    o.plane.material.map = o.tex;
    renderer.initTexture(o.tex);
  } catch {
    o.failed = true;
  } finally {
    decoding = false;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function drawCover(ctx, img, x, y, w, h) {
  const ir = img.width / img.height, br = w / h;
  let sw, sh, sx, sy;
  if (ir > br) { sh = img.height; sw = sh * br; sx = (img.width - sw) / 2; sy = 0; }
  else { sw = img.width; sh = sw / br; sx = 0; sy = (img.height - sh) / 2; }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}
function buildStars() {
  const N = 1600;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const warm = new THREE.Color(0xffd9b8), cool = new THREE.Color(0xbfe0ff), white = new THREE.Color(0xffffff);
  for (let i = 0; i < N; i++) {
    const r = rand(35, 100), th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = Math.sin(ph) * Math.cos(th) * r;
    pos[i * 3 + 1] = Math.cos(ph) * r;
    pos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r;
    // 冷暖色层次：多数冷白，少量暖金与淡蓝
    const roll = Math.random();
    const base = roll < 0.12 ? warm : roll < 0.3 ? cool : white;
    const w = rand(0.35, 1);
    col[i * 3] = base.r * w; col[i * 3 + 1] = base.g * w; col[i * 3 + 2] = base.b * w;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({
    size: 0.62, vertexColors: true, transparent: true, opacity: 0.78,
    sizeAttenuation: true, depthWrite: false, blending: THREE.AdditiveBlending,
    map: radialTexture("rgba(255,255,255,1)", "rgba(255,255,255,0.25)", "rgba(255,255,255,0)"),
  })));
}

/* ============================================================
   四、照片（相框 + 光晕 + 各自出场动效）
   ============================================================ */
const ENTRANCES = [
  (p) => ({ s: 0.25 + 0.75 * smoothstep(0, 1, p) + Math.sin(p * Math.PI) * 0.28, ry: 0, rz: 0, y: 0, o: smoothstep(0, 0.25, p) }),
  (p) => ({ s: smoothstep(0, 1, p), ry: (1 - p) * Math.PI, rz: 0, y: 0, o: smoothstep(0, 0.4, p) }),
  (p) => ({ s: smoothstep(0, 1, p), ry: 0, rz: (1 - p) * Math.PI * 2, y: (1 - p) * 5, o: smoothstep(0, 0.5, p) }),
  (p) => ({ s: 1, ry: p < 0.5 ? (0.5 - p) * Math.PI * 2 : 0, rz: 0, y: 0, o: smoothstep(0, 0.2, p) }),
  (p) => {
    const c = 1.70158, c3 = c + 1;
    const e = 1 + c3 * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
    return { s: clamp(e, 0, 1.45), ry: 0, rz: 0, y: (1 - p) * -2, o: smoothstep(0, 0.3, p) };
  },
  (p) => ({ s: smoothstep(0, 1, p) * (1 + Math.sin(p * Math.PI * 3) * 0.06), ry: 0, rz: (1 - p) * 0.5, y: (1 - p) * -3.5, o: smoothstep(0, 0.45, p) }),
];

// 每张照片保留可独立点击的平面。相同的光晕用一次实例绘制完成。
let halos;
const haloMatrix = new THREE.Matrix4(), haloColor = new THREE.Color();
const haloOffset = new THREE.Matrix4().makeTranslation(0,0,-.05);
function createPhotoObject(rec) {
  if (!halos) {
    const map = radialTexture("rgba(255,240,220,0.9)", "rgba(255,200,150,0.35)", "rgba(255,170,110,0)");
    halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.9, 2.1),
      new THREE.MeshBasicMaterial({map,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true}), photoLimit);
    halos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    halos.frustumCulled = false;
    halos.visible = false;
    halos.renderOrder = 6;
    treeRoot.add(halos);
  }
  const group = new THREE.Group();
  // 缎带与闪光不能覆盖照片内容。
  group.renderOrder = 7;
  group.visible = false;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.82, 1.02),
    new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, forceSinglePass:true, toneMapped: false })
  );
  const rim = new THREE.Mesh(
    new THREE.PlaneGeometry(.86,1.06),
    new THREE.MeshBasicMaterial({color:0xffdf9a, transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true})
  );
  rim.position.z = -.012;
  rim.visible = false;
  group.add(rim, plane);
  treeRoot.add(group);

  // 交错分布，避免同一高度的照片挤在一起。
  const occupied = new Set(photoObjects.map(o => o.index));
  let index = 0;
  while (occupied.has(index)) index++;
  // 保留前十二个挂点，新增六张放在相邻两层之间。
  const layer = index < 12 ? (index*5)%12 : ((index-12)*5)%12+.5;
  const tree = treePoint(.14 + .67*layer/12, index*2.4, .35);
  const obj = {
    id: rec.id, assetId:rec.assetId, index, group, plane, rim, tex:null,
    tx: tree.x, ty: tree.y, tz: tree.z,
    baseRotY: rand(-0.3, 0.3), phase: rand(0, 6.28),
    style: rec.id % ENTRANCES.length,
    enterStart: clock.elapsedTime,
    enterDur: rand(0.85, 1.35),
    highlight: 0, highlightTarget: 0,
  };
  rec._obj = obj;
  photoObjects.push(obj);
  return obj;
}

export function addPhoto(assetId) {
  const rec = { id: nextPhotoId(), assetId };
  photos.push(rec);
  if (booted) createPhotoObject(rec);
  return rec;
}
export function removePhoto(id) {
  const i = photos.findIndex(p => p.id === id);
  if (i >= 0) photos.splice(i, 1);
  const oi = photoObjects.findIndex(o => o.id === id);
  if (oi >= 0) {
    const o = photoObjects[oi];
    treeRoot.remove(o.group);
    o.rim.geometry.dispose(); o.rim.material.dispose();
    o.plane.geometry.dispose(); o.plane.material.dispose();
    o.tex?.dispose();
    photoObjects.splice(oi, 1);
  }
  if (!photoObjects.length && halos) {
    treeRoot.remove(halos);
    halos.material.map.dispose(); halos.material.dispose(); halos.geometry.dispose(); halos.dispose();
    halos = null;
  }
}
export function getScreenPhotos() {
  if (!booted) return [];
  treeRoot.updateMatrixWorld(true);
  const W = window.innerWidth, H = window.innerHeight;
  return photoObjects.map(o => {
    _v.copy(o.group.position); treeRoot.localToWorld(_v);
    const ndc = _v.clone().project(camera);
    return {
      id: o.id,
      x: (ndc.x * 0.5 + 0.5) * W, y: (-ndc.y * 0.5 + 0.5) * H,
      nx: ndc.x * 0.5 + 0.5, ny: -ndc.y * 0.5 + 0.5,
      visible: ndc.z < 1,
    };
  }).filter(p => p.visible);
}
// 仅检测相框平面，透明光晕不应挡住旁边的照片。
const raycaster = new THREE.Raycaster();
export function wallReady() {
  return !replaying && age >= 6.48 && spreadCur > .95;
}
export function photoAt(x, y) {
  if (!photoObjects.length || gesture.wishActive || age < 6) return;
  raycaster.setFromCamera({ x: 2 * x / innerWidth - 1, y: 1 - 2 * y / innerHeight }, camera);
  const [hit] = raycaster.intersectObjects(photoObjects.filter(o => o.group.visible).map(o => o.plane), false);
  if (hit) return photos.find(p => p._obj.plane === hit.object);
}

export function highlightPhoto(id, on) {
  const o = photoObjects.find(x => x.id === id);
  if (o) o.highlightTarget = on ? 1 : 0;
}
export function pulsePhoto(id) {
  const o = photoObjects.find(x => x.id === id);
  if (o) o.highlightTarget = 1;
}

/* ============================================================
   五、主循环
   ============================================================ */
let spreadCur = 0;
let scaleCur = 1;
let spinCur = 0;   // 手掌旋转驱动的角速度
let fadeCur = 1;   // 整体淡出：1=完整显示，≈0=隐去（心愿展示时）

// 开场与漫游共用同一棵树，切换时只移动取景框，保留用户的旋转和缩放。
let introWeight = 1;
let revealStart = null;
export function revealTree() {
  if (introWeight && revealStart === null) revealStart = performance.now();
}

function frameTree() {
  const w = window.innerWidth, h = window.innerHeight;
  const portrait = h >= w;
  area = stage.getBoundingClientRect();
  const fullZoom = Math.min(1.15, area.height / (.746*h), 1.76*area.width / h);
  const coverZoom = portrait ? Math.min(1.70*w/h, .61) : Math.min(1,.86*w/h);
  camera.zoom = lerp(fullZoom, coverZoom, introWeight);
  const x = lerp((area.width/w-1)/2, portrait ? 0 : .215, introWeight);
  const y = lerp(.5-(area.top+area.height*.477)/h, portrait ? .072 : .06, introWeight);
  camera.setViewOffset(w, h, -w * x, h * y, w, h);
}

const wallToLocal = new THREE.Matrix4();
function updatePhotos(time, fade = 1) {
  const count = photoObjects.length;
  if (!count) return;
  if (age >= 4.7) loadNextFrame();
  halos.visible = fade > .001;
  halos.count = 0;
  if (!halos.visible) {
    for (const o of photoObjects) o.group.visible = false;
    return;
  }
  treeRoot.updateWorldMatrix(true,false);
  wallToLocal.copy(treeRoot.matrixWorld).invert().multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
  // 在当前宽高下取可放大相框的列数，同尺寸优先每行排满。
  let cols = 1, best = 0;
  for (let n=1; n<=count; n++) {
    const size=Math.min(area.width*.78/n, area.height*.85*.82/Math.ceil(count/n));
    if (size>best) { best=size; cols=n; }
  }
  const rows = Math.ceil(count/cols);
  const cellW = area.width*.78/cols, cellH = area.height*.85/rows;
  const depth = world.copy(controls.target).project(camera).z;
  const scale = Math.min(cellW,cellH*.82,145) * .82 * 2 * controls.getDistance()
              / (camera.projectionMatrix.elements[5] * innerHeight * scaleCur);
  for (const [i,o] of photoObjects.entries()) {
    if (!o.tex) continue;
    o.group.visible = true;
    let s = 1, ry = 0, rz = 0, oy = 0, opa = 1;
    if (o.enterStart >= 0) {
      const p = clamp((time - o.enterStart) / o.enterDur);
      const st = ENTRANCES[o.style](p);
      s = st.s; ry = st.ry; rz = st.rz; oy = st.y; opa = st.o;
      if (p >= 1) o.enterStart = -1;
    }
    o.highlight += (o.highlightTarget - o.highlight) * 0.12;
    const locked = gesture.photoAiming && wallReady();
    const k = locked ? 1 : clamp(spreadCur, 0, 1);
    const bob = locked ? 0 : Math.sin(time * 0.9 + o.phase) * 0.12;
    const row = Math.floor(i/cols), n = Math.min(cols,count-row*cols);
    const x = area.width*.5 + (i%cols-(n-1)/2)*cellW;
    const y = area.top + area.height*.5 + (row-(rows-1)/2)*cellH + bob*32;
    slot.set(2*x/innerWidth-1, 1-2*y/innerHeight, depth).applyMatrix4(wallToLocal);
    o.group.position.set(o.tx, o.ty+oy+bob, o.tz).lerp(slot,k);
    o.group.scale.setScalar(s * lerp(1,scale,k) * (1 + 0.25 * o.highlight));
    o.group.lookAt(camera.position);
    o.group.rotateY(o.baseRotY + ry);
    o.group.rotateZ(rz);
    o.plane.material.opacity = opa * fade;
    o.rim.visible = o.highlight > .01;
    o.rim.material.opacity = o.highlight * fade;
    o.group.updateMatrix();
    const intensity = ((0.28 + 0.14 * Math.sin(time * 1.8 + o.phase)) * opa + o.highlight * 0.45) * fade;
    halos.setMatrixAt(halos.count, haloMatrix.multiplyMatrices(o.group.matrix, haloOffset));
    halos.setColorAt(halos.count++, haloColor.setScalar(intensity));
  }
  if (halos.count) {
    halos.instanceMatrix.needsUpdate = true;
    halos.instanceColor.needsUpdate = true;
  } else halos.visible = false;
}

let previousFrame = 0;
function animate(stamp = performance.now()) {
  requestAnimationFrame(animate);
  // 大图遮住树时，把绘制时间留给选图和手势识别；移开立即恢复。
  if (experience.matches(".is-live.viewer-open") && stamp - previousFrame < 60) return;
  previousFrame = stamp;
  const dt = Math.min(clock.getDelta(), 0.07);
  renderFrame(dt, clock.elapsedTime);
}

function renderFrame(dt, time) {
  if (revealStart !== null) {
    introWeight = 1 - smoothstep(0, 1050, performance.now() - revealStart);
    frameTree();
    if (introWeight === 0) revealStart = null;
  }

  advanceArrival(time);
  const config = getConfig();
  const theme = themeAt(config, time);
  // 手势 → 形态
  let target = smoothstep(0.16, 0.82, gesture.openness);
  if (!gesture.handPresent) target = roaming.spread ? 1 : 0;
  if (gesture.pinch) target = Math.max(target, 0.9);   // 捏合：保持散开
  if (gesture.photoBrowsing) target = 1;
  if (gesture.wishActive) target = 1;     // 心愿展示时保持散开
  if (replaying) target = 0;
  const rate = target < spreadCur ? gatherRate : 1;
  spreadCur += (target - spreadCur) * (1 - Math.exp(-dt * 4.2 * rate));

  // 整体淡出：心愿展示期间粒子几乎隐去，让文案成为绝对主角
  let fadeTarget = 1;
  if (gesture.wishActive) fadeTarget = 0.06;          // 文案：粒子隐去
  fadeCur += (fadeTarget - fadeCur) * (1 - Math.exp(-dt * (gesture.wishActive ? 4.5 : 3.2)));

  const sTarget = !replaying && gesture.handPresent ? clamp(gesture.scale, 0.55, 1.75) : 1;
  if (!gesture.photoAiming) scaleCur += (sTarget - scaleCur) * (1 - Math.exp(-dt * 4));
  treeRoot.scale.setScalar(scaleCur);

  // 旋转：基础缓慢旋转 + 手掌顺逆时针控制
  const spinTarget = replaying ? 0 : roaming.spin ? 1.1 : gesture.spin;
  spinCur += (spinTarget - spinCur) * (1 - Math.exp(-dt * 6));
  if (gesture.photoAiming) spinCur = 0;
  else treeRoot.rotation.y += dt * ((0.06 + spreadCur * 0.12) * config.setting.rotateSpeed + spinCur);
  treeRoot.position.y = Math.sin(time * 0.7) * 0.1;

  const pixels = renderer.getPixelRatio() * camera.zoom * window.innerHeight / 900;
  controls.update();
  camera.updateMatrixWorld();
  const finaleAge = skipArrival ? -1 : age - treeComplete;
  paintSky(config, theme, time, age, area, finaleAge, experience.classList.contains("is-live"));
  // 三色星爆的余光沿用原来的消散速度，不随枝层的生长时间拉长。
  const elapsed = time - arrivalStart;
  const cometAge = skipArrival ? age : Math.min(elapsed, 4.7 + (elapsed - 4.7) * gatherRate);
  paintTree(camera, time, Math.max(0, age), spreadCur, fadeCur, pixels, theme, Math.max(0, cometAge));
  treeRoot.visible = age >= 0;
  experience.classList.toggle("wall-open", spreadCur > .36 && photoObjects.length > 0);
  updatePhotos(time, fadeCur * smoothstep(5.94,6.48,age));
  blessing.classList.toggle("lit", age >= 6.48 && !gesture.wishActive);
  const tint = "#" + theme.base.getHexString(THREE.LinearSRGBColorSpace);
  if (blessing.style.getPropertyValue("--tint") !== tint) blessing.style.setProperty("--tint", tint);
  renderer.render(scene, camera);
}

/* ============================================================
   六、启动
   ============================================================ */
export function bootScene(fromGift = false) {
  if (booted) return;
  booted = true;
  if (fromGift) {
    introWeight = 0;
    experience.classList.add("gift-reveal");
  }

  const canvas = document.getElementById("scene-canvas");
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030a10);
  scene.fog = new THREE.FogExp2(0x030a10, 0.006);

  camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(0, 1.2, 19);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 8;
  controls.maxDistance = 34;
  controls.maxPolarAngle = Math.PI * 0.88;
  controls.target.set(0, 0.4, 0);

  controls.saveState();
  clock = new THREE.Clock();

  treeRoot = new THREE.Group();
  scene.add(treeRoot);

  paintSky = createSky(scene, renderer);
  buildStars();
  paintTree = createTree(treeRoot, radialTexture, fromGift);
  const skip = () => { skipArrival = true; replaying = false; };
  controls.addEventListener("start", skip);
  bus.on("tree:interact", skip);
  bus.on("tree:replay", replay);
  updateGreeting(getConfig());
  subscribe(updateGreeting);
  new ResizeObserver(() => { frameTree(); fitGreeting(); }).observe(stage);
  frameTree();

  // 照片由 app.js 在启动时从 /api/photos 自动加载，这里不再塞默认示例图。
  // 若调用方已提前 addPhoto（如 localStorage 恢复），则正常创建其 3D 对象。
  photos.forEach(createPhotoObject);

  window.addEventListener("resize", () => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    frameTree();
  });

  // 在开场前用极小的视口预绘一次，提前编译星顶、缎带和两种烟花着色器，
  // 同时上传几何缓冲。正式动画的时钟、倒计时和场景事件不参与预绘。
  const config = getConfig(), theme = themeAt(config, 0);
  paintTree(camera, 0, 9, 0, 1, 1, theme, 9);
  paintSky(config, theme, 0, treeComplete, area, .01);
  renderer.setViewport(0, 0, 1, 1);
  renderer.setScissor(0, 0, 1, 1);
  renderer.setScissorTest(true);
  renderer.render(scene, camera);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, innerWidth, innerHeight);
  // 礼盒打开后才启动时钟和逐帧渲染。
  if (fromGift) renderFrame(0, 0);
  return () => {
    clock.start();
    animate();
    bus.emit("scene:ready");
    console.log("✅ 定制粒子圣诞树已就绪");
  };
}
