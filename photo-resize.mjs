// 本地只生成两档副本，先绘制小图，在查看器里才解码大图。
async function resize(source, limit, type, quality) {
  const scale = Math.min(1, limit / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  const canvas = typeof OffscreenCanvas !== "undefined"
    ? new OffscreenCanvas(w, h) : document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", {willReadFrequently:true});
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, w, h);
  try {
    const blob = canvas.convertToBlob
      ? await canvas.convertToBlob({type,quality})
      : await new Promise(resolve => canvas.toBlob(resolve,type,quality));
    if (!blob) throw Error("图片编码失败");
    return blob;
  } finally {
    canvas.width = canvas.height = 1;
  }
}

// 保留动画文件用于放大查看，树上只绘制静态预览。
async function isStill(file) {
  if (["image/jpeg","image/bmp"].includes(file.type)) return true;
  if (!["image/png","image/webp"].includes(file.type)) return false;
  const head = new TextDecoder("latin1").decode(await file.slice(0,65536).arrayBuffer());
  return file.type === "image/webp" ? !head.includes("ANIM") : !head.includes("acTL") && head.includes("IDAT");
}

export async function preparePhoto(file, previewOnly = false) {
  let source, url;
  try {
    if (typeof createImageBitmap === "function") {
      try { source = await createImageBitmap(file); }
      catch (error) { if (typeof Image === "undefined") throw error; }
    }
    if (!source) {
      source = new Image();
      source.src = url = URL.createObjectURL(file);
      await source.decode();
    }
    const longest = Math.max(source.width,source.height);
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
    const preview = await resize(source,512,type,.84);
    if (!previewOnly && (longest > 1920 || file.size > 512*1024) && await isStill(file)) {
      const large = await resize(source,1920,type,.88);
      if (longest > 1920 || large.size < file.size) file = large;
    }
    return {file,preview};
  } finally {
    source?.close?.();
    if (url) URL.revokeObjectURL(url);
  }
}

// 多次上传和旧草稿同时到来时，最多只解码一张原图，避免内存峰值。
let queue = Promise.resolve(), worker, idle;
async function run(file, previewOnly) {
  clearTimeout(idle);
  if (window.Worker && window.OffscreenCanvas && window.createImageBitmap) {
    try {
      worker ??= new Worker(new URL("./photo-worker.js",import.meta.url),{type:"module"});
      const result = await new Promise((resolve,reject) => {
        worker.onmessage = e => resolve(e.data);
        worker.onerror = worker.onmessageerror = reject;
        worker.postMessage({file,previewOnly});
      });
      idle = setTimeout(() => { worker.terminate(); worker = null; }, 15000);
      if (!result.error) return result;
    } catch {
      worker?.terminate();
      worker = null;
    }
  }
  // 老浏览器和只支持通过 <img> 解码的图片。
  return preparePhoto(file, previewOnly);
}

export function processPhoto(file, previewOnly = false) {
  const pending = queue.then(() => run(file, previewOnly));
  queue = pending.then(() => {}, () => {});
  return pending;
}
