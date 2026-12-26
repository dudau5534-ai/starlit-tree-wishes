// 经典 Worker 支持本地 MediaPipe 的 importScripts 加载器。
let detector;
async function init() {
  const { createHandModel } = await import("./hand-model.mjs");
  detector = await createHandModel();
  postMessage({ ready: true });
}
init().catch(error => postMessage({ error: String(error) }));

self.onmessage = ({data: {image, time}}) => {
  try {
    const {landmarks} = detector.detectForVideo(image, time);
    postMessage({landmarks, time});
  } catch (error) {
    postMessage({error: String(error)});
  } finally {
    image.close();
  }
};
