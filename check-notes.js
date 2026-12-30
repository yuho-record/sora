const state=document.getElementById("state"),hint=document.getElementById("hint");
function report(text,detail){state.textContent=text;hint.textContent=detail}
function fail(){report("保存場所を読み取れませんでした","ノートの有無は未確認です。")}
function read(db,store,key){
 return new Promise((resolve,reject)=>{
 const r=db.transaction(store,'readonly').objectStore(store).get(key);
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
 })
}
function show(db,b){
 const row=document.createElement("section"),label=document.createElement("p"),btn=document.createElement("button")
 label.textContent=b.title+" ｜ "+b.pages.length+"ページ"
 btn.textContent="このノートのバックアップを準備"
 btn.onclick=async()=>{
  btn.disabled=true
  try{
   const {pack}=await import("./backup.js?v=ink40")
   const file=await pack([b],id=>read(db,"files",id))
   const a=document.createElement("a")
   a.href=URL.createObjectURL(file);a.download="Sora-recovery.zip";a.textContent="ファイルに保存（.zip）"
   btn.replaceWith(a)
   const msg=document.createElement("p")
   msg.textContent="救出用ZIPには編集データと添付が入ります。Sora Notesの「ZIP復元」で開けます。バックアップは暗号化されていません。"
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
