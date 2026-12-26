import { bus } from "./store.js";
import { artwork } from "./gift-art.js";
import { night, createFoley } from "./gift-effects.js";

const ornaments = `<svg viewBox="0 0 240 360" preserveAspectRatio="xMidYMin meet" fill="currentColor">
  <path d="M20 0v145M91 0v272M159 0v100M213 0v205" fill="none" stroke="currentColor" opacity=".42"/>
  <path d="M20 124Q22 144 32 145Q22 146 20 166Q18 146 8 145Q18 144 20 124M159 74Q161 98 174 100Q161 102 159 126Q157 102 144 100Q157 98 159 74"/>
  <path d="M91 250l7 16 18 2-13 12 4 18-16-9-16 9 4-18-13-12 18-2z" fill="#eeb45c" stroke="#ffe9b4" stroke-width="2"/>
  <path d="M91 251v28l-16 18 4-17zM91 279l25-11-18-2z" fill="#ffedbb"/>
  <circle cx="213" cy="208" r="12" fill="none" stroke="currentColor" stroke-width="2"/>
  <circle cx="213" cy="208" r="5"/><circle cx="91" cy="216" r="4"/><circle cx="20" cy="110" r="3"/>
</svg>`;

const rounds = [
  { title:"噜噜送来了一个礼物，你选择", labels:["说谢谢并收下","给他一脚再收下"], valid:1 },
  { title:"圣诞礼物需要打开，你选择", labels:["轻轻拆开","给它一拳锤开"], valid:1 }
];

// 从可用区域挑一个靠近原位置、远离指针的落点。窄屏优先保证真按钮可以点。
function escapePoint(current, obstacles, x, y) {
  const {width:w, height:h} = current;
  const maxX = innerWidth-w-8, maxY = innerHeight-h-8;
  let best = -Infinity, point;
  for (let i=0;i<96;i++) {
    const left = 8 + Math.random()*(maxX-8);
    const top = i<32 ? (i%2 ? maxY : 8) : 8 + Math.random()*(maxY-8);
    const dx = Math.max(0, left-x,x-left-w), dy = Math.max(0,top-y,y-top-h);
    const distance = Math.hypot(left-current.left,top-current.top);
    let score = Math.min(90,Math.hypot(dx,dy))*4 - Math.abs(distance-200)*.35;
    if (dx===0 && dy===0) score -= 1700;
    for (const [rect, cost] of obstacles) {
      if (left<rect.right+6 && left+w>rect.left-6 && top<rect.bottom+6 && top+h>rect.top-6) score -= cost;
    }
    if (score>best) { best=score; point={left,top}; }
  }
  return point;
}

export async function deliverGift(stage, open) {
  stage.innerHTML = `
    <canvas class="gift-woods" aria-hidden="true"></canvas>
    <div class="gift-sky" aria-hidden="true">${ornaments}${ornaments}</div>
    <canvas class="gift-snow" aria-hidden="true"></canvas>
    <div class="gift-actions">
      <a href="?customize=1">定制贺卡</a>
      <button type="button" aria-label="开场音效" title="开场音效" aria-pressed="true">
        <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="1.7">
          <path d="M3 9h4l5-5v16l-5-5H3Z"/><path class="sound-on" d="M16 8q4 4 0 8M19 5q7 7 0 14"/><path class="sound-off" d="m16 9 6 6m0-6-6 6"/>
        </svg>
      </button>
    </div>
    <div class="gift-scene">
      <div class="gift-actor">
        ${artwork}
        <div class="gift-bubble" role="status"></div>
      </div>
      <div class="gift-question" inert>
        <div class="gift-title">A Christmas Wish</div>
        <h1 aria-live="polite"></h1>
        <div class="gift-options">
          <div><button type="button"><b>A</b><span></span></button></div>
          <div><button type="button"><b>B</b><span></span></button></div>
        </div>
      </div>
    </div>`;

  const find = selector => stage.querySelector(selector);
  const scene = find(".gift-scene"), actor = find(".gift-actor");
  const question = find(".gift-question"), bubble = find(".gift-bubble");
  const choices = [...stage.querySelectorAll(".gift-options button")];
  const controller = new AbortController(), { signal } = controller;
  // 在当前页面打开定制面板，避免页面跳转让浏览器退出全屏。
  find(".gift-actions a").addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    controller.abort();
    stage.replaceChildren();
    stage.remove();
    open(true);
  }, {signal});
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const {sparks, flash} = night(stage,reduced,signal);
  const {cue, chase, begin} = createFoley(find(".gift-actions button"),signal);
  const ease = "cubic-bezier(.22,.7,.25,1)";
  // 问答按顺序播放，切到定制面板时取消待执行的下一段动画。
  let stepTimer;
  signal.addEventListener("abort", () => clearTimeout(stepTimer), {once:true});
  const wait = ms => new Promise(resolve => {
    stepTimer = setTimeout(resolve, reduced ? ms*.16 : ms);
  });
  function play(node, keys, ms, extra={}) {
    if (typeof node==="string") node=find(node);
    return node.animate(keys,{easing:ease,fill:"forwards",...extra,duration:reduced ? 1 : ms});
  }
  function move(node, transform, ms, extra) {
    return play(node,{transform},ms,extra);
  }
  function say(text, ms=1350) {
    bubble.textContent = text;
    bubble.getAnimations().forEach(a=>a.cancel());
    bubble.animate({opacity:[0,1,1,0],transform:["scale(.8)","scale(1)","scale(1)","scale(.94)"],offset:[0,.12,.86,1]},
      {duration:reduced ? 380 : ms});
  }
  function burst(x,y,count) {
    const r=actor.getBoundingClientRect();
    sparks(r.left+r.width*x/400,r.top+r.height*y/420,count);
  }

  let round=0, ready=false, attempts=0, fleeing, lastEscape=0, trailTime=0;
  function prepare() {
    fleeing?.getAnimations().forEach(a=>a.cancel());
    const {title,labels,valid} = rounds[round];
    find("h1").textContent=title+"：";
    choices.forEach((button,i)=>{
      button.querySelector("span").textContent=labels[i];
      button.tabIndex=i===valid ? 0 : -1;
      if (i===valid) button.removeAttribute("aria-disabled");
      else button.setAttribute("aria-disabled","true");
    });
    fleeing=choices[1-valid];
  }
  async function ask() {
    if (signal.aborted) return;
    cue(round ? "second" : "question");
    await play(question,{opacity:[0,1], transform:["translateY(14px)","none"]},370).finished;
    if (signal.aborted) return;
    question.inert=false;
    ready=true;
    if(round) choices[1].focus({preventScroll:true});
  }
  function react() {
    attempts++;
    const bubbleVisible = round ? attempts===3 : attempts<=5 || attempts%3===0;
    chase(round,attempts,bubbleVisible);
    const wiggle=["none","rotate(7deg)","rotate(-6deg)","rotate(3deg)","none"];
    if(round===0) {
      move(".lulu-head",attempts===1 ? ["none","rotate(-10deg)","none"] : wiggle,570,{fill:"none"});
      if(attempts>=2) play(".lulu-drop",{opacity:[0,1,1,0],transform:["translateY(-6px)","translateY(6px)"]},800,{fill:"none"});
      if(attempts===3) move(".lulu-paws",["none","translateY(-9px)","none"],480,{fill:"none"});
      const lines=["？？？","你想干嘛！","礼物还要不要啦？","不许踢噜噜！","你怎么还在追我……"];
      if(bubbleVisible) say(lines[Math.min(4,attempts-1)]);
    } else {
      move(".gift-box",wiggle,390,{fill:"none"});
      move(".gift-bow",["none","scaleY(1.3)","none"],540,{fill:"none"});
      const labels=["轻轻拆开？","你确定？","不可以哦","用点力嘛！","抓不到我～"];
      fleeing.querySelector("span").textContent=labels[(attempts-1)%labels.length];
      if(bubbleVisible) say("这次知道温柔啦？");
    }
  }
  function evade(e,force=false) {
    if(!ready) return;
    const now=performance.now(), x=e.clientX, y=e.clientY;
    if(!force && now-lastEscape<230) return;
    const rect=fleeing.getBoundingClientRect();
    if(!force && (x<rect.left-65 || x>rect.right+65 || y<rect.top-42 || y>rect.bottom+42)) return;
    idleCycles=0;
    lastEscape=now;
    const home=fleeing.parentElement.getBoundingClientRect();
    const target=escapePoint(rect,[
      [choices[rounds[round].valid].parentElement.getBoundingClientRect(),10000],
      [find("h1").getBoundingClientRect(),5000],
      [find(".gift-actions").getBoundingClientRect(),3000],
      [actor.getBoundingClientRect(),1200],
      [find(".gift-title").getBoundingClientRect(),800]
    ],x,y);
    const offset = r => `translate(${r.left-home.left}px,${r.top-home.top}px)`;
    fleeing.getAnimations().forEach(a=>a.cancel());
    move(fleeing,[offset(rect),offset(target)],210,{easing:"cubic-bezier(.17,.82,.3,1)"});
    react();
  }
  window.addEventListener("resize",()=>{
    if(ready) fleeing.getAnimations().forEach(a=>a.cancel());
  },{signal});
  stage.addEventListener("pointermove",e=>{
    if(e.pointerType==="touch") return;
    if(performance.now()-trailTime>36) {
      sparks(e.clientX,e.clientY);
      trailTime=performance.now();
      if(ready && !round && !reduced) {
        find(".lulu-face").style.transform=`translate(${(e.clientX/innerWidth-.5)*9}px,${(e.clientY/innerHeight-.5)*7}px)`;
      }
    }
    evade(e);
  },{signal});
  for (const button of choices) {
    button.onpointerdown=e=>{
      if(button===fleeing) {
        e.preventDefault();
        evade(e,true);
      }
    };
    button.onclick=()=>{
      if(ready && button!==fleeing) choose();
    };
  }

  async function receive() {
    scene.classList.add("thankful");
    find(".lulu-face").style.transform="";
    move(".lulu-head",["none","translateY(9px) rotate(-4deg)","none"],470);
    cue("confirm");
    await wait(495);
    cue("boot");
    play(".gift-boot",{
      opacity:[0,1,1,0],offset:[0,.28,.49,1],
      transform:["translate(280px,-65px) rotate(-25deg)","translate(94px,-30px)","none","translate(240px,50px) rotate(20deg)"]
    },420,{easing:"linear"});
    await wait(195);
    scene.classList.replace("thankful","bonked");
    cue("kick");
    cue("hat");
    burst(274,210,23);
    move(".lulu-head",["none","translateX(-27px) rotate(-17deg) scale(1.08,.85)","rotate(9deg)","rotate(-5deg)","rotate(-9deg)"],670);
    move(".lulu-hat",["none","translate(-41px,-98px) rotate(-40deg)","translate(-80px,-55px) rotate(-52deg)","translate(-125px,40px) rotate(-68deg)"],910);
    play(".lulu-hat",{opacity:[1,1,0]},900);
    await wait(436);
    cue("bubble");
    say("你还真踢呀……",995);
    burst(178,138,10);
    await wait(760);
    cue("slide");
    for (const part of [".lulu",".lulu-paws"]) {
      play(part,{opacity:[1,1,0],transform:["none","translate(-46px,18px) rotate(-7deg)","translate(-255px,170px) rotate(-42deg)"]},545,{easing:"ease-in"});
    }
    await wait(240);
    move(".gift-position",[
      "translateY(-26px) scale(.75)","translateY(10px) scale(1.05,.92)","translateY(-108px) scale(1.68)",
      "translateY(-74px) scale(1.78,1.5)","translateY(-94px) scale(1.63,1.72)","translateY(-86px) scale(1.67)"
    ],820,{easing:"ease-in-out"});
    move(".gift-shadow",["none","translateY(-40px) scale(.83)"],790);
    await wait(478);
    cue("settle");
    await wait(320);
    scene.classList.remove("bonked","busy");
    scene.classList.add("second");
    find(".lulu").style.display="none";
    find(".lulu-paws").style.display="none";
    round=1;
    attempts=0;
    prepare();
    await ask();
  }

  async function unwrap() {
    bus.emit("gift:prepare");
    cue("windup");
    play(".gift-actions",{opacity:[1,0]},420);
    find(".gift-actions").inert=true;
    play(".gift-punch",{
      opacity:[0,1,1,1,0],offset:[0,.23,.45,.65,1],
      transform:["translateY(-150px)","translateY(-62px)","translateY(-92px)","translateY(12px)","translateY(-150px) rotate(-12deg)"]
    },820,{easing:"linear"});
    await wait(524);
    cue("punch");
    cue("release");
    burst(200,155,32);
    move(".gift-box",["none","scale(1.2,.69)","scale(.89,1.14)","rotate(-6deg)","rotate(5deg)","rotate(-2deg)","none"],700);
    await wait(480);
    play(".gift-bow",{opacity:[1,1,0],transform:["none","translate(53px,-42px) rotate(60deg)","translate(150px,65px) rotate(160deg)"]},600);
    play(".gift-light",{opacity:[0,1]},400);
    cue("ribbon");
    await wait(370);
    play(".gift-lid",{opacity:[1,1,0],transform:["none","translate(-34px,-94px) rotate(-26deg)","translate(-146px,-158px) rotate(-68deg)"]},740);
    cue("lid");
    flash(actor);
    burst(200,196,76);
    cue("stars");
    bus.emit("gift:open");
    await wait(290);
    play(actor,{opacity:[1,0],transform:["none","scale(.82)"]},650);
    open();
    await play(stage,{opacity:[1,0]},700,{easing:"ease-out"}).finished;
    controller.abort();
    stage.replaceChildren();
    stage.remove();
  }

  async function choose() {
    ready=false;
    idleCycles=0;
    question.inert=true;
    scene.classList.add("busy");
    bubble.getAnimations().forEach(a=>a.cancel());
    play(question,{opacity:[1,0]},260);
    if(round===0) await receive();
    else await unwrap();
  }

  prepare();
  question.style.opacity="0";
  let idleCycles=0;
  find(".gift-float").addEventListener("animationiteration", e=>{
    if (ready && e.target===e.currentTarget && ++idleCycles%4===0) cue("jingle");
  }, {signal});
  begin(reduced);
  await play(actor,{opacity:[0,1,1,1,1],transform:[
    "translateY(115px) scale(.65)","translateY(45px) scale(.85)","translateY(-17px) scale(1.03)",
    "translateY(7px) scale(1.035,.96)","none"]},1130,{easing:"ease-in-out"}).finished;
  await ask();
}
