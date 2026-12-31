const state=document.getElementById("state"),hint=document.getElementById("hint");
function report(text,detail){state.textContent=text;hint.textContent=detail}
function fail(){report("保存場所を読み取れませんでした","ノートの有無は未確認です。")}
function read(db,store,key){
 return new Promise((resolve,reject)=>{
 const r=db.transaction(store,'readonly').objectStore(store).get(key);
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
 })
}
// 写真やPDFが欠けていても、書いた線は取り出せるようにする。欠けた所には、透明な絵か白紙のPDFを入れる。
const clear=()=>new Blob([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg=="),c=>c.charCodeAt(0))],{type:"image/png"})
function blank(pages){
 const count=Math.max(1,...pages.map(p=>p.num||0)),tall=new Set(pages.filter(p=>p.num&&p.items.some(s=>s.pts?s.pts.some(q=>q[1]>1400):s.y+s.h>1400)).map(p=>p.num))
 let out="%PDF-1.4\n";const at=[],add=text=>{at.push(out.length);out+=at.length+" 0 obj"+text+"endobj\n"}
 add("<</Type/Catalog/Pages 2 0 R>>")
 add("<</Type/Pages/Count "+count+"/Kids["+Array.from({length:count},(_,i)=>i+3+" 0 R").join(" ")+"]>>")
 for(let i=1;i<=count;i++)add("<</Type/Page/Parent 2 0 R/MediaBox[0 0 "+(tall.has(i)?"595 842":"842 595")+"]>>")
 const x=out.length
 return new Blob([out+"xref\n0 "+(at.length+1)+"\n0000000000 65535 f \n"+at.map(v=>String(v).padStart(10,"0")+" 00000 n \n").join("")+"trailer<</Size "+(at.length+1)+"/Root 1 0 R>>\nstartxref\n"+x+"\n%%EOF"],{type:"application/pdf"})
}
function show(db,b){
 const row=document.createElement("section"),label=document.createElement("p"),btn=document.createElement("button")
 label.textContent=b.title+" ｜ "+b.pages.length+"ページ"
 btn.textContent="このノートのバックアップを準備"
 btn.onclick=async()=>{
  btn.disabled=true
  try{
   const {pack}=await import("./backup.js?v=ink50")
   const lost=new Set(),papers=new Set([b.pdf,...(b.more||[]).map(m=>m.id)])
   const file=await pack([b],async id=>{
    const kept=await read(db,"files",id).catch(()=>null)
    if(kept?.size)return kept
    lost.add(id)
    return papers.has(id)?blank(b.pages):clear()
   })
   const a=document.createElement("a")
   a.href=URL.createObjectURL(file);a.download="Sora-recovery.zip";a.textContent="ファイルに保存（.zip）"
   btn.replaceWith(a)
   const msg=document.createElement("p")
   msg.textContent="救出用ZIPには編集データと添付が入ります。haneノートの「設定」の「ZIPから戻す」で開けます。バックアップは暗号化されていません。"+(lost.size?"写真かPDFを"+lost.size+"点読み取れなかったため、そこは空白です。書いた線は全部入っています。":"")
   row.append(msg)
  }catch{btn.textContent="バックアップに失敗しました。再試行";btn.disabled=false}
 }
 row.append(label,btn);document.getElementById('list').append(row)
}
// ノートを勝手に消さないよう端末に頼めているか（頼むのは app.js）。
navigator.storage?.persisted?.().then(ok=>{document.getElementById("kept").textContent=ok?"保存の保護：あり。端末の空きが減っても、ノートは自動では消されません。":"保存の保護：なし。端末の空きが減ると、消されることがあります。一括保存で控えを残してください。"}).catch(()=>{})
try{
 const req=indexedDB.open('sora-notes')
 let absent=false
 req.onupgradeneeded=()=>{absent=true;req.transaction.abort()}
 req.onerror=()=>absent?report("この保存場所にはノート用のデータベースがありません","以前と同じ端末・ブラウザ・プロファイルか確認してください。"):fail()
 req.onblocked=()=>report("接続を待っています","ノートの有無は未確認です。")
 req.onsuccess=()=>{
  const db=req.result
  db.onversionchange=()=>db.close()
  try{
    const r=db.transaction('books','readonly').objectStore('books').openCursor()
    let count=0,errors=0
    r.onerror=fail
    r.onsuccess=()=>{
      const cursor=r.result
      if(!cursor){report("保存済み "+count+"冊",errors?errors+"冊の表示に失敗しました。":count?"必要なノートを1冊ずつ保存できます。":"この保存場所のノート一覧は空です。");return}
      count++
      try{show(db,cursor.value)}catch{errors++}
      cursor.continue()
    }
  }catch{fail()}
 }
}catch{fail()}
// 画面の幅が変わった記録。右が白くなった時に、何の後だったかを見るため。
try{
  const kept=JSON.parse(localStorage.getItem("sora.sizes.v1"))||[],box=document.createElement("section"),head=document.createElement("strong"),text=document.createElement("div");
  head.textContent="画面の幅の記録";text.style.cssText="white-space:pre-wrap;font-size:13px";
  text.textContent=kept.slice(-12).reverse().map(([time,size,why,press])=>[new Date(time).toLocaleString("ja-JP"),size,why,press].join(" ／ ")).join("\n");
  box.append(head,text);if(kept.length)document.body.append(box);
}catch{}
