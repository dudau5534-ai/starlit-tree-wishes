import { bus, ui } from "./store.js";
import { getConfig, subscribe, asset, addMusic } from "./config.js";

// 一个播放器贯穿送礼、漫游和重播。水晶音接到独立支路，不受音乐音量影响。
export const music = new Audio();
music.preload = "auto";
let context, gain, selected = "", fadeRequested = false, fadeEnd = 0;
let importing = null;

function unlock() {
  const audio = getConfig().audio;
  if (!audio.crystalSound && !selected && !importing) return;
  if (!context && window.AudioContext) {
    try {
      context = new AudioContext();
      gain = context.createGain();
      gain.connect(context.destination);
      context.createMediaElementSource(music).connect(gain);
      music.volume = 1;
      volume();
    } catch {
      gain = null;
      volume();
    }
  }
  if (context?.state === "suspended") context.resume().catch(() => {});
}

function volume(startFade = false) {
  const level = getConfig().audio.musicVolume / 100;
  if (!gain) { music.volume = level; return; }
  const param = gain.gain, t = context.currentTime;
  const from = startFade || fadeRequested ? 0 : param.value;
  if (startFade) fadeEnd = t + 2;
  param.cancelScheduledValues(t);
  param.setValueAtTime(from, t);
  if (!fadeRequested) param.linearRampToValueAtTime(level, Math.max(t + .04, fadeEnd));
}

export function chime(hz) {
  if (!getConfig().audio.crystalSound || context?.state !== "running") return;
  const time = context.currentTime;
  for (const ratio of [1, 2.71, 4.17]) {
    const tone = context.createOscillator(), level = context.createGain();
    tone.frequency.value = hz * ratio;
    level.gain.setValueAtTime(0, time);
    level.gain.linearRampToValueAtTime(.075 / ratio, time + .009);
    level.gain.exponentialRampToValueAtTime(.0001, time + 1.3 / ratio);
    tone.connect(level).connect(context.destination);
    tone.start(time);
    tone.stop(time + 1.4 / ratio);
  }
}

function loadTrack() {
  fadeRequested = false;
  fadeEnd = 0;
  music.pause();
  if (selected) music.src = asset(selected).url;
  else music.removeAttribute("src");
  music.load();
}

function playbackError() {
  fadeRequested = false;
  ui.toast("音乐未能播放，可在「定制」中点击播放或更换文件");
}

function play(fade = false) {
  if (!selected || importing) return;
  unlock();
  fadeRequested = fade;
  fadeEnd = 0;
  volume();
  music.play().catch(e => {
    if (e.name !== "AbortError") playbackError();
  });
}

export function initAudio() {
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
  window.addEventListener("click", unlock, true);
  let previousVolume;
  function sync({ audio }) {
    music.loop = audio.musicLoop;
    if (previousVolume !== audio.musicVolume) {
      previousVolume = audio.musicVolume;
      volume();
    }
    if (selected === audio.customMusic) return;
    selected = audio.customMusic;
    loadTrack();
  }
  sync(getConfig());
  subscribe(sync);
  music.addEventListener("playing", () => {
    if (!fadeRequested) return;
    fadeRequested = false;
    volume(true);
  });
  music.addEventListener("error", () => {
    if (!importing && selected) playbackError();
  });
  // 在第二次确认的用户操作中解锁媒体，真正的淡入从第一帧星光开始。
  bus.on("gift:prepare", () => {
    if (!selected) return;
    unlock();
    if (!gain) return;
    fadeRequested = true;
    volume();
    music.play().catch(() => {});
    music.pause();
  });
  bus.on("gift:open", () => {
    if (!selected) return;
    music.currentTime = 0;
    play(true);
  });
}

// 用同一播放器试读新文件，无法解码时保留旧草稿。
export async function importMusic(file) {
  if (!file || importing) return;
  importing = URL.createObjectURL(file);
  unlock();
  const lastTime = music.currentTime, resume = !music.paused;
  music.pause();
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(fail, 15000);
      function cleanup() {
        clearTimeout(timer);
        music.removeEventListener("canplay", ready);
        music.removeEventListener("error", fail);
      }
      function ready() { cleanup(); resolve(); }
      function fail() { cleanup(); reject(); }
      music.addEventListener("canplay", ready);
      music.addEventListener("error", fail);
      music.src = importing;
      music.load();
    });
    addMusic(file);
  } catch {
    loadTrack();
    if (selected) music.currentTime = lastTime;
    ui.toast("音频无法播放，请选择 MP3、WAV 或 M4A 文件");
    if (!resume) return;
  } finally {
    URL.revokeObjectURL(importing);
    importing = null;
  }
  play();
}

export function playMusic() {
  if (music.paused) play();
  else music.pause();
}
