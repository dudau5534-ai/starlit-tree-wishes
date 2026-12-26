// 时间由相机帧提供。仅在确实收到无手/姿势丢失的结果时开始计时，慢帧不等于丢手。
const DWELL = 800, JITTER = 15, LOST = 150, LEAVE = 300;
export function createPhotoPicker({ hitTest, highlight, open, close }) {
  let target, anchor, started, missing, away, dismissed;
  let showing = false, progress = 0;
  function reset() {
    if (target) highlight(target.id, false);
    const wasShowing = showing;
    target = anchor = missing = away = dismissed = null;
    showing = false;
    progress = 0;
    if (wasShowing) close();
  }
  // 用户手动关闭大图后，移开指尖才能再次打开同一张。
  function dismiss() {
    const id = target?.id;
    showing = false;
    reset();
    dismissed = id;
  }
  function update(t, point) {
    const near = point && anchor && Math.hypot(point.x-anchor.x, point.y-anchor.y) <= JITTER;
    if (showing) {
      if (near) away = null;
      else {
        away ??= t;
        if (t-away >= LEAVE) {
          const id = target.id;
          reset();
          if (point) dismissed = id;
        }
      }
      return;
    }
    if (!point) {
      missing ??= t;
      if (t-missing > LOST) reset();
      return;
    }
    if (missing != null && t-missing > LOST) reset();
    missing = null;
    const hit = hitTest(point.x, point.y);
    if (hit && dismissed === hit.id) return;
    dismissed = null;
    if (!hit && !(near && target)) { reset(); return; }
    if (hit && hit.id !== target?.id) {
      reset();
      target = hit;
      started = t;
      highlight(hit.id, true);
    }
    if (hit) anchor = point;
    progress = Math.min(1, (t-started)/DWELL);
    if (progress === 1) {
      anchor = point;
      showing = true;
      open(target);
    }
  }
  return {
    update, reset, dismiss,
    get progress() { return progress; },
    get showing() { return showing; },
  };
}
