// 分享密钥放在 URL 片段，服务器只接收墙号和密文。
import { asset, getConfig, previewUrl } from "./config.js";
import { sharedModel } from "./gesture-learn.js";

const publishedOrigin = "https://dudau5534-ai.github.io/starlit-tree-wishes";
const gh = { owner: "dudau5534-ai", repo: "starlit-tree-wishes", label: "xmas-wish" };
const githubIssues = `https://api.github.com/repos/${gh.owner}/${gh.repo}/issues`;
const local = location.hostname === "127.0.0.1";
const fragment = new URLSearchParams(location.hash.slice(1));
const packed = !!document.querySelector('meta[name="packed-card"]');
let card = fragment.get("card");
const keySlot = "tree-wall-key-v1";
const encoder = new TextEncoder(), decoder = new TextDecoder();
const $ = id => document.getElementById(id);
const hex = bytes => Array.from(bytes,n=>n.toString(16).padStart(2,"0")).join("");
let channel;
async function connect() {
  if (channel) return channel;
  let secret = card || (local && localStorage.getItem(keySlot));
  if (!secret && local) {
    secret = hex(crypto.getRandomValues(new Uint8Array(32)));
    localStorage.setItem(keySlot,secret);
  }
  if (!secret || !/^[a-f0-9]{64}$/.test(secret)) throw Error("请使用完整的专属链接打开贺卡。");
  const raw = Uint8Array.from(secret.match(/../g),n=>parseInt(n,16));
  const key = await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
  const board = hex(new Uint8Array(await crypto.subtle.digest("SHA-256",raw)));
  channel = {key,board,link:publishedOrigin+"/#card="+secret};
  return channel;
}
function collectWishes(board, issues) {
  const prefix=gh.label+":"+board+":";
  const seen=new Set(), items=[];
  for (const issue of issues) {
    if (issue.pull_request) continue;
    const title=typeof issue.title==="string"?issue.title:"";
    if (!title.startsWith(prefix)) continue;
    const token=title.slice(prefix.length);
    if (!/^[a-f0-9-]{36}$/.test(token) || seen.has(token)) continue;
    seen.add(token);
    items.push({id:issue.number,token,message:(issue.body||"").trim(),created:Date.parse(issue.created_at)});
  }
  items.sort((a,b)=>b.created-a.created);
  return {items,more:false};
}
async function fetchIssuesFromApi() {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),6000);
  try {
    const response=await fetch(githubIssues+"?state=open&per_page=100",{
      headers:{"Accept":"application/vnd.github+json"},cache:"no-store",signal:controller.signal
    });
    if (!response.ok) throw Error("GitHub "+response.status);
    const issues=await response.json();
    if (!Array.isArray(issues)) throw Error("GitHub 返回格式无效");
    return issues;
  } finally { clearTimeout(timer); }
}
async function fetchWishes(board) {
  let issues=null, source="api";
  // 本机发送端优先走带 GitHub 登录的本机服务，避免浏览器匿名接口限流。
  if (local && !card && !packed) {
    const response=await fetch("/api/tree/wishes",{
      cache:"no-store",headers:{"X-Tree-Board":board}
    }).catch(()=>null);
    if (response?.ok) {
      const data=await response.json().catch(()=>null);
      if (Array.isArray(data)) { issues=data; source="local"; }
    }
  }
  // 不按标签筛选：收件人没有仓库权限时可能无法给 Issue 加标签，用标题前缀识别更可靠。
  if (!Array.isArray(issues)) {
    try { issues=await fetchIssuesFromApi(); source="api"; } catch {}
  }
  // 匿名 GitHub 接口按 IP 限流（每小时 60 次），失败时改用 Pages 上的公开快照。
  if (!Array.isArray(issues)) {
    const response=await fetch(new URL("data/wishes.json",location.href),{cache:"no-store"}).catch(()=>null);
    if (response?.ok) {
      const data=await response.json().catch(()=>null);
      if (Array.isArray(data)) { issues=data; source="snapshot"; }
    }
  }
  if (!Array.isArray(issues)) throw Error("心愿列表读取失败，请稍后刷新。");
  return {...collectWishes(board,issues),source};
}
async function request(file,method="GET",body) {
  const {board} = await connect();
  if (file.startsWith("wishes")) {
    if (method==="GET") return Response.json(await fetchWishes(board));
    if (method==="POST" && local && !card && !packed) {
      const res=await fetch("/api/tree/wishes",{method:"POST",body,cache:"no-store",
        headers:{"X-Tree-Board":board,"Content-Type":"application/json"}});
      if (!res.ok) {
        let detail=""; try { detail=(await res.json()).error||""; } catch {}
        if (res.status===429) throw Error(detail||"许愿太频繁，请稍后重试。");
        throw Error(detail||"未能保存，文字已保留，请重试。");
      }
      return res;
    }
    throw Error("请通过 GitHub 提交心愿。");
  }
  // 收件端从 GitHub Pages 读取已加密的贺卡和素材。
  if (method==="GET" && !local && !packed) {
    const res=await fetch(new URL(`data/${board}/${file}`,location.href),{cache:"no-store"});
    if (!res.ok || res.headers.get("Content-Type")?.includes("text/html"))
      throw Error("未能读取贺卡，可能仍在部署，请稍后重试。");
    return res;
  }
  const r = await fetch("/api/tree/"+file,{method,body,cache:"no-store",headers:{"X-Tree-Board":board}});
  if (!r.ok || r.headers.get("Content-Type")?.includes("text/html")) {
    let detail=""; try { detail=(await r.json()).error||""; } catch {}
    if (r.status===429) throw Error(detail||"许愿太频繁，请稍后重试。");
    if (r.status===413) throw Error(detail||"单个文件过大，请选择小于 80 MB 的文件。");
    if (r.status===403) throw Error(detail||"源站拒绝访问（403）。");
    throw Error(detail||"未能连接心愿墙，请检查网络后重试。");
  }
  return r;
}
async function seal(name,data) {
  const {key} = await connect();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(name)},key,data);
  return new Blob([iv,cipher]);
}
async function unseal(name,bytes) {
  const {key} = await connect();
  return crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:encoder.encode(name)},key,bytes.slice(12));
}
async function download(name) {
  return unseal(name,await (await request(name)).arrayBuffer());
}
function dataUrl(blob) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=reject;
    reader.readAsDataURL(blob);
  });
}
function wishBytes(message) {
  const raw=(message||"").trim();
  try { return Uint8Array.from(atob(raw),c=>c.charCodeAt(0)); }
  catch {
    // 兼容 Issue 正文末尾被带入多余字符的旧记录，只取开头的 base64 段。
    const b64=(raw.match(/^[A-Za-z0-9+/=]+/)||[""])[0];
    return Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  }
}

export async function readSharedCard() {
  if (!card && !packed) return null;
  const data = packed ? await (await fetch("./card.json")).json() : JSON.parse(decoder.decode(await download("card")));
  if (packed) card=data.wallKey;
  for (const rec of data.media) {
    const file = rec.id+"-"+rec.kind;
    rec.download = async () => new Blob([packed ? await (await fetch("./media/"+file)).arrayBuffer() : await download(file)],{type:rec.type});
    if (rec.kind==="photo") {
      rec.preview = await (await fetch(rec.preview)).blob();
    } else {
      rec.name="贺卡音乐";
      rec.file=await rec.download().catch(()=>null);
    }
  }
  data.media=data.media.filter(rec=>rec.kind==="photo" || rec.file);
  if (!data.media.some(rec=>rec.kind==="music")) data.config.audio.customMusic="";
  return data;
}
let wallReady;
async function prepareWall() {
  if (!local || card || packed) return;
  wallReady ??= Promise.resolve();
  await wallReady;
}

async function publish(status, offline=false) {
  const files = new Map();
  const config = getConfig();
  const dedication = $("dedication-name").textContent;
  const items = [...config.photos,config.audio.customMusic].filter(Boolean).map(asset);
  status.textContent = "正在准备贺卡和手势模型…";
  const model = await sharedModel();
  if (!offline) await prepareWall();
  const media = [];
  for (const rec of items) {
    status.textContent = (offline ? "正在整理素材 " : "正在加密上传素材 ")+(media.length+1)+" / "+items.length;
    if (!offline && rec.file.size > 80*1024*1024-28) throw Error("单个文件过大，请选择小于 80 MB 的文件。");
    const {id,kind,file} = rec, name = id+"-"+kind;
    let preview;
    if (kind==="photo") {
      await previewUrl(id);
      if (!rec.preview) throw Error("图片预览不可用，请重新导入。");
      preview=await dataUrl(rec.preview);
    }
    if (offline) files.set("media/"+name,file);
    else await request(name,"PUT",await seal(name,await file.arrayBuffer()));
    media.push({id,kind,type:file.type,preview});
  }
  const bundle = {config,dedication,model,media};
  if (offline) {
    const {exportCard}=await import("./offline.js");
    if (localStorage.getItem("tree-link-v1")) bundle.wallKey=localStorage.getItem(keySlot);
    await exportCard(bundle,files);
    status.textContent="已生成离线包，内含私人素材。完整解压后双击 start.bat。";
    return;
  }
  const {link} = await connect();
  await request("card","PUT",await seal("card",encoder.encode(JSON.stringify(bundle))));
  await download("card");
  localStorage.setItem("tree-link-v1",link);
  status.textContent = model ? "已发布，含训练模型。链接生效可能需要约一分钟。" : "已发布。未找到可用模型，使用内置识别。链接生效可能需要约一分钟。";
  return link;
}

export function initSharing() {
  const panel=$("tree-share");
  if (!local || card || packed) { panel.remove(); return; }
  const status=$("publish-status"), button=$("publish-card"), link=$("share-url"), copy=$("copy-card");
  function show(value) {
    if (!value) return;
    link.value=value;
    link.hidden=copy.hidden=false;
    button.textContent="更新原链接";
  }
  try {
    const saved=localStorage.getItem("tree-link-v1");
    if (saved?.startsWith(publishedOrigin)) show(saved);
  } catch {}
  const offline=$("pack-card");
  offline.onclick=async()=>{
    button.disabled=offline.disabled=true;
    try { await publish(status,true); }
    catch(error) { status.textContent="导出失败。"+error.message; }
    finally { button.disabled=offline.disabled=false; }
  };
  button.onclick=async()=>{
    button.disabled=offline.disabled=true;
    try { show(await publish(status)); }
    catch(error){ status.textContent="未发布。"+error.message; }
    finally { button.disabled=offline.disabled=false; }
  };
  copy.onclick=async()=>{
    link.select();
    try { await navigator.clipboard.writeText(link.value); status.textContent="已复制专属链接，转发后对方也能查看。"; }
    catch { status.textContent="链接已选中，请按 Ctrl+C 复制。"; }
  };
}

export function initWall(onQuote) {
  const wall=$("wish-wall"), input=$("wish-input"), status=$("wall-status"), list=$("wish-list");
  const submit=$("wish-submit"), more=$("wish-more");
  const recipientWish = !(local && !card && !packed);
  const note=$("wish-note");
  if (note && recipientWish) {
    note.hidden=false;
    note.textContent="提交许愿会打开 GitHub 页面，需要登录 GitHub 账号；请直接提交预填的议题，不要修改标题和正文，然后回到这里刷新。";
  }
  let before, current, turn=0;
  // 发送端遇到网络错误时，按墙号暂存未发出的心愿和去重编号。
  // 只有再次点「许愿」才重试，云端确认后清理本机草稿。
  let draftKey;
  if (local && !packed && !card) {
    let stored;
    try { stored=localStorage.getItem(keySlot); } catch {}
    if (stored) {
      draftKey="wish-pending-"+stored;
      try {
        const pending=JSON.parse(localStorage.getItem(draftKey));
        if (pending?.text) {
          input.value=pending.text;
          current=pending.token;
          $("wish-count").textContent=input.value.length+" / 120";
        }
      } catch {}
    }
  }
  async function refresh(append=false) {
    if ((!local || packed) && !card) {
      status.textContent="请通过完整的专属链接进入心愿墙。";
      submit.disabled=true;
      return;
    }
    const run=++turn;
    more.disabled=true;
    try {
      await prepareWall();
      const result=await (await request("wishes"+(append?"?before="+before:""))).json();
      const entries=(await Promise.all(result.items.map(async item=>{
        try {
          const bytes=wishBytes(item.message);
          const text=decoder.decode(await unseal("wish-"+item.token,bytes));
          const el=document.createElement("li"), time=document.createElement("time");
          time.textContent=new Date(item.created).toLocaleString("zh-CN",{dateStyle:"medium",timeStyle:"short"});
          el.append(text,time);
          return el;
        } catch { return null; }
      }))).filter(Boolean);
      if (run!==turn) return;
      if (!append) list.replaceChildren();
      list.append(...entries);
      before=result.items.at(-1)?.id;
      more.hidden=!result.more;
      $("wish-empty").hidden=!!list.children.length;
      if (result.source==="snapshot") status.textContent="当前网络受限，显示的是稍早的心愿快照；新提交的可能要等一分钟。";
    } catch { if (turn===run) status.textContent="心愿列表读取失败，请稍后刷新。"; }
    finally { if (turn===run) more.disabled=false; }
  }
  input.oninput=()=>{ $("wish-count").textContent=input.value.length+" / 120"; current=null; };
  $("wish-form").onsubmit=async event=>{
    event.preventDefault();
    if ((!local || packed) && !card) return;
    const text=input.value.trim();
    if (!text || submit.disabled) { input.focus(); return; }
    submit.disabled=input.disabled=true;
    status.textContent=recipientWish ? "正在打开 GitHub 许愿页…" : "正在保存…";
    let wishWindow=null;
    try {
      const token=current ??= crypto.randomUUID();
      if (recipientWish) wishWindow=window.open("about:blank","_blank");
      if (local && !packed && !card) {
        await connect();
        draftKey="wish-pending-"+localStorage.getItem(keySlot);
        try { localStorage.setItem(draftKey,JSON.stringify({token,text})); } catch {}
      }
      await prepareWall();
      const message=(await dataUrl(await seal("wish-"+token,encoder.encode(text)))).split(",")[1];
      if (recipientWish) {
        const {board}=await connect();
        const title=`${gh.label}:${board}:${token}`;
        const url=`https://github.com/${gh.owner}/${gh.repo}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(message)}`;
        if (wishWindow) {
          wishWindow.location.href=url;
          input.value=""; input.oninput();
          status.textContent="已打开 GitHub 许愿页，直接提交预填议题后回来点「刷新」。";
        } else {
          status.replaceChildren("未能自动打开弹窗，请");
          const link=document.createElement("a");
          link.href=url; link.target="_blank"; link.rel="noopener";
          link.textContent="点这里打开 GitHub 许愿页";
          status.append(link,"，提交后回来刷新。");
        }
        return;
      }
      const res=await (await request("wishes","POST",JSON.stringify({token,message}))).json();
      if (!res.saved) throw Error();
      if (draftKey) { try { localStorage.removeItem(draftKey); } catch {} }
      input.value=""; input.oninput();
      status.textContent="心愿已在线保存";
      await refresh();
      list.scrollTop=0;
    } catch (error) {
      wishWindow?.close();
      const raw=error?.message||"";
      status.textContent=/failed to fetch|networkerror|load failed/i.test(raw)||!raw
        ? "未能保存，文字已保留，请重试。" : raw;
    }
    finally { submit.disabled=input.disabled=false; }
  };
  more.onclick=()=>refresh(true);
  $("wish-refresh").onclick=()=>{status.textContent="";refresh();};
  $("wall-close").onclick=()=>wall.close();
  $("wish-random").onclick=()=>{wall.close();onQuote();};
  wall.onclick=e=>{if(e.target===wall)wall.close();};
  return () => {
    wall.showModal();
    status.textContent=current ? "上次心愿尚未确认保存，请重新提交。" : "";
    refresh();
  };
}
