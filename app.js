// ============================================================
// app.js — MediaPipe 手势识别 + 全部 UI 交互
// ============================================================
import { createPhotoPicker } from "./photo-picker.mjs";
import { wallReady, bootScene, revealTree, addPhoto, removePhoto, photoAt, highlightPhoto } from "./main.js";
import { initCustomizer, setCustomizer } from "./customizer.js";
import { initAudio, chime } from "./audio.js";
import { deliverGift } from "./gift.js";
import { initSharing, initWall, readSharedCard } from "./tree-cloud.js";
import { getConfig, subscribe, openSnapshot, loadDraft, addFiles, photoLimit, photoUrl, previewUrl, thumbnail, updateConfig } from "./config.js";
import { createTracker } from "./hand-tracker.mjs";
import { gesture, roaming, photos, bus } from "./store.js";
import { recognize, applyTakeover, updateTrainer, initTrainer, showTrainer, resetRecognition, setPreviewMode, togglePreviewMode, config as learnConfig } from "./gesture-learn.js";

console.log("✅ app.js loaded");

/* --------------------- DOM --------------------- */
const $ = (id) => document.getElementById(id);
const root = $("experience");
const els = {
  intro: $("intro"),
  startCamera: $("start-camera"),
  startLabel: $("start-camera-label"),
  startDemo: $("start-demo"),
  loadStatus: $("load-status"),
  loadStatusText: $("load-status-text"),
  cameraPanel: $("camera-panel"),
  cameraClose: $("camera-close"),
  cameraToggle: $("camera-toggle"),
  webcam: $("webcam"),
  overlay: $("hand-overlay"),
  handCount: $("hand-count"),
  tracking: $("camera-tracking"),
  videoPlaceholder: $("video-placeholder"),
  gesturePill: $("gesture-pill"),
  gestureTitle: $("gesture-title"),
  gestureSub: $("gesture-sub"),
  gestureMeter: $("gesture-meter"),
  gestureDock: $("gesture-dock"),
  photoCursor: $("photo-cursor"),
  fullscreen: $("fullscreen-btn"),
  memoryBtn: $("memory-btn"),
  memoryPanel: $("memory-panel"),
  memoryScrim: $("panel-scrim"),
  memoryClose: $("memory-close"),
  memoryList: $("memory-list"),
  memoryCount: $("memory-count"),
  dropzone: $("dropzone"),
  fileInput: $("memory-file"),
  textInput: $("memory-text"),
  textAdd: $("memory-add-text"),
  viewer: $("photo-viewer"),
  viewerCard: $("viewer-card"),
  viewerImage: $("focus-image"),
  viewerDesc: $("viewer-desc"),
  viewerClose: $("viewer-close"),
  toast: $("toast"),
  toastText: $("toast-text"),
  toastStar: $("toast-star"),
  dedicationName: $("dedication-name"),
  dedicationFoot: $("dedication-foot"),
  dedicationEdit: $("dedication-edit"),
  dedicationEditor: $("dedication-editor"),
  dedicationEditorScrim: $("dedication-editor-scrim"),
  dedicationEditorClose: $("dedication-editor-close"),
  dedicationEditorSave: $("dedication-editor-save"),
  dedicationInput: $("dedication-input"),
  dedicationCount: $("dedication-count"),
  dedicationPreviewName: $("dedication-preview-name"),
  wishQuote: $("wish-quote"),
  wishQuoteText: $("wish-quote-text"),
  wishQuoteEn: $("wish-quote-en"),
  cinemaBtn: $("cinema-btn"),
  cinemaExit: $("cinema-exit"),
  welcomeCard: $("welcome-card"),
  welcomeClose: $("welcome-close"),
};

const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement;
async function toggleFullscreen(automatic = false) {
  const page = document.documentElement;
  try {
    if (fullscreenElement()) {
      if (!automatic) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
      await (page.requestFullscreen || page.webkitRequestFullscreen).call(page);
    }
  } catch {
    // 嵌入式浏览器可能禁用全屏，保留原来的点击动作和手动入口。
    if (!automatic) showToast("浏览器未允许全屏，可使用浏览器的全屏功能");
  }
}
function syncFullscreen() {
  const active = !!fullscreenElement();
  root.classList.toggle("is-fullscreen", active);
  els.fullscreen.title = active ? "退出全屏" : "全屏";
  els.fullscreen.setAttribute("aria-label", els.fullscreen.title);
}
document.addEventListener("fullscreenchange", syncFullscreen);
document.addEventListener("webkitfullscreenchange", syncFullscreen);
els.fullscreen.addEventListener("click", () => toggleFullscreen());

// 顶部边缘负责唤出，经过工具栏时取消收起计时。触屏设备保留常驻按钮。
const hoverTools = matchMedia("(hover:hover) and (pointer:fine)");
const actions = root.querySelector(".top-actions");
let hideToolsTimer;
function scheduleHideTools() {
  if (hideToolsTimer || !root.classList.contains("tools-open")) return;
  hideToolsTimer = setTimeout(() => {
    root.classList.remove("tools-open");
    hideToolsTimer = null;
  }, 1000);
}
window.addEventListener("pointermove", event => {
  if (!hoverTools.matches || event.pointerType === "touch") return;
  if (event.clientY <= 50 || actions.contains(event.target)) {
    clearTimeout(hideToolsTimer);
    hideToolsTimer = null;
    root.classList.add("tools-open");
  } else scheduleHideTools();
}, { passive:true });
document.documentElement.addEventListener("pointerleave", scheduleHideTools);
window.addEventListener("blur", scheduleHideTools);

// 每次打开页面只响应第一次真实点击。用户主动退出后不再自动进入。
window.addEventListener("click", function firstClick(event) {
  if (!event.isTrusted) return;
  window.removeEventListener("click", firstClick, true);
  if (els.fullscreen.contains(event.target) || fullscreenElement()) return;
  // 打开文件选择器也需要用户激活，先让上传按钮处理本次点击。
  if (event.target.closest("#music-import, #wall-add, #dropzone, #trainer-import")) {
    setTimeout(() => toggleFullscreen(true), 0);
  } else {
    toggleFullscreen(true);
  }
}, true);

/* --------------------- 状态 --------------------- */
let handLandmarker = null;
let modelReady;
let stream = null;
let gestureFrame = 0;
let lastVideoTime = -1;
const overlayCtx = els.overlay.getContext("2d",{willReadFrequently:true});
const pinchStates = [false, false];
const pointStates = [false, false];   // 指向迟滞状态，防止边界抖动
// 迟滞「宽松保持」的最长时长：超过就强制过期清零。
// 根因：宽松保持条件让旧手势赖着不走，以前只有「手移出画面」的无手分支才清零，
// 所以切换手势必须把手移出去。现在超时自动过期，切换无需再移手。
const HYST_HOLD_MS = 140;
const pinchSince = [0, 0];
const pointSince = [0, 0];
let viewerState = { open: false, id: null, anim: null, capAnim: null, closeAnim: null };
let viewerAutoCloseTimer = null;

// 心愿墙展示状态
let lastWishIndex = -1;

// 手势平滑 / 手掌旋转追踪
let smoothOpenness = 0;
let smoothScale = 1;
let lastPalmAngle = null;
let lastPalmAngleTime = 0;
let smoothSpin = 0;
let leadHandIdx = 0;        // 主导手索引，供训练师和指尖准星共用
let trackingVisible = true; // 小窗骨架开关（V 键切换）

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const now = () => performance.now();

/**
 * 一键重置所有手势识别状态。
 * 快速切换手势时，迟滞状态 / 冷却 / 边沿检测可能卡在旧手势上，
 * 以前只能把手移出摄像头框再放进来触发「无手分支」来清零。
 * 现在按 R 直接瞬时清干净，下一帧立刻按新手势重新判定。
 */
function resetGestureState(silent = false) {
  cancelPhotoBrowse();
  smoothScale = 1;
  pinchStates[0] = pinchStates[1] = false;
  pointStates[0] = pointStates[1] = false;
  pinchSince[0] = pinchSince[1] = 0;
  pointSince[0] = pointSince[1] = 0;
  lastPalmAngle = null;
  lastPalmAngleTime = 0;
  smoothSpin = 0;
  smoothOpenness = 0;
  resetRecognition();           // 清 ML 侧预测/保持/边沿
  if (!silent) showToast("识别状态已重置 · 请重新摆手势", 1500);
}

/* --------------------- 手势调试面板（按 D 键显示/隐藏） --------------------- */
let debugOn = false;
let debugPanel = null;
function ensureDebugPanel() {
  if (debugPanel) return debugPanel;
  debugPanel = document.createElement("div");
  Object.assign(debugPanel.style, {
    position: "fixed", right: "14px", bottom: "14px", zIndex: "99999",
    background: "rgba(8,14,26,.9)", color: "#dfe9ff", padding: "11px 13px",
    borderRadius: "12px", font: "11.5px/1.65 ui-monospace, Menlo, Consolas, monospace",
    border: "1px solid rgba(160,200,255,.28)", backdropFilter: "blur(10px)",
    pointerEvents: "none", minWidth: "250px", whiteSpace: "pre-wrap",
    boxShadow: "0 10px 40px rgba(0,0,0,.45)",
  });
  document.body.appendChild(debugPanel);
  return debugPanel;
}
window.addEventListener("keydown", (e) => {
  if (root.inert) return;
  if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.key === "d" || e.key === "D") {
    debugOn = !debugOn;
    const p = ensureDebugPanel();
    p.style.display = debugOn ? "block" : "none";
    if (debugOn) showToast("手势调试面板已开启（再按 D 关闭）", 2200);
  }
  if (e.key === "v" || e.key === "V") {
    trackingVisible = !trackingVisible;
    els.overlay.hidden = !trackingVisible;
    showToast(trackingVisible ? "小窗骨架已开启" : "小窗骨架已关闭", 1800);
  }
  if (e.key === "r" || e.key === "R") {
    resetGestureState();
  }
  if (e.key === "p" || e.key === "P") {
    setCustomizer(false);
    const on = togglePreviewMode();
    showToast(on ? "净屏观赏 · 树仍随手而动（点右上「退出观赏」或按 P 返回）" : "已退出净屏观赏", 2000);
  }
});

// 训练面板的「重置识别」按钮 → 清规则层迟滞状态（ML 侧已由面板清）
bus.on("ui:reset-gesture", () => resetGestureState(true));
function renderDebug(text) {
  if (!debugOn) return;
  ensureDebugPanel().textContent = text;
}

/* ============================================================
   一、Toast
   ============================================================ */
let toastTimer = null;
function showToast(msg, dur = 2600) {
  els.toastText.textContent = msg;
  els.toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("is-visible"), dur);
}
bus.on("ui:toast", ({ msg, dur }) => showToast(msg, dur));

/* ============================================================
   一·五、题字（To: xxx）—— 编辑 / 自适应字号 / 本地保存
   ============================================================ */
const DEDICATION_KEY = "xmas-dedication-v1";
let dedicationText = "亲爱的";

// 依据字数与中文占比计算合适的字号，保证长文本不会撑破容器或遮挡圣诞树
function fitName(el, text) {
  const chars = [...(text || "")];
  const n = chars.length;
  // 中文/全角按 1 个宽字符计，英文数字按 0.58 计，得到「视觉宽度」
  const width = chars.reduce((s, c) => s + (/[\u2E80-\u9FFF\uFF00-\uFFEF]/.test(c) ? 1 : 0.58), 0) || 1;
  const isNarrow = window.innerWidth <= 720;
  const maxFont = isNarrow ? 28 : 44;
  const minFont = isNarrow ? 15 : 16;
  // 单行能容纳的视觉字符数（随屏宽变化）；超出后按行数与宽度综合缩小
  const maxLineWidth = isNarrow ? 7 : 9;
  let size = maxFont;
  if (width > maxLineWidth) {
    // 目标：控制在约 3 行内，同时字号不低于 minFont
    size = (maxFont * maxLineWidth * 3) / (width * 2.0);
  }
  size = Math.max(minFont, Math.min(maxFont, Math.round(size)));
  el.style.setProperty("--name-size", size + "px");
  // 长文本改为左对齐更整齐，短文本保持自然
  el.style.letterSpacing = n > 24 ? "0.01em" : "0.03em";
}

function applyDedication(text) {
  dedicationText = (text ?? "").trim();
  els.dedicationName.textContent = dedicationText;
  els.dedicationPreviewName.textContent = dedicationText;
  fitName(els.dedicationName, dedicationText);
  fitName(els.dedicationPreviewName, dedicationText);
}

function saveDedication() {
  const value = els.dedicationInput.value.trim();
  applyDedication(value);
  try { if (!shared) localStorage.setItem(DEDICATION_KEY, dedicationText); } catch (e) { /* 隐私模式下忽略 */ }
  closeDedicationEditor();
  showToast(value ? "这份心意，已刻上这棵树 ✦" : "已清空题字", 2600);
}

function openDedicationEditor() {
  els.dedicationInput.value = dedicationText;
  updateDedicationCount();
  fitName(els.dedicationPreviewName, dedicationText);
  els.dedicationEditor.classList.add("is-open");
  root.classList.add("panel-open");
  setTimeout(() => { els.dedicationInput.focus(); els.dedicationInput.setSelectionRange(999, 999); }, 260);
}
function closeDedicationEditor() {
  els.dedicationEditor.classList.remove("is-open");
  root.classList.remove("panel-open");
}
function updateDedicationCount() {
  const n = els.dedicationInput.value.length;
  els.dedicationCount.textContent = n + " 字";
}

els.dedicationEdit.addEventListener("click", (e) => { e.stopPropagation(); openDedicationEditor(); });
els.dedicationEditorClose.addEventListener("click", closeDedicationEditor);
els.dedicationEditorScrim.addEventListener("click", closeDedicationEditor);
els.dedicationEditorSave.addEventListener("click", saveDedication);
els.dedicationInput.addEventListener("input", () => {
  updateDedicationCount();
  fitName(els.dedicationPreviewName, els.dedicationInput.value);
  els.dedicationPreviewName.textContent = els.dedicationInput.value;
});
els.dedicationInput.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); saveDedication(); }
});
window.addEventListener("resize", () => {
  fitName(els.dedicationName, dedicationText);
  if (els.dedicationEditor.classList.contains("is-open")) fitName(els.dedicationPreviewName, els.dedicationInput.value);
});

// 初始化：读取本地保存的题字
(() => {
  let saved = "亲爱的";
  try { saved = localStorage.getItem(DEDICATION_KEY) ?? "亲爱的"; } catch (e) { /* 忽略 */ }
  applyDedication(saved);
})();

/* ============================================================
   二、加载手部模型
   ============================================================ */
function setStatus(text, kind = "") {
  els.loadStatusText.textContent = text;
  els.loadStatus.classList.toggle("is-ready", kind === "ready");
  els.loadStatus.classList.toggle("is-error", kind === "error");
}

async function loadHandModel() {
  setStatus("正在准备手势识别…");
  try {
    handLandmarker = await createTracker();
    setStatus("手势识别已就绪 · 点击开启摄像头", "ready");
    return true;
  } catch (err) {
    console.error("手势模型加载失败", err);
    setStatus("手势模型加载失败 · 请刷新重试或使用漫游模式", "error");
    showToast("手势模型加载失败，请刷新页面重试", 4500);
    return false;
  }
}
initCustomizer();
let shared;
if (location.hash.includes("card=") || document.querySelector('meta[name="packed-card"]')) {
  giftStageMessage("正在打开你的圣诞贺卡…");
  try {
    shared = await readSharedCard();
    if (!shared) throw Error();
    openSnapshot(shared);
    applyDedication(shared.dedication);
    root.classList.add("is-shared");
    $("draft-status").textContent = "仅本次预览";
    $("gift-stage").replaceChildren();
  } catch {
    giftStageMessage("贺卡暂时无法打开，请检查网络和完整链接后刷新。");
    throw Error("无法载入贺卡");
  }
}
function giftStageMessage(msg) {
  const stage=$("gift-stage");
  stage.textContent=msg;
  stage.style.color="#ffe7b0";
}
const hasDraft = !!shared || await loadDraft();
initSharing();
initAudio();
const params = new URLSearchParams(location.search);
const giftStage = $("gift-stage");
const fromGift = params.get("customize") !== "1" && params.get("home") !== "1";
let startScene;
try {
  startScene = bootScene(fromGift);
  if (!fromGift) {
    startScene();
    modelReady = loadHandModel();
  }
} catch (error) {
  console.error(error);
  setStatus("无法启动 3D 画面，请在浏览器中开启硬件加速后刷新。", "error");
  els.startCamera.disabled = els.startDemo.disabled = $("start-custom").disabled = true;
}
if (!fromGift || !startScene) {
  giftStage.remove();
  root.inert = false;
}

/* ============================================================
   三、手势分类
   ============================================================ */
const CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4],
  [0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],
  [13,17],[17,18],[18,19],[19,20],[0,17],
];

function angleAt(a, b, c) {
  const v1x = a.x - b.x, v1y = a.y - b.y;
  const v2x = c.x - b.x, v2y = c.y - b.y;
  const m = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1e-6;
  return Math.acos(clamp((v1x * v2x + v1y * v2y) / m, -1, 1)) * 180 / Math.PI;
}

function classifyHand(lm, handIdx) {
  const wrist = lm[0];
  const scale = Math.max(dist2(wrist, lm[9]), 0.02);
  const fingers = [[5,6,8], [9,10,12], [13,14,16], [17,18,20]];
  let total = 0;
  const exts = [];
  for (const [mcp, pip, tip] of fingers) {
    // ① 角度法：mcp-pip-tip 夹角，越接近 180° 越直
    const deg = angleAt(lm[mcp], lm[pip], lm[tip]);
    const angleExt = clamp((deg - 60) / 82);            // 60°→0, 142°→1
    // ② 距离法：指尖到手腕 / 指根到手腕。伸直时比值明显 >1，弯曲时接近 1
    const mcpD = dist2(lm[mcp], wrist);
    const tipD = dist2(lm[tip], wrist);
    const distExt = clamp((tipD / (mcpD + 1e-6) - 1.08) / 0.55); // 1.08→0, 1.63→1
    // 融合：角度为主、距离为辅，互补两种失效姿态（侧对镜头 / 指向镜头）
    const e = clamp(angleExt * 0.7 + distExt * 0.3);
    exts.push(e);
    total += e;
  }
  const openness = total / 4;

  const idx = exts[0];
  const othersMax = Math.max(exts[1], exts[2], exts[3]);
  const othersAvg = (exts[1] + exts[2] + exts[3]) / 3;

  // 食指在 PIP 关节处的弯曲角：伸直约 165°
  const indexBend = angleAt(lm[5], lm[6], lm[8]);
  // 食指指尖相对其余三指尖的「伸出距离」——比 2D 角度更抗手掌侧转
  const tipD = [8, 12, 16, 20].map((i) => dist2(lm[i], wrist));
  const indexReach = tipD[0] / ((tipD[1] + tipD[2] + tipD[3]) / 3 + 1e-6);

  // 握拳时拇指也可能贴住食指。用其余三指的弯曲程度区分握拳和捏合。
  const pinchRatio = dist2(lm[4], lm[8]) / scale;
  const fingersCurled = othersAvg < 0.34;   // 其余三指基本都弯着 → 视为握拳倾向
  const tHand = performance.now();
  const wasPinch = pinchStates[handIdx];
  // 严格进入 / 宽松保持；宽松保持超过 HYST_HOLD_MS 未再满足严格条件 → 强制过期
  const pinchStrict = pinchRatio < 0.38;
  let pinch = wasPinch ? pinchRatio < 0.55 : pinchStrict;
  if (pinchStrict) pinchSince[handIdx] = tHand;
  else if (wasPinch && tHand - pinchSince[handIdx] > HYST_HOLD_MS) pinch = false;
  if (fingersCurled) pinch = false;          // 握拳优先，绝不判为捏合
  pinchStates[handIdx] = pinch;

  // 指向（伸食指）：食指指尖明显比其余三指伸得更远，且食指关节够直。
  //   这样即使手掌侧转/其余三指自然半弯，也能稳定识别，不再被误判为「旋掌」。
  //   带迟滞防抖：进入严格、保持宽松。
  const wasPoint = pointStates[handIdx];
  const pointOk = indexBend > 145 && indexReach > 1.22 && idx > othersMax + 0.06;
  const pointKeep = indexBend > 132 && indexReach > 1.14 && idx > othersMax + 0.02;
  let point = wasPoint ? pointKeep : pointOk;
  if (pointOk) pointSince[handIdx] = tHand;
  else if (wasPoint && tHand - pointSince[handIdx] > HYST_HOLD_MS) point = false;
  pointStates[handIdx] = point;

  const cx = (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5;
  const cy = (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5;

  // 手掌朝向角：融合「掌宽横轴(5→17)」与「掌长主轴(0→9)」，
  // 单用横轴在手腕翻转时角度变化不连续，融合后两个方向都稳定对称。
  const ax = lm[17].x - lm[5].x, ay = lm[17].y - lm[5].y;      // 横轴
  const bx = lm[9].x - lm[0].x, by = lm[9].y - lm[0].y;        // 主轴
  // 主轴绕横轴的关系：取主轴相对横轴旋转 90° 的朝向，取二者均值
  const angleH = Math.atan2(ay, ax);
  const angleL = Math.atan2(by, bx) - Math.PI / 2;
  // 处理角度环绕后求均值
  let diff = angleL - angleH;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const palmAngle = angleH + diff * 0.5;

  return {
    openness, pinch, point, indexBend, indexReach, palmAngle, exts, pinchRatio,
    palm: { x: cx, y: cy },
    pinchPoint: { x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 },
    index: { x: lm[8].x, y: lm[8].y },
  };
}

function updateGesture(results) {
  const list = results.landmarks || [];
  gesture.handCount = list.length;
  gesture.handPresent = list.length > 0;

  if (list.length === 0) {
    smoothOpenness += (0 - smoothOpenness) * 0.2;
    smoothScale += (1 - smoothScale) * 0.15;
    smoothSpin += (0 - smoothSpin) * 0.2;
    gesture.openness = smoothOpenness;
    gesture.pinch = false;
    gesture.point = false;
    gesture.scale = smoothScale;
    gesture.spin = smoothSpin;
    gesture.spinActive = false;
    lastPalmAngle = null;
    pointStates[0] = pointStates[1] = false;
    pinchStates[0] = pinchStates[1] = false;
    pointSince[0] = pointSince[1] = 0;
    pinchSince[0] = pinchSince[1] = 0;
    gesture.mode = "idle";
    renderDebug("未检测到手\n把手伸到摄像头前试试");
    return list;
  }

  const hs = list.map((lm, i) => classifyHand(lm, i));
  for (let i = hs.length; i < 2; i++) { pinchStates[i] = false; pointStates[i] = false; }

  // 平滑张合度与缩放，消除识别抖动
  const rawOpenness = hs.reduce((s, h) => s + h.openness, 0) / hs.length;
  smoothOpenness += (rawOpenness - smoothOpenness) * 0.32;
  gesture.openness = smoothOpenness;
  gesture.pinch = hs.some(h => h.pinch);
  gesture.point = hs.some(h => h.point);

  // 主导手：优先正在指向的，其次捏合的
  let pointerIdx = hs.findIndex(h => h.point);
  if (pointerIdx < 0) pointerIdx = hs.findIndex(h => h.pinch);
  if (pointerIdx < 0) pointerIdx = 0;
  leadHandIdx = pointerIdx;
  const pointer = hs[pointerIdx] || hs[0];
  const pincer = hs.find(h => h.pinch) || pointer;

  // —— 手掌顺/逆时针旋转 → 角速度 ——
  // 用「手腕(0)→中指根(9)」主轴与「食指根(5)→小指根(17)」横轴的组合角，
  // 比单用横轴更稳定；逐帧差分（处理 ±π 跨界）后做对称增益与快速平滑。
  // 使用采集时刻计算旋掌速度，避免后台推理耗时波动时忽快忽慢。
  const tNow = results.time ?? now();
  const pa = pointer.palmAngle;
  let spinActive = false;
  if (lastPalmAngle !== null && tNow - lastPalmAngleTime < 220) {
    let d = pa - lastPalmAngle;
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    // 角度死区：滤掉手掌静止时的微小抖动（原来 0.005 太小，静止也会让树缓慢自转）
    if (Math.abs(d) > 0.014) {
      const dtSec = Math.max((tNow - lastPalmAngleTime) / 1000, 0.016);
      // 对称增益：两个方向用同样的放大系数，避免左小右大
      const SPIN_GAIN = 1.7;
      let rawSpin = clamp((d / dtSec) * SPIN_GAIN, -3.2, 3.2);
      // 速度级死区：极慢的角度漂移也不算"在转"，进一步稳住静止画面
      if (Math.abs(rawSpin) < 0.28) rawSpin = 0;
      // 镜像：屏幕左右翻转，旋转方向反向符合直觉
      smoothSpin += (-rawSpin - smoothSpin) * 0.5;
      spinActive = Math.abs(rawSpin) > 0;
    } else {
      smoothSpin *= 0.82; // 停转时更快衰减到静止
    }
  }
  // 旋转与「食指主导」手势互斥：
  //   伸食指 / 捏合 时，掌心角度的变化不该被当成「旋掌」，
  //   避免「明明是伸食指却被识别成向右旋转」。
  const indexLeading = gesture.point || gesture.pinch;
  if (indexLeading) { smoothSpin = 0; spinActive = false; }
  if (!spinActive) smoothSpin *= 0.94;
  lastPalmAngle = pa;
  lastPalmAngleTime = tNow;
  gesture.spin = smoothSpin;
  gesture.spinActive = Math.abs(smoothSpin) > 0.1 && !indexLeading;
  if (!gesture.spinActive) gesture.spin = 0;

  // 镜像到用户看到的画面
  const mx = (p) => 1 - p.x;
  gesture.indexX = mx(pointer.index);
  gesture.indexY = pointer.index.y;
  gesture.pointX = mx(pointer.index);
  gesture.pointY = pointer.index.y;
  gesture.pinchX = mx(pincer.pinchPoint);
  gesture.pinchY = pincer.pinchPoint.y;
  gesture.palmX = mx(pointer.palm);
  gesture.palmY = pointer.palm.y;

  // 双手：手掌间距 → 整体缩放；单手：张合度 → 轻微缩放（均平滑）
  let rawScale;
  if (hs.length >= 2) {
    const span = dist2(hs[0].palm, hs[1].palm);
    rawScale = lerp(0.72, 1.62, smoothstep(0.12, 0.68, span));
  } else {
    rawScale = 0.82 + 0.36 * gesture.openness;
  }
  smoothScale += (rawScale - smoothScale) * 0.18;
  gesture.scale = smoothScale;

  // 模式优先级：指向 > 捏合 > 旋转 > 握拳/张开
  gesture.mode = gesture.point ? "point"
    : gesture.pinch ? "pinch"
    : gesture.spinActive ? "spin"
    : gesture.openness < 0.32 ? "fist"
    : "open";

  if (debugOn) {
    const fmt = (h, i) => `手${i} 指[${h.exts.map(e => e.toFixed(2)).join(" ")}] ` +
      `弯${h.indexBend.toFixed(0)}° 伸距${(h.indexReach || 0).toFixed(2)} ` +
      `捏距${h.pinchRatio.toFixed(2)} ` +
      `${h.point ? "●指" : "○"}${h.pinch ? "捏" : ""} 张${h.openness.toFixed(2)}`;
    const lines = hs.map(fmt);
    lines.push(`→ 模式 ${gesture.mode}  指${gesture.point ? "✓" : "✗"} 旋${gesture.spin.toFixed(2)}`);
    lines.push(`指: 弯>145° 伸距>1.22`);
    renderDebug(lines.join("\n"));
  }

  return list;
}

// 规则与训练师都已写完本帧的结果，再统一决定本帧允许执行的动作。
const picker = createPhotoPicker({
  hitTest: photoAt,
  highlight: highlightPhoto,
  open: rec => openViewer(rec, true),
  close: () => { if (viewerState.byGesture) closeViewer(); },
});
let fistSince = null, lostSince = null;

function cancelPhotoBrowse() {
  els.photoCursor.hidden = true;
  picker.reset();
  gesture.photoBrowsing = gesture.photoAiming = false;
  fistSince = lostSince = null;
}

function resolveGesture() {
  const t = now();
  if (gesture.handCount > 1) {
    gesture.mode = "zoom";
    gesture.point = gesture.pinch = false;
  }
  if (gesture.point) gesture.pinch = false;
  if (gesture.point || gesture.pinch || gesture.handCount > 1) {
    smoothSpin = gesture.spin = 0;
    gesture.spinActive = false;
  }
  if (gesture.wishActive || $("wish-wall").open || !photos.length) {
    if (gesture.photoBrowsing) cancelPhotoBrowse();
    return;
  }

  // 只有单手充分张开才进入浏览。过渡帧的半握拳、捏合和旋掌不收墙。
  if (gesture.handCount === 1 && gesture.mode === "open" && gesture.openness > .7) {
    if (welcomeTimer) dismissWelcome();
    gesture.photoBrowsing = true;
  }
  if (!gesture.photoBrowsing) return;
  if (gesture.mode === "fist") {
    fistSince ??= t;
    if (t-fistSince >= 120) return cancelPhotoBrowse();
  } else fistSince = null;
  if (!gesture.handPresent) {
    lostSince ??= t;
    if (t-lostSince > 900) return cancelPhotoBrowse();
  } else lostSince = null;

  if (gesture.handCount > 1 || root.matches(".panel-open, .is-customizing") ||
      els.dedicationEditor.classList.contains("is-open") || (viewerState.open && !viewerState.byGesture)) {
    gesture.photoAiming = false;
    picker.reset();
    return;
  }
  const pointing = gesture.handCount === 1 && gesture.point;
  gesture.photoAiming = pointing || picker.showing || (!gesture.handPresent && t-lostSince <= 150 && gesture.photoAiming);
  picker.update(t, pointing && wallReady() ? {
    x: gesture.pointX * innerWidth, y: gesture.pointY * innerHeight
  } : null);
}

/* ============================================================
   四、摄像头小窗骨架和照片准星
   ============================================================ */
function drawOverlay(landmarksList) {
  const w = els.overlay.width, h = els.overlay.height;
  overlayCtx.clearRect(0, 0, w, h);
  const accent = gesture.pinch ? "#ffe6a8" : gesture.point ? "#bfe9d3" : "#f0d9a6";

  landmarksList.forEach((lm, hi) => {
    overlayCtx.strokeStyle = accent;
    overlayCtx.globalAlpha = 0.85;
    overlayCtx.lineWidth = Math.max(2, w / 420);
    overlayCtx.lineCap = "round";
    overlayCtx.beginPath();
    for (const [a, b] of CONNECTIONS) {
      overlayCtx.moveTo(lm[a].x * w, lm[a].y * h);
      overlayCtx.lineTo(lm[b].x * w, lm[b].y * h);
    }
    overlayCtx.stroke();
    const radius = Math.max(2.4, w / 340);
    overlayCtx.beginPath();
    for (const p of lm) {
      overlayCtx.moveTo(p.x * w + radius,p.y * h);
      overlayCtx.arc(p.x * w, p.y * h, radius, 0, Math.PI * 2);
    }
    overlayCtx.fillStyle = "rgba(255,232,184,0.9)";
    overlayCtx.fill();
    // 捏合高亮圈
    if (pinchStates[hi]) {
      const x = (lm[4].x + lm[8].x) / 2 * w;
      const y = (lm[4].y + lm[8].y) / 2 * h;
      overlayCtx.beginPath();
      overlayCtx.arc(x, y, 18, 0, Math.PI * 2);
      overlayCtx.strokeStyle = "rgba(255,226,160,0.9)";
      overlayCtx.lineWidth = 2;
      overlayCtx.stroke();
    }
    overlayCtx.globalAlpha = 1;
  });
}

// 仅在照片墙选图时显示指尖位置，不再在主画面绘制骨架、射线和拖尾。
function updatePhotoCursor() {
  const cursor = els.photoCursor;
  cursor.hidden = !gesture.photoAiming || !gesture.point || picker.showing || !wallReady();
  if (cursor.hidden) return;
  const x = gesture.pointX * innerWidth, y = gesture.pointY * innerHeight;
  cursor.style.transform = "translate3d(" + x + "px," + y + "px,0)";
  cursor.style.setProperty("--progress", picker.progress + "turn");
}

/* ============================================================
   五、UI 状态更新
   ============================================================ */
function updateHUD() {
  const label = {
    idle: ["等待手势", "张开手掌，让树在光里舒展", 0.15],
    fist: ["握拳 · 聚合", "星光收拢，化作一棵圣诞树", 1 - gesture.openness],
    open: gesture.photoBrowsing ? ["张掌 · 照片墙", "伸出食指选照片，握拳收起", 1] : ["张开 · 绽放", "双手开合，缩放并扩散这棵树", gesture.openness],
    pinch: ["捏合 · 悬浮", "星光悬停散开，看着这棵树", 0.9],
    spin: ["旋掌 · 转动", "顺 / 逆时针转动手掌，让树旋转", 0.7],
    zoom: ["双手 · 缩放", "拉开或靠近双手，调整大小", gesture.scale/1.62],
    point: gesture.photoAiming ? ["食指 · 选图", "指向照片，停留 0.8 秒放大", picker.progress]
      : ["食指 · 追踪", "先张开手掌，再伸出食指选照片", 1],
  }[gesture.mode] || ["等待手势", "", 0.2];

  if (els.gestureTitle.textContent !== label[0]) els.gestureTitle.textContent = label[0];
  if (els.gestureSub.textContent !== label[1]) els.gestureSub.textContent = label[1];
  els.gestureMeter.style.transform = `scaleX(${clamp(label[2], 0.08, 1)})`;

  const dockMode = gesture.mode;
  dockItems.forEach(item => {
    item.classList.toggle("is-active", item.dataset.gesture === dockMode);
  });

  const count = gesture.handCount + " / 2";
  if (els.handCount.textContent !== count) els.handCount.textContent = count;
  els.cameraPanel.classList.toggle("is-tracking", gesture.handPresent);
  els.videoPlaceholder.style.opacity = gesture.handPresent ? "0" : "1";
}

/* ============================================================
   六、照片查看器常量
   ============================================================ */
const VIEWER_SHOW_MS = 3000;   // 大图展示多久后自动关闭

/* ============================================================
   六·五、点击心愿墙，粒子四散并显示随机心愿
   ============================================================ */
// 小众、简洁、克制的高级短句（中文 + 一句英文落款）
const WISHES = [
  ["愿你所念，皆有回响", "may it echo back"],
  ["山高水长，后会有期", "until we meet again"],
  ["愿你被这世界温柔以待", "be gentle with you"],
  ["所爱隔山海，山海皆可平", "love can move mountains"],
  ["万物皆有裂痕，那是光照进来的地方", "the light gets in"],
  ["且将新火试新茶，诗酒趁年华", "while we still can"],
  ["愿你的孤独，都有星光作伴", "stars keep you company"],
  ["慢慢来，好戏都在烟火里", "good things take time"],
  ["你奔赴山海，我守着星光", "i keep the lights"],
  ["人间值得，你也值得", "you are worth it too"],
  ["愿风雪之后，皆是坦途", "smooth roads ahead"],
  ["把日子过成诗，把心事酿成酒", "live it like a poem"],
  ["星河滚烫，你是人间理想", "you are the ideal"],
  ["愿你历尽千帆，归来仍是少年", "stay young at heart"],
  ["所有相遇，都是久别重逢", "a long awaited reunion"],
  ["心有猛虎，细嗅蔷薇", "in the quiet, strength"],
  ["愿你手中有光，眼里有海", "light in hand, sea in eyes"],
  ["岁月悠长，星光为伴", "spanned by starlight"],
  ["若你决定灿烂，山无遮海无拦", "go, and be brilliant"],
  ["此去经年，愿你平安喜乐", "peace be with you"],
];

function showWishQuote() {
  let i = Math.floor(Math.random() * WISHES.length);
  if (i === lastWishIndex) i = (i + 1) % WISHES.length;  // 避免连续重复
  lastWishIndex = i;
  const [zh, en] = WISHES[i];
  els.wishQuoteText.textContent = zh;
  els.wishQuoteEn.textContent = en;
  chime(1175);
  $("wish-button").classList.add("is-active");
  gesture.wishActive = true;         // 粒子隐去，让文案成为主角

  const q = els.wishQuote;
  const text = els.wishQuoteText;
  const enEl = els.wishQuoteEn;
  const orn = q.querySelector(".wish-quote__ornament");
  [q, text, enEl, orn].forEach(el => { el.getAnimations().forEach(a => a.cancel()); });

  q.classList.add("is-visible");
  const ease = "cubic-bezier(0.16,1,0.3,1)";
  q.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: ease, fill: "forwards" });
  orn.animate([
    { opacity: 0, transform: "scaleX(0.4)" },
    { opacity: 1, transform: "scaleX(1)" },
  ], { duration: 900, delay: 120, easing: ease, fill: "forwards" });
  text.animate([
    { opacity: 0, transform: "translateY(22px)", filter: "blur(12px)", letterSpacing: "0.32em" },
    { opacity: 1, transform: "translateY(0)", filter: "blur(0)", letterSpacing: "0.16em" },
  ], { duration: 1100, delay: 180, easing: ease, fill: "forwards" });
  enEl.animate([
    { opacity: 0, transform: "translateY(10px)" },
    { opacity: 1, transform: "translateY(0)" },
  ], { duration: 800, delay: 560, easing: ease, fill: "forwards" });

  setTimeout(() => {
    q.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: "ease-in", fill: "forwards" });
    text.animate([
      { opacity: 1, transform: "translateY(0)", filter: "blur(0)" },
      { opacity: 0, transform: "translateY(-18px)", filter: "blur(10px)" },
    ], { duration: 900, easing: "ease-in", fill: "forwards" });
    setTimeout(() => {
      q.classList.remove("is-visible");
      $("wish-button").classList.remove("is-active");
      gesture.wishActive = false;    // 文案收起，粒子平滑恢复
    }, 900);
  }, 3600);
}

/* ============================================================
   七、大图查看器（每张照片不同的过渡动效）
   ============================================================ */
const VIEWER_ENTRANCES = [
  (el) => el.animate([
    { opacity: 0, transform: "translateY(60px) scale(0.6) rotate(-8deg)", filter: "blur(14px)" },
    { opacity: 1, transform: "translateY(0) scale(1) rotate(0)", filter: "blur(0)" },
  ], { duration: 900, easing: "cubic-bezier(0.16,1,0.3,1)", fill: "forwards" }),
  (el) => el.animate([
    { opacity: 0, transform: "perspective(1200px) rotateY(90deg) scale(0.8)" },
    { opacity: 1, transform: "perspective(1200px) rotateY(0) scale(1)" },
  ], { duration: 950, easing: "cubic-bezier(0.22,1,0.36,1)", fill: "forwards" }),
  (el) => el.animate([
    { opacity: 0, transform: "scale(0.2) rotate(180deg)", filter: "blur(8px)" },
    { opacity: 1, transform: "scale(1) rotate(0)", filter: "blur(0)" },
  ], { duration: 1000, easing: "cubic-bezier(0.34,1.56,0.64,1)", fill: "forwards" }),
  (el) => el.animate([
    { opacity: 0, transform: "translateX(-120px) rotate(-12deg)" },
    { opacity: 1, transform: "translateX(0) rotate(0)" },
  ], { duration: 850, easing: "cubic-bezier(0.16,1,0.3,1)", fill: "forwards" }),
  (el) => el.animate([
    { opacity: 0, transform: "translateY(-70px) scale(1.25)", filter: "blur(10px)" },
    { opacity: 1, transform: "translateY(0) scale(1)", filter: "blur(0)" },
  ], { duration: 880, easing: "cubic-bezier(0.16,1,0.3,1)", fill: "forwards" }),
  (el) => el.animate([
    { opacity: 0, transform: "perspective(1200px) rotateX(-85deg) scale(0.7)" },
    { opacity: 1, transform: "perspective(1200px) rotateX(0) scale(1)" },
  ], { duration: 980, easing: "cubic-bezier(0.22,1,0.36,1)", fill: "forwards" }),
];

let viewerRequest = 0;
function openViewer(rec, byGesture = false) {
  if (!rec) return;
  if (viewerState.open && viewerState.id === rec.id) return;
  if (!byGesture) picker.reset();
  closeViewer(true);
  els.viewer.querySelector(".photo-viewer__hint em").textContent = byGesture
    ? "移开食指收起照片 · 握拳回到圣诞树" : "回忆会自己收起 · 3 秒后回到星光里";
  // 先显示缓存的小图，解码完成后再替换，防止快速换图时显示上一张。
  const request = ++viewerRequest;
  els.viewerImage.removeAttribute("src");
  previewUrl(rec.assetId).then(url => {
    if (url && request === viewerRequest) els.viewerImage.src = url;
  });
  photoUrl(rec.assetId).then(async url => {
    if (!url || request !== viewerRequest) return;
    const large = new Image();
    large.src = url;
    await large.decode();
    if (request === viewerRequest) els.viewerImage.src = url;
  }).catch(() => { if (request === viewerRequest) showToast("大图加载失败，正在显示预览"); });
  els.viewerDesc.textContent = "有些光，只想与你一起收藏。";
  els.viewer.classList.add("is-open");
  root.classList.add("viewer-open");

  const style = rec.id % VIEWER_ENTRANCES.length;
  viewerState.closeAnim?.cancel?.();
  viewerState = { open: true, byGesture, id: rec.id, anim: null, capAnim: null, closeAnim: null };
  viewerState.anim = byGesture ? els.viewerCard.animate([
    { opacity:0, transform:"scale(.85)" }, { opacity:1, transform:"scale(1)" }
  ],{duration:370,easing:"ease-out",fill:"forwards"}) : VIEWER_ENTRANCES[style](els.viewerCard);
  viewerState.capAnim = els.viewerCard.parentElement.querySelector(".photo-viewer__caption").animate([
    { opacity: 0, transform: "translateY(16px)" },
    { opacity: 1, transform: "translateY(0)" },
  ], { duration: 800, delay: 260, easing: "cubic-bezier(0.16,1,0.3,1)", fill: "forwards" });

  highlightPhoto(rec.id, true);

  // 食指由移开动作收起，鼠标与触屏沿用 3 秒后自动关闭。
  if (byGesture) return;
  clearTimeout(viewerAutoCloseTimer);
  viewerAutoCloseTimer = setTimeout(() => {
    if (viewerState.open && viewerState.id === rec.id) closeViewer();
  }, VIEWER_SHOW_MS);
}

function closeViewer(silent = false) {
  if (viewerState.open) {
    const request = ++viewerRequest;
    setTimeout(() => {
      if (request === viewerRequest) els.viewerImage.removeAttribute("src");
    }, 450);
  }
  if (viewerState.byGesture && picker.showing) picker.dismiss();
  clearTimeout(viewerAutoCloseTimer);
  if (viewerState.open && !silent) {
    viewerState.closeAnim = els.viewerCard.animate([
      { opacity: 1, transform: "scale(1)" },
      { opacity: 0, transform: "scale(0.86)" },
    ], { duration: 420, easing: "cubic-bezier(0.4,0,1,1)", fill: "forwards" });
  }
  viewerState.anim?.cancel?.();
  viewerState.capAnim?.cancel?.();
  els.viewerCard.style.opacity = "";
  els.viewerCard.style.transform = "";
  if (viewerState.id !== null) highlightPhoto(viewerState.id, false);
  const keepCloseAnim = viewerState.closeAnim;
  viewerState = { open: false, id: null, anim: null, capAnim: null, closeAnim: keepCloseAnim };
  els.viewer.classList.remove("is-open");
  root.classList.remove("viewer-open");
}

// 手动关闭入口（键盘/无障碍），展示后也会自动关闭
els.viewerClose.addEventListener("click", () => closeViewer());
els.viewer.querySelector(".photo-viewer__backdrop").addEventListener("click", () => closeViewer());

// 轻点照片放大，拖动与双指缩放由 OrbitControls 处理。
const canvas = $("scene-canvas");
let tapStart = null;
canvas.addEventListener("pointerdown", e => {
  tapStart = e.isPrimary && e.button === 0 ? e : null;
});
canvas.addEventListener("pointercancel", () => { tapStart = null; });
canvas.addEventListener("pointerup", e => {
  const start = tapStart;
  tapStart = null;
  if (!start || e.pointerId !== start.pointerId) return;
  if (Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) <= 6) {
    openViewer(photoAt(e.clientX, e.clientY));
  }
});

/* ============================================================
   八、回忆面板（照片墙）
   ============================================================ */
$("photo-limit").textContent = photoLimit;
let memoryDirty = true;
function renderMemory() {
  if (!memoryDirty) return;
  memoryDirty = false;
  els.memoryList.replaceChildren();
  photos.forEach((rec, i) => {
    const card = document.createElement("div");
    card.className = "memory-card";
    card.tabIndex = 0;

    card.appendChild(thumbnail(rec.assetId, i));

    const idx = document.createElement("span");
    idx.className = "memory-card__index";
    idx.textContent = String(i + 1).padStart(2, "0");
    card.appendChild(idx);

    const del = document.createElement("button");
    del.className = "memory-card__remove";
    del.setAttribute("aria-label", "删除照片");
    del.textContent = "×";
    del.addEventListener("click", (e) => { e.stopPropagation(); updateConfig("photos", getConfig().photos.filter(id => id !== rec.assetId)); });
    card.appendChild(del);

    const open = () => { closeMemory(); openViewer(rec); };
    card.addEventListener("click", open);
    card.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
    els.memoryList.appendChild(card);
  });
  els.memoryCount.textContent = String(photos.length).padStart(2, "0");
}
let syncedPhotos;
function syncPhotos({ photos: ids }) {
  if (syncedPhotos === ids) return;
  syncedPhotos = ids;
  for (const rec of [...photos]) {
    if (!ids.includes(rec.assetId)) {
      cancelPhotoBrowse();
      if (viewerState.id === rec.id) closeViewer();
      removePhoto(rec.id);
    }
  }
  for (const id of ids) {
    if (photos.some(p => p.assetId === id)) continue;
    addPhoto(id);
  }
  memoryDirty = true;
  if (els.memoryPanel.classList.contains("is-open")) renderMemory();
  else els.memoryList.replaceChildren();
}
subscribe(syncPhotos);
syncPhotos(getConfig());

function openMemory() {
  renderMemory();
  els.memoryPanel.classList.add("is-open");
  els.memoryScrim.classList.add("is-open");
  root.classList.add("panel-open");
}
function closeMemory() {
  els.memoryPanel.classList.remove("is-open");
  els.memoryScrim.classList.remove("is-open");
  root.classList.remove("panel-open");
}
els.memoryBtn.addEventListener("click", openMemory);
els.memoryClose.addEventListener("click", closeMemory);
els.memoryScrim.addEventListener("click", closeMemory);

els.dropzone.addEventListener("click", () => els.fileInput.click());
els.fileInput.addEventListener("change", (e) => { addFiles(e.target.files); e.target.value = ""; });
["dragenter", "dragover"].forEach(ev => els.dropzone.addEventListener(ev, (e) => {
  e.preventDefault(); els.dropzone.classList.add("is-dragging");
}));
["dragleave", "drop"].forEach(ev => els.dropzone.addEventListener(ev, (e) => {
  e.preventDefault(); els.dropzone.classList.remove("is-dragging");
}));
els.dropzone.addEventListener("drop", (e) => addFiles(e.dataTransfer.files));

/** 通过“文档”批量插入：每行一个图片链接 / data:image / 本地图片路径 */
els.textAdd.addEventListener("click", () => {
  const text = els.textInput.value.trim();
  if (!text) { showToast("先粘贴图片链接或路径"); return; }
  const tokens = text.split(/\s+/).flatMap(t => /^data:image\//i.test(t) ? [t] : t.split(/[,，、;；]+/)).filter(Boolean);
  const valid = tokens.filter(t =>
    /^https?:\/\//i.test(t) || /^data:image\//i.test(t) || /\.(png|jpe?g|gif|webp|avif)(\?.*)?$/i.test(t)
  );
  if (!valid.length) { showToast("没识别到图片链接，请检查格式"); return; }
  addFiles(valid.map((url, i) => {
    let name = url.startsWith("data:") ? "" : url.split("/").pop().split("?")[0];
    try { name = decodeURIComponent(name); } catch { name = ""; }
    return { url, name: name || "回忆 " + (i + 1) };
  }));
  els.textInput.value = "";
});

/* ============================================================
   九、开场 / 摄像头 / 全屏
   ============================================================ */
function hideIntro() {
  if (!root.classList.contains("is-intro")) return;
  root.classList.remove("is-intro");
  els.intro.classList.add("is-leaving");
  revealTree();
  setTimeout(() => { els.intro.style.display = "none"; }, 1000);
}

// 自动把项目根目录里的图片挂到树上（服务器 /api/photos 扫描）。
// 已有浏览器草稿时优先恢复，包括用户主动清空的照片墙。
let localPhotosLoaded = hasDraft;
async function loadLocalPhotos() {
  if (localPhotosLoaded) return;
  localPhotosLoaded = true;
  try {
    const res = await fetch("./api/photos");
    if (!res.ok) return;
    const data = await res.json();
    const list = Array.isArray(data.photos) ? data.photos : [];
    if (!list.length) return;
    await addFiles(list.filter(item => item.url));
  } catch (e) {
    console.warn("本地照片加载失败", e);
  }
}

/* ---- 首次进入引导卡：让新用户一眼学会核心手势 + 找到净屏观赏入口 ---- */
const WELCOME_SEEN_KEY = "xmas-welcome-seen-v1";
let welcomeTimer = null;
function showWelcomeOnce() {
  let seen = false;
  try { seen = localStorage.getItem(WELCOME_SEEN_KEY) === "1"; } catch (e) { /* 忽略 */ }
  if (seen || !els.welcomeCard) return;
  const reveal = () => {
    els.welcomeCard.classList.add("is-visible");
    // 14 秒后自动收起（用户仍可随时手动关）；看过一次就不再打扰
    welcomeTimer = setTimeout(dismissWelcome, 14000);
  };
  welcomeTimer = setTimeout(reveal, 1400);
}
function dismissWelcome() {
  if (welcomeTimer) { clearTimeout(welcomeTimer); welcomeTimer = null; }
  if (!els.welcomeCard) return;
  els.welcomeCard.classList.remove("is-visible");
  try { localStorage.setItem(WELCOME_SEEN_KEY, "1"); } catch (e) { /* 忽略 */ }
}
if (els.welcomeClose) els.welcomeClose.addEventListener("click", dismissWelcome);

const dockItems = els.gestureDock.querySelectorAll("[data-gesture]");
function updateRoamingDock() {
  for (const item of dockItems) {
    const action = item.dataset.gesture;
    const active = action === "spin" ? roaming.spin : action === (roaming.spread ? "open" : "fist");
    item.classList.toggle("is-active", active);
    if (action !== "point") item.setAttribute("aria-pressed", String(active));
  }
}
els.gestureDock.addEventListener("click", e => {
  const item = e.target.closest("[data-gesture]");
  if (!item || item.disabled) return;
  bus.emit("tree:interact");
  switch (item.dataset.gesture) {
    case "fist": roaming.spread = false; break;
    case "open": roaming.spread = true; break;
    case "spin": roaming.spin = !roaming.spin; break;
    case "point": openMemory(); return;
  }
  updateRoamingDock();
});

const openWall = initWall(showWishQuote);
$("wish-button").addEventListener("click", () => {
  if (gesture.wishActive) return;
  if (welcomeTimer) dismissWelcome();
  cancelPhotoBrowse();
  bus.emit("tree:interact");
  openWall();
});

function enterExperience(withCamera) {
  hideIntro();
  loadLocalPhotos();          // 根目录图片自动上树（无需手动删默认图/上传）
  root.classList.toggle("is-live", withCamera);
  root.classList.toggle("is-roaming", !withCamera);
  roaming.spread = roaming.spin = false;
  for (const item of dockItems) {
    item.disabled = withCamera;
    item.removeAttribute("aria-pressed");
  }
  els.cameraPanel.classList.toggle("is-visible", withCamera);
  els.cameraPanel.classList.toggle("is-collapsed", !withCamera);
  if (withCamera) showWelcomeOnce();
  else updateRoamingDock();
}

// 取消等待授权与关闭已开启的摄像头使用同一入口。迟到的流绝不接管新会话。
let cameraGeneration = 0, starting = false;
function cameraControls() {
  const on = Boolean(stream) && !starting;
  const text = starting ? "取消开启" : on ? "关闭手势" : "开启手势";
  els.cameraToggle.querySelector("span").textContent = text;
  els.cameraToggle.setAttribute("aria-label",text);
  els.cameraToggle.setAttribute("aria-pressed",String(on));
  els.cameraToggle.setAttribute("aria-busy",String(starting));
  els.cameraToggle.title = starting ? "取消开启摄像头" : (on ? "关闭" : "开启")+"摄像头和手势识别";
  els.startLabel.textContent = starting ? "取消开启" : "开启摄像头";
}

function minimizePreview(minimized) {
  els.cameraPanel.classList.toggle("is-minimized", minimized);
  els.cameraClose.setAttribute("aria-expanded", String(!minimized));
  els.cameraClose.title = minimized ? "展开预览" : "收起预览";
  els.cameraClose.setAttribute("aria-label", els.cameraClose.title);
}

async function startCamera() {
  const generation = ++cameraGeneration;
  const cancelled = () => generation !== cameraGeneration;
  starting = true;
  cameraControls();
  try {
    if (!handLandmarker) {
      modelReady ??= loadHandModel();
      if (!await modelReady) {
        if (!cancelled()) modelReady = null;
        return;
      }
      if (cancelled()) return;
    }
    const video = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    if (cancelled()) {
      video.getTracks().forEach(track => track.stop());
      return;
    }
    stream = video;
    for (const track of video.getTracks()) {
      track.addEventListener("ended", () => {
        if (cancelled()) return;
        stopCamera();
        const message = "摄像头画面已中断，请检查设备后重新开启手势";
        if (root.classList.contains("is-intro")) setStatus(message, "error");
        else showToast(message, 4200);
      }, {once:true});
    }
    els.webcam.srcObject = video;
    await els.webcam.play();
    if (cancelled()) return;
    // 骨架仅叠加在小窗上，不改送入模型的视频尺寸。
    const width = els.webcam.videoWidth || 640;
    els.overlay.width = Math.min(width, 384);
    els.overlay.height = Math.round(els.overlay.width * (els.webcam.videoHeight || 480) / width);
    els.webcam.classList.add("is-playing");
    minimizePreview(false);
    enterExperience(true);
    startLoop();
    showToast("手势已开启 · 张掌展开照片，伸出食指选图", 3600);
  } catch {
    if (cancelled()) return;
    stopCamera();
    const message = "摄像头不可用，请检查权限或选择无摄像头漫游";
    if (root.classList.contains("is-intro")) setStatus(message, "error");
    else showToast("摄像头不可用，请检查设备和浏览器权限", 4200);
  } finally {
    if (!cancelled()) {
      starting = false;
      cameraControls();
    }
  }
}

function stopCamera() {
  cameraGeneration++;
  starting = false;
  if (els.webcam.cancelVideoFrameCallback) els.webcam.cancelVideoFrameCallback(gestureFrame);
  else cancelAnimationFrame(gestureFrame);
  gestureFrame = 0;
  lastVideoTime = -1;
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  els.webcam.pause();
  els.webcam.srcObject = null;
  els.webcam.classList.remove("is-playing");
  resetGestureState(true);
  leadHandIdx = 0;
  Object.assign(gesture, {
    handCount:0, handPresent:false, mode:"idle", spin:0, spinActive:false, scale:1,
    openness:0, spread:0, point:false, pinch:false,
    pointX:0, pointY:0, indexX:0, indexY:0, palmX:0, palmY:0, palmAngle:null, pinchX:0, pinchY:0
  });
  overlayCtx.clearRect(0,0,els.overlay.width,els.overlay.height);
  updatePhotoCursor();
  updateHUD();
  renderDebug("手势已关闭");
  if (welcomeTimer) dismissWelcome();
  if (root.classList.contains("is-live")) enterExperience(false);
  cameraControls();
}

function toggleCamera() {
  if (!starting && !stream) return startCamera();
  const wasStarting = starting;
  stopCamera();
  showToast(wasStarting ? "已取消开启摄像头" : "摄像头已关闭 · 已恢复鼠标漫游");
}
els.startCamera.addEventListener("click", toggleCamera);
els.cameraToggle.addEventListener("click", toggleCamera);
els.cameraClose.addEventListener("click", () => minimizePreview(!els.cameraPanel.classList.contains("is-minimized")));
window.addEventListener("pagehide", () => {
  if (stream || starting) stopCamera();
});

function openCustomizer() {
  if (starting) stopCamera();
  if (root.classList.contains("is-intro")) enterExperience(false);
  if (learnConfig.previewMode) setPreviewMode(false);
  if (welcomeTimer) dismissWelcome();
  bus.emit("tree:interact");
  setCustomizer(true);
}
$("customize-btn").onclick = $("start-custom").onclick = openCustomizer;
bus.on("tree:restart", () => {
  cancelPhotoBrowse();
  roaming.spread = roaming.spin = false;
  if (!stream) updateRoamingDock();
});
els.startDemo.addEventListener("click", () => {
  if (starting) stopCamera();
  enterExperience(false);
});

// 手势训练师：初始化面板 + 顶栏入口
initTrainer(shared);
$("trainer-btn").addEventListener("click", () => {
  dismissWelcome();
  showTrainer();
});

// 净屏观赏：顶栏按钮 + 右上角退出按钮（看得见的入口，不必记快捷键）
function enterCinema() {
  dismissWelcome();           // 主动进净屏即视为已了解引导，收起并记住
  setPreviewMode(true);
  showToast("净屏观赏 · 树仍随手而动，点右上「退出观赏」返回", 2400);
}
function exitCinema() {
  setPreviewMode(false);
  showToast("已退出净屏观赏", 1400);
}
els.cinemaBtn.addEventListener("click", () => {
  if (learnConfig.previewMode) exitCinema(); else enterCinema();
});
els.cinemaExit.addEventListener("click", exitCinema);

/* ============================================================
   十、检测循环
   ============================================================ */
function startLoop() {
  if (gestureFrame) return;
  const generation = cameraGeneration;
  const active = () => generation === cameraGeneration && !!stream;
  const video = els.webcam;
  const schedule = video.requestVideoFrameCallback
    ? fn => video.requestVideoFrameCallback(fn) : requestAnimationFrame;

  async function frame(t) {
    if (!active()) return;
    gestureFrame = schedule(frame);
    if (document.hidden || video.readyState < 2 || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    let results;
    try {
      results = await handLandmarker.sample(video, t, active);
    } catch (error) {
      if (!active()) return;
      console.error("手势识别失败",error);
      stopCamera();
      modelReady = handLandmarker = null;
      showToast("识别中断，已关闭摄像头，可重新开启手势");
      return;
    }
    // 关闭、重新授权后，上一轮迟到的结果不能更新准星。
    if (!results || !active() || document.hidden) return;
    const landmarks = updateGesture(results);
    recognize(landmarks[leadHandIdx] || landmarks[0] || null);
    applyTakeover();
    resolveGesture();

    if (trackingVisible && !els.cameraPanel.classList.contains("is-minimized")) drawOverlay(landmarks);
    updatePhotoCursor();
    updateHUD();
    updateTrainer(now());
  }
  gestureFrame = schedule(frame);
}

// 键盘快捷：Esc 关闭大图 / 面板
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || $("wish-wall").open) return;
  if (els.dedicationEditor.classList.contains("is-open")) closeDedicationEditor();
  else if (viewerState.open) closeViewer();
  else if (els.memoryPanel.classList.contains("is-open")) closeMemory();
  else if (root.classList.contains("is-customizing")) setCustomizer(false);
  else if (learnConfig.previewMode) exitCinema();
});

if (fromGift && startScene) {
  deliverGift(giftStage, (customize = false) => {
    els.intro.style.display = "none";
    enterExperience(false);
    root.inert = false;
    if (customize) openCustomizer();
    startScene();
  });
}
if (params.get("customize") === "1" && !$("start-custom").disabled) openCustomizer();
console.log("✅ 全部交互已绑定");
