// 浏览器本地组装 ZIP。所有条目都来自明确列出的程序文件和本次选中的素材。
const program = [
  "app.js","arrival.js","audio.js","config.js","customizer.css","customizer.js","festive-tree.js","finale.js",
  "gesture-learn.js","gift-art.js","gift-effects.js","gift.css","gift.js","hand-model.mjs","hand-tracker.mjs",
  "hand-worker.js","hand_landmarker.task","main.js","photo-picker.mjs","photo-worker.js","photo-resize.mjs",
  "sky.js","store.js","styles.css","tree-cloud.js","LICENSE","NOTICE.md","start.bat","server.js","publish.cjs",
  "vendor/mediapipe/vision_bundle.mjs","vendor/three/OrbitControls.js","vendor/three/RoomEnvironment.js",
  "vendor/three/three.module.js","vendor/mediapipe/wasm/vision_wasm_internal.js",
  "vendor/mediapipe/wasm/vision_wasm_internal.wasm","vendor/mediapipe/wasm/vision_wasm_nosimd_internal.js",
  "vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm"
];
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  for (let k=0;k<8;k++) i=(i>>>1)^((i&1)?0xedb88320:0);
  return i;
});
async function crc32(blob) {
  let sum=0xffffffff;
  const reader=blob.stream().getReader();
  for (;;) {
    const {value,done}=await reader.read();
    if (done) return (sum^0xffffffff)>>>0;
    for (const byte of value) sum=(sum>>>8)^crcTable[(sum^byte)&255];
  }
}
// ZIP STORE 无需二次压缩 JPEG、WebP 和音乐，逐文件读取校验值。
async function zip(files) {
  const parts=[],directory=[];
  let offset=0;
  for (const [name,blob] of files) {
    const path=new TextEncoder().encode("Christmas/"+name);
    if (offset+blob.size>0xf0000000) throw Error("文件过大，请减小音乐或图片体积。");
    const head=new DataView(new ArrayBuffer(30));
    head.setUint32(0,0x04034b50,true);
    head.setUint16(4,20,true);
    head.setUint16(6,0x800,true);
    head.setUint16(12,0x21,true);
    head.setUint32(14,await crc32(blob),true);
    head.setUint32(18,blob.size,true);
    head.setUint32(22,blob.size,true);
    head.setUint16(26,path.length,true);
    const record=new DataView(new ArrayBuffer(46));
    record.setUint32(0,0x02014b50,true);
    record.setUint16(4,20,true);
    new Uint8Array(record.buffer).set(new Uint8Array(head.buffer,4),6);
    record.setUint32(42,offset,true);
    parts.push(head,path,blob);
    directory.push(record,path);
    offset+=30+path.length+blob.size;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.size,true);
  end.setUint16(10,files.size,true);
  end.setUint32(12,directory.reduce((size,part)=>size+part.byteLength,0),true);
  end.setUint32(16,offset,true);
  return new Blob([...parts,...directory,end],{type:"application/zip"});
}

export async function exportCard(bundle,files) {
  for (const name of [...program,"index.html"]) {
    const r=await fetch("./"+name);
    if (!r.ok) throw Error("读取程序文件失败："+name);
    if (name==="index.html") {
      files.set(name,new Blob([(await r.text()).replace("<head>",'<head><meta name="packed-card" content="yes">')]));
    } else files.set(name,await r.blob());
  }
  files.set("package.json",new Blob([JSON.stringify({name:"christmas-gift",private:true,id:crypto.randomUUID()})]));
  files.set("card.json",new Blob([JSON.stringify(bundle)]));
  files.set("README.txt",new Blob(["请完整解压，安装 Node.js 18 或以上版本。在 Windows 双击 start.bat，其他系统运行 node server.js 后打开终端内地址。此包包含私人贺卡和素材，请勿公开上传。"]));
  const download=document.createElement("a");
  download.href=URL.createObjectURL(await zip(files));
  download.download="Christmas-Gift.zip";
  download.click();
  setTimeout(()=>URL.revokeObjectURL(download.href),60000);
}
