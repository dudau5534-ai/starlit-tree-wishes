import { getConfig, updateConfig, subscribe, scenes, palettes, limits, asset, addFiles,
  resetConfig, photoLimit, thumbnail, replayAnimation } from "./config.js";
import { music, importMusic, playMusic } from "./audio.js";
import { bus, ui } from "./store.js";

const $ = id => document.getElementById(id);
const panel = $("customizer");
const icon = d => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const cross = icon("M6 6l12 12M6 18L18 6");
const upload = icon("M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5");
const toggle = (key, name) => `<label class="switch">${name}<input type="checkbox" role="switch" data-path="audio.${key}"></label>`;
const range = (key, name) => `<label class="tune">${name}<input type="range" min="0" max="${limits[key]}" step="0.01" data-path="setting.${key}"><output></output></label>`;

function markup() {
  return `
  <header><h2>${$("customize-btn").querySelector("svg").outerHTML}定制贺卡</h2>
    <small id="draft-status">本地自动保存</small>
    <button id="custom-close" aria-label="关闭定制面板">${cross}</button>
  </header>
  <div class="settings-scroll">
    <section id="tree-share">
      <h3>分享贺卡</h3>
      <p>包含题字、定制设置、照片、音乐及手势模型。拿到完整链接的人均可查看；许愿会打开 GitHub 页面，需要登录 GitHub 账号。请只分享有权使用的素材。</p>
      <button id="publish-card">生成专属链接</button>
      <button id="pack-card">导出离线包</button>
      <input id="share-url" readonly hidden aria-label="专属链接">
      <button hidden id="copy-card">复制链接</button>
      <p id="publish-status" role="status"></p>
    </section>
    <fieldset><legend>场景选择</legend>
      <div class="scene-options">${scenes.map((name,i) => `
        <label><input type="radio" name="scene" data-path="scene" value="${name}">
          <span class="scene-art art-${i}"><i></i><b>${name}</b></span>
        </label>`).join("")}</div>
    </fieldset>
    <fieldset><legend>主题配色</legend>
      <div class="color-options">${Object.entries(palettes).map(([name, [color]]) => `
        <label style="--swatch:${color}"><input type="radio" name="palette" data-path="colorScheme" value="${name}">
          <i></i>${name}</label>`).join("")}</div>
    </fieldset>
    <div class="switches">
      ${toggle("autoColor", "自动换色")}
      ${toggle("countdownReplay", "倒计时重播")}
      ${toggle("crystalSound", "水晶音效")}
      ${toggle("giftSound", "开场音效")}
    </div>
    <fieldset class="music-controls"><legend>背景音乐</legend>
      <div class="music-options">
      <button id="music-import">${icon("M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3h3M20 16a3 3 0 1 1-3-3h3")}<span>导入音乐</span></button>
      <input id="music-input" type="file" accept="audio/*,.mp3,.wav,.m4a" hidden>
      ${toggle("musicLoop", "循环播放")}
      </div>
      <div id="track" hidden><span id="track-name"></span><button id="music-play">播放</button><button id="music-remove" aria-label="移除音乐">${cross}</button></div>
      <label class="tune">音乐音量<input type="range" min="0" max="100" step="1" data-path="audio.musicVolume"><output></output></label>
      <small>仅保存在本机，拆开礼盒时音乐会渐渐响起。</small>
    </fieldset>
    <fieldset><legend>祝福文字</legend>
      <label class="copy-field">主祝福<input type="text" data-path="text.main" maxlength="48" placeholder="输入主祝福"></label>
      <label class="copy-field">副标题<input type="text" data-path="text.sub" maxlength="64" placeholder="写下想说的话（选填）"></label>
    </fieldset>
    <fieldset><legend>画面调节</legend>
      ${range("glow","辉光强度")}${range("rotateSpeed","旋转速度")}${range("snow","飘雪氛围")}
    </fieldset>
    <section class="wall"><h3>悬浮照片墙 <small id="wall-count"></small><button id="clear-wall">清空</button></h3>
      <div id="thumbnails"></div>
      <button id="wall-add">${upload} 上传照片</button>
      <input id="wall-input" type="file" accept="image/*" multiple hidden>
    </section>
  </div>
  <footer>
    <button id="custom-reset" title="保留照片和音乐，恢复默认设置">恢复默认</button>
    <button id="replay">${icon("M3 11a9 9 0 1 1 2 7M3 4v7h7")}重播开场</button>
  </footer>`;
}

export function setCustomizer(open) {
  if (open === !panel.inert) return;
  panel.inert = !open;
  if (open) renderThumbnails();
  $("experience").classList.toggle("is-customizing", open);
  $("customize-btn").setAttribute("aria-expanded", String(open));
  $(open ? "custom-close" : "customize-btn").focus({ preventScroll: true });
}

function renderThumbnails() {
  $("thumbnails").replaceChildren(...getConfig().photos.map((id, index) => {
    const button = document.createElement("button");
    const img = thumbnail(id, index);
    button.title = "删除" + img.alt;
    button.setAttribute("aria-label", button.title);
    button.innerHTML = cross;
    button.prepend(img);
    button.onclick = () => updateConfig("photos", getConfig().photos.filter(p => p !== id));
    return button;
  }));
}

export function initCustomizer() {
  panel.innerHTML = markup();
  const inputs = [...panel.querySelectorAll("[data-path]")];
  let lastPhotos, activeTheme;
  function render(config) {
    for (const el of inputs) {
      if (el.name === "palette" && config.audio.autoColor && activeTheme) {
        el.checked = el.value === activeTheme;
        continue;
      }
      const value = el.dataset.path.split(".").reduce((obj, key) => obj[key], config);
      if (el.type === "radio") el.checked = value === el.value;
      else if (el.type === "checkbox") el.checked = value;
      else if (el.type === "range") {
        el.value = value;
        el.style.setProperty("--pct", (100 * value / el.max) + "%");
        el.nextElementSibling.value = el.dataset.path === "audio.musicVolume" ? value + "%" : value.toFixed(2);
      } else if (el.value !== value) el.value = value;
    }
    $("track").hidden = !config.audio.customMusic;
    $("track-name").title = $("track-name").textContent = asset(config.audio.customMusic)?.name || "";
    $("music-import").lastElementChild.textContent = config.audio.customMusic ? "更换音乐" : "导入音乐";
    if (lastPhotos === config.photos) return;
    lastPhotos = config.photos;
    $("wall-count").textContent = `${lastPhotos.length} / ${photoLimit}`;
    $("clear-wall").disabled = !lastPhotos.length;
    $("wall-add").disabled = lastPhotos.length >= photoLimit;
    if (!panel.inert) renderThumbnails();
    else $("thumbnails").replaceChildren();
  }
  for (const input of inputs) {
    // 当前已选中的色块也能用于停止自动轮换。
    input.addEventListener(input.type === "radio" ? "click" : "input", () => {
      updateConfig(input.dataset.path, input.type === "checkbox" ? input.checked : input.value);
    });
  }
  subscribe(render);
  render(getConfig());
  bus.on("draft:status", ok => {
    $("draft-status").textContent = ok ? "已保存到本机" : "保存失败 · 仅本次有效";
  });
  bus.on("theme:active", name => {
    activeTheme = name;
    for (const el of panel.querySelectorAll("[name=palette]")) el.checked = el.value === name;
  });
  $("custom-close").onclick = () => setCustomizer(false);
  $("custom-reset").onclick = () => { resetConfig(); ui.toast("已恢复默认设置，保留照片和音乐"); };
  $("replay").onclick = replayAnimation;
  $("clear-wall").onclick = () => updateConfig("photos", []);
  $("music-play").onclick = playMusic;
  music.onplay = () => { $("music-play").textContent = "暂停"; };
  music.onpause = () => { $("music-play").textContent = "播放"; };
  $("music-remove").onclick = () => updateConfig("audio.customMusic", "");
  $("music-import").onclick = () => $("music-input").click();
  $("music-input").onchange = async e => {
    const file = e.target.files[0];
    e.target.value = "";
    const buttons = [$("music-import"), $("music-play"), $("music-remove")];
    buttons.forEach(button => button.disabled = true);
    try { await importMusic(file); }
    finally { buttons.forEach(button => button.disabled = false); }
  };
  $("wall-add").onclick = () => $("wall-input").click();
  $("wall-input").onchange = e => { addFiles(e.target.files); e.target.value = ""; };
  panel.ondragover = e => e.preventDefault();
  panel.ondrop = e => { e.preventDefault(); addFiles(e.dataTransfer.files); };
}
