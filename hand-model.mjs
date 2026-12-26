import { HandLandmarker, FilesetResolver } from "./vendor/mediapipe/vision_bundle.mjs";

// Worker 用 CPU 运行本地 WASM，避免与 Three.js 争用显卡。
export async function createHandModel() {
  const vision = await FilesetResolver.forVisionTasks(new URL("./vendor/mediapipe/wasm", import.meta.url).href);
  return HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: new URL("./hand_landmarker.task", import.meta.url).href,
      delegate: "CPU",
    },
    numHands: 2,
    runningMode: "VIDEO",
    minHandDetectionConfidence: .55,
    minHandPresenceConfidence: .55,
    minTrackingConfidence: .5,
  });
}
