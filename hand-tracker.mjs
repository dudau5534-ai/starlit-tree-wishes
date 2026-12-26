// 每次只发送一帧。识别未完成时不排队，下一次直接读取最新画面。
async function backgroundTracker() {
  const worker = new Worker(new URL("./hand-worker.js", import.meta.url));
  let pending;
  function waitForMessage(timeout) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("手势识别超时")), timeout);
      pending = (data) => {
        clearTimeout(timer);
        pending = null;
        if (data.error) reject(Error(data.error));
        else resolve(data);
      };
    });
  }
  worker.onmessage = e => pending?.(e.data);
  worker.onerror = e => pending?.({error:e.message || "无法启动识别线程"});
  try {
    await waitForMessage(15000);
  } catch (error) {
    worker.terminate();
    throw error;
  }
  return {
    async detect(video, time, active) {
      // VideoFrame 直接转交视频帧，尽量避免主线程等待显卡回读。
      const image = window.VideoFrame ? new VideoFrame(video) : await createImageBitmap(video);
      if (!active()) { image.close(); return; }
      try {
        worker.postMessage({image, time}, [image]);
      } catch (error) {
        image.close();
        throw error;
      }
      return waitForMessage(5000);
    },
    close() {
      pending?.({error:"手势已关闭"});
      worker.terminate();
    },
  };
}

// 少数浏览器不支持 Worker 内的 OffscreenCanvas，仍允许在本机使用手势。
async function compatibilityTracker() {
  const { createHandModel } = await import("./hand-model.mjs");
  const detector = await createHandModel();
  return {
    detect: (video, time) => detector.detectForVideo(video, time),
    close: () => detector.close(),
    compatibility: true,
  };
}

export async function createTracker() {
  let engine;
  if (window.Worker && window.OffscreenCanvas && window.createImageBitmap) {
    try { engine = await backgroundTracker(); }
    catch (error) { console.warn("改用兼容识别模式",error); }
  }
  engine ??= await compatibilityTracker();
  let busy = false, last = -Infinity;
  return {
    async sample(video, time, active) {
      if (busy || time-last < (engine.compatibility ? 65 : 32)) return;
      busy = true;
      last = time;
      try {
        return await engine.detect(video, time, active);
      } catch (error) {
        if (!active()) return;
        if (engine.compatibility) { engine.close(); throw error; }
        console.warn("后台识别不可用，切换到兼容模式", error);
        engine.close();
        engine = await compatibilityTracker();
      } finally {
        busy = false;
      }
    },
  };
}
