// 草稿只引用素材 ID。Blob 和草稿在同一个 IndexedDB 事务里提交。
import { processPhoto } from "./photo-resize.mjs";
import { bus, ui } from "./store.js";

export const scenes = ["极光烟花", "冰晶星夜"];
export const palettes = {
  冰晶蓝: ["#72c9ff", "#3064de", "#defaff"],
  香槟金: ["#e8be76", "#c0561c", "#fff2cb"],
  玫瑰粉: ["#ff91b8", "#cb235a", "#ffe1b9"],
  极光绿: ["#50e6ad", "#098b7a", "#edffbf"],
  星夜紫: ["#aa8bff", "#7234dc", "#ffe3fd"],
};
export const limits = { glow: 2, rotateSpeed: 3, snow: 2 };
export const photoLimit = 18;
const defaults = {
  scene: "极光烟花", colorScheme: "冰晶蓝",
  audio: { crystalSound: false, customMusic: "", countdownReplay: true, autoColor: false,
    giftSound: true, musicVolume: 60, musicLoop: true },
  text: { main: "Merry Christmas", sub: "" },
  setting: { glow: 0.46, rotateSpeed: 1, snow: 1 },
  photos: [],
};
let state = defaults;
export const getConfig = () => state;
export const subscribe = fn => bus.on("config:change", fn);
const media = new Map();
export const asset = id => media.get(id);
let db;
let shared = false;
const activeIds = () => new Set([...state.photos, state.audio.customMusic].filter(Boolean));

function commit(next) {
  state = next;
  bus.emit("config:change", state);
  const ids = activeIds();
  for (const [id, record] of media) {
    if (ids.has(id)) continue;
    if (record.url) URL.revokeObjectURL(record.url);
    if (record.thumb) URL.revokeObjectURL(record.thumb);
    media.delete(id);
  }
  if (!shared) saveDraft();
}

export function updateConfig(path, value) {
  const [group, key] = path.split(".");
  if (path === "colorScheme" && Object.hasOwn(palettes, value)) {
    commit({ ...state, colorScheme: value, audio: { ...state.audio, autoColor: false } });
  } else if (path === "scene" && scenes.includes(value)) {
    commit({ ...state, scene: value });
  } else if (path === "photos" && Array.isArray(value)) {
    const ids = [...new Set(value)].filter(id => asset(id)?.kind === "photo");
    commit({ ...state, photos: ids.slice(0, photoLimit) });
  } else if (["audio", "text", "setting"].includes(group) && Object.hasOwn(defaults[group], key)) {
    if (group === "setting") value = Math.min(limits[key], Math.max(0, Number(value) || 0));
    if (path === "audio.musicVolume") value = Math.round(Math.min(100, Math.max(0, Number(value) || 0)));
    if (typeof value !== typeof defaults[group][key]) return;
    if (path === "audio.customMusic" && value && asset(value)?.kind !== "music") return;
    commit({ ...state, [group]: { ...state[group], [key]: value } });
  }
}

export function resetConfig() {
  commit({ ...defaults, photos: state.photos, audio: { ...defaults.audio, customMusic: state.audio.customMusic } });
}
export function replayAnimation() { bus.emit("tree:replay"); }

function attach({ id, file, kind, name, preview, download }) {
  media.set(id, { id, file, kind, name, preview, download,
    url: kind === "music" ? URL.createObjectURL(file) : null });
}

// 只有放大查看时才为大图创建地址，缩略图、树和相册共用小图。
export async function photoUrl(id) {
  const rec = asset(id);
  if (!rec) return;
  if (!rec.file) {
    rec.fetching ??= rec.download().finally(()=>{ rec.fetching=null; });
    rec.file = await rec.fetching;
  }
  if (asset(id) === rec) return rec.url ??= URL.createObjectURL(rec.file);
}
export async function previewUrl(id) {
  const rec = asset(id);
  if (!rec) return;
  if (!rec.preview) {
    // 旧草稿补存预览，保留原文件。读写在同一个事务中，不能复活已删除的图片。
    rec.pending ??= processPhoto(rec.file,true).then(({preview}) => {
      if (asset(id) !== rec) return;
      rec.preview = preview;
      if (!db) return;
      const store = db.transaction("draft","readwrite").objectStore("draft");
      const read = store.get(id);
      read.onsuccess = () => {
        if (read.result) store.put({...read.result,preview},id);
      };
    }).catch(() => {});
    await rec.pending;
  }
  if (asset(id) !== rec) return;
  if (!rec.preview) return photoUrl(id);
  return rec.thumb ??= URL.createObjectURL(rec.preview);
}
export function thumbnail(id, index) {
  const img = new Image();
  img.alt = "照片 " + (index + 1);
  img.loading = "lazy";
  img.decoding = "async";
  previewUrl(id).then(url => { if (url && img.isConnected) img.src = url; });
  return img;
}

export function addMusic(file) {
  const id = crypto.randomUUID();
  attach({ id, file, kind: "music", name: file.name });
  updateConfig("audio.customMusic", id);
}

// 上传、拖放、链接和目录扫描共用这个入口。并发解码结束时再次检查剩余位置。
export async function addFiles(items) {
  const free = photoLimit - state.photos.length;
  const batch = Array.from(items);
  const ready = [];
  if (free && batch.length > 1) ui.toast(`正在处理照片，最多添加 ${Math.min(free,batch.length)} 张`);
  let invalid = 0;
  for (const item of batch) {
    if (ready.length >= free) break;
    try {
      let file = item;
      if (item.url) {
        const response = await fetch(item.url);
        if (!response.ok) throw Error();
        file = await response.blob();
      }
      if (!file.type.startsWith("image/")) throw Error();
      const prepared = await processPhoto(file);
      const name = item.name?.replace(/\.[^.]+$/, "") || "圣诞回忆";
      ready.push({ id: crypto.randomUUID(), ...prepared, kind: "photo", name });
    } catch { invalid++; }
  }
  const accepted = ready.slice(0, photoLimit - state.photos.length);
  if (accepted.length) {
    accepted.forEach(attach);
    updateConfig("photos", [...state.photos, ...accepted.map(r => r.id)]);
  }
  const feedback = [];
  if (accepted.length) feedback.push(`已添加 ${accepted.length} 张照片`);
  if (batch.length > accepted.length + invalid) feedback.push(`最多 ${photoLimit} 张`);
  if (invalid) feedback.push(`${invalid} 张无法读取，请检查格式或链接`);
  if (feedback.length) ui.toast(feedback.join(" · "));
}

let revision = 0;
function report(ok) { bus.emit("draft:status", ok); }
export function saveDraft() {
  if (!db) { report(false); return Promise.resolve(false); }
  const current = ++revision;
  const records = new Map();
  for (const id of activeIds()) {
    const { file, kind, name, preview } = asset(id);
    records.set(id, { id, file, kind, name, preview });
  }
  const snapshot = state;
  return new Promise(resolve => {
    const tx = db.transaction("draft", "readwrite");
    const store = tx.objectStore("draft");
    // 在事务内读取已落盘的键，快速替换或清空素材时也能清掉上一笔写入。
    const keys = store.getAllKeys();
    keys.onsuccess = () => {
      for (const id of keys.result) {
        if (id !== "config" && !records.has(id)) store.delete(id);
        records.delete(id);
      }
      for (const [id, record] of records) store.put(record, id);
      store.put(snapshot, "config");
    };
    tx.oncomplete = () => resolve(true);
    tx.onabort = () => resolve(false);
  }).catch(() => false).then(ok => {
    if (current === revision) report(ok);
    return ok;
  });
}

export function openSnapshot(data) {
  shared = true;
  data.media.forEach(attach);
  state = {...data.config, photos:data.config.photos.slice(0,photoLimit)};
  bus.emit("config:change",state);
}

export async function loadDraft() {
  try {
    db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("christmas-card", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("draft");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const records = await new Promise((resolve, reject) => {
      const request = db.transaction("draft").objectStore("draft").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const config = records.find(r => r.scene);
    if (!config) return false;
    for (const record of records) if (record.file) attach(record);
    const photos = config.photos.filter(id => asset(id)?.kind === "photo").slice(0,photoLimit);
    state = { ...config, photos, audio: { ...defaults.audio, ...config.audio } };
    if (!asset(state.audio.customMusic)) state.audio.customMusic = "";
    bus.emit("config:change", state);
    return true;
  } catch {
    report(false);
    return false;
  }
}
