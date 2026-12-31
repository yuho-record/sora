const cacheName = "sora-ink51";
const maps = [
            "cmaps/78-EUC-H.bcmap",
            "cmaps/78-EUC-V.bcmap",
            "cmaps/78-H.bcmap",
            "cmaps/78-RKSJ-H.bcmap",
            "cmaps/78-RKSJ-V.bcmap",
            "cmaps/78-V.bcmap",
            "cmaps/78ms-RKSJ-H.bcmap",
            "cmaps/78ms-RKSJ-V.bcmap",
            "cmaps/83pv-RKSJ-H.bcmap",
            "cmaps/90ms-RKSJ-H.bcmap",
            "cmaps/90ms-RKSJ-V.bcmap",
            "cmaps/90msp-RKSJ-H.bcmap",
            "cmaps/90msp-RKSJ-V.bcmap",
            "cmaps/90pv-RKSJ-H.bcmap",
            "cmaps/90pv-RKSJ-V.bcmap",
            "cmaps/Add-H.bcmap",
            "cmaps/Add-RKSJ-H.bcmap",
            "cmaps/Add-RKSJ-V.bcmap",
            "cmaps/Add-V.bcmap",
            "cmaps/Adobe-CNS1-0.bcmap",
            "cmaps/Adobe-CNS1-1.bcmap",
            "cmaps/Adobe-CNS1-2.bcmap",
            "cmaps/Adobe-CNS1-3.bcmap",
            "cmaps/Adobe-CNS1-4.bcmap",
            "cmaps/Adobe-CNS1-5.bcmap",
            "cmaps/Adobe-CNS1-6.bcmap",
            "cmaps/Adobe-CNS1-UCS2.bcmap",
            "cmaps/Adobe-GB1-0.bcmap",
            "cmaps/Adobe-GB1-1.bcmap",
            "cmaps/Adobe-GB1-2.bcmap",
            "cmaps/Adobe-GB1-3.bcmap",
            "cmaps/Adobe-GB1-4.bcmap",
            "cmaps/Adobe-GB1-5.bcmap",
            "cmaps/Adobe-GB1-UCS2.bcmap",
            "cmaps/Adobe-Japan1-0.bcmap",
            "cmaps/Adobe-Japan1-1.bcmap",
            "cmaps/Adobe-Japan1-2.bcmap",
            "cmaps/Adobe-Japan1-3.bcmap",
            "cmaps/Adobe-Japan1-4.bcmap",
            "cmaps/Adobe-Japan1-5.bcmap",
            "cmaps/Adobe-Japan1-6.bcmap",
            "cmaps/Adobe-Japan1-UCS2.bcmap",
            "cmaps/Adobe-Korea1-0.bcmap",
            "cmaps/Adobe-Korea1-1.bcmap",
            "cmaps/Adobe-Korea1-2.bcmap",
            "cmaps/Adobe-Korea1-UCS2.bcmap",
            "cmaps/B5-H.bcmap",
            "cmaps/B5-V.bcmap",
            "cmaps/B5pc-H.bcmap",
            "cmaps/B5pc-V.bcmap",
            "cmaps/CNS-EUC-H.bcmap",
            "cmaps/CNS-EUC-V.bcmap",
            "cmaps/CNS1-H.bcmap",
            "cmaps/CNS1-V.bcmap",
            "cmaps/CNS2-H.bcmap",
            "cmaps/CNS2-V.bcmap",
            "cmaps/ETHK-B5-H.bcmap",
            "cmaps/ETHK-B5-V.bcmap",
            "cmaps/ETen-B5-H.bcmap",
            "cmaps/ETen-B5-V.bcmap",
            "cmaps/ETenms-B5-H.bcmap",
            "cmaps/ETenms-B5-V.bcmap",
            "cmaps/EUC-H.bcmap",
            "cmaps/EUC-V.bcmap",
            "cmaps/Ext-H.bcmap",
            "cmaps/Ext-RKSJ-H.bcmap",
            "cmaps/Ext-RKSJ-V.bcmap",
            "cmaps/Ext-V.bcmap",
            "cmaps/GB-EUC-H.bcmap",
            "cmaps/GB-EUC-V.bcmap",
            "cmaps/GB-H.bcmap",
            "cmaps/GB-V.bcmap",
            "cmaps/GBK-EUC-H.bcmap",
            "cmaps/GBK-EUC-V.bcmap",
            "cmaps/GBK2K-H.bcmap",
            "cmaps/GBK2K-V.bcmap",
            "cmaps/GBKp-EUC-H.bcmap",
            "cmaps/GBKp-EUC-V.bcmap",
            "cmaps/GBT-EUC-H.bcmap",
            "cmaps/GBT-EUC-V.bcmap",
            "cmaps/GBT-H.bcmap",
            "cmaps/GBT-V.bcmap",
            "cmaps/GBTpc-EUC-H.bcmap",
            "cmaps/GBTpc-EUC-V.bcmap",
            "cmaps/GBpc-EUC-H.bcmap",
            "cmaps/GBpc-EUC-V.bcmap",
            "cmaps/H.bcmap",
            "cmaps/HKdla-B5-H.bcmap",
            "cmaps/HKdla-B5-V.bcmap",
            "cmaps/HKdlb-B5-H.bcmap",
            "cmaps/HKdlb-B5-V.bcmap",
            "cmaps/HKgccs-B5-H.bcmap",
            "cmaps/HKgccs-B5-V.bcmap",
            "cmaps/HKm314-B5-H.bcmap",
            "cmaps/HKm314-B5-V.bcmap",
            "cmaps/HKm471-B5-H.bcmap",
            "cmaps/HKm471-B5-V.bcmap",
            "cmaps/HKscs-B5-H.bcmap",
            "cmaps/HKscs-B5-V.bcmap",
            "cmaps/Hankaku.bcmap",
            "cmaps/Hiragana.bcmap",
            "cmaps/KSC-EUC-H.bcmap",
            "cmaps/KSC-EUC-V.bcmap",
            "cmaps/KSC-H.bcmap",
            "cmaps/KSC-Johab-H.bcmap",
            "cmaps/KSC-Johab-V.bcmap",
            "cmaps/KSC-V.bcmap",
            "cmaps/KSCms-UHC-H.bcmap",
            "cmaps/KSCms-UHC-HW-H.bcmap",
            "cmaps/KSCms-UHC-HW-V.bcmap",
            "cmaps/KSCms-UHC-V.bcmap",
            "cmaps/KSCpc-EUC-H.bcmap",
            "cmaps/KSCpc-EUC-V.bcmap",
            "cmaps/Katakana.bcmap",
            "cmaps/NWP-H.bcmap",
            "cmaps/NWP-V.bcmap",
            "cmaps/RKSJ-H.bcmap",
            "cmaps/RKSJ-V.bcmap",
            "cmaps/Roman.bcmap",
            "cmaps/UniCNS-UCS2-H.bcmap",
            "cmaps/UniCNS-UCS2-V.bcmap",
            "cmaps/UniCNS-UTF16-H.bcmap",
            "cmaps/UniCNS-UTF16-V.bcmap",
            "cmaps/UniCNS-UTF32-H.bcmap",
            "cmaps/UniCNS-UTF32-V.bcmap",
            "cmaps/UniCNS-UTF8-H.bcmap",
            "cmaps/UniCNS-UTF8-V.bcmap",
            "cmaps/UniGB-UCS2-H.bcmap",
            "cmaps/UniGB-UCS2-V.bcmap",
            "cmaps/UniGB-UTF16-H.bcmap",
            "cmaps/UniGB-UTF16-V.bcmap",
            "cmaps/UniGB-UTF32-H.bcmap",
            "cmaps/UniGB-UTF32-V.bcmap",
            "cmaps/UniGB-UTF8-H.bcmap",
            "cmaps/UniGB-UTF8-V.bcmap",
            "cmaps/UniJIS-UCS2-H.bcmap",
            "cmaps/UniJIS-UCS2-HW-H.bcmap",
            "cmaps/UniJIS-UCS2-HW-V.bcmap",
            "cmaps/UniJIS-UCS2-V.bcmap",
            "cmaps/UniJIS-UTF16-H.bcmap",
            "cmaps/UniJIS-UTF16-V.bcmap",
            "cmaps/UniJIS-UTF32-H.bcmap",
            "cmaps/UniJIS-UTF32-V.bcmap",
            "cmaps/UniJIS-UTF8-H.bcmap",
            "cmaps/UniJIS-UTF8-V.bcmap",
            "cmaps/UniJIS2004-UTF16-H.bcmap",
            "cmaps/UniJIS2004-UTF16-V.bcmap",
            "cmaps/UniJIS2004-UTF32-H.bcmap",
            "cmaps/UniJIS2004-UTF32-V.bcmap",
            "cmaps/UniJIS2004-UTF8-H.bcmap",
            "cmaps/UniJIS2004-UTF8-V.bcmap",
            "cmaps/UniJISPro-UCS2-HW-V.bcmap",
            "cmaps/UniJISPro-UCS2-V.bcmap",
            "cmaps/UniJISPro-UTF8-V.bcmap",
            "cmaps/UniJISX0213-UTF32-H.bcmap",
            "cmaps/UniJISX0213-UTF32-V.bcmap",
            "cmaps/UniJISX02132004-UTF32-H.bcmap",
            "cmaps/UniJISX02132004-UTF32-V.bcmap",
            "cmaps/UniKS-UCS2-H.bcmap",
            "cmaps/UniKS-UCS2-V.bcmap",
            "cmaps/UniKS-UTF16-H.bcmap",
            "cmaps/UniKS-UTF16-V.bcmap",
            "cmaps/UniKS-UTF32-H.bcmap",
            "cmaps/UniKS-UTF32-V.bcmap",
            "cmaps/UniKS-UTF8-H.bcmap",
            "cmaps/UniKS-UTF8-V.bcmap",
            "cmaps/V.bcmap",
            "cmaps/WP-Symbol.bcmap",
];
const core = ["./", "index.html", "style.css?v=ink51", "app.js?v=ink51", "zip.js?v=zipfix2","portable.js?v=ink51","ink.js?v=ink51","backup.js?v=ink51","storage.js?v=ink51","check-notes.html","check-notes.js?v=ink51", "icon.png", "manifest.webmanifest?v=ink51",
  "icons.js", "cover.svg", "pdf.min.mjs", "pdf.worker.min.mjs"];
self.oninstall = event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll(core.map(path => new Request(path, {cache: "reload"})));
  await self.skipWaiting();
})());

// 有効化が終わるまで、WebKitはページからの取得を始めない。ここではPDFの文字表を写さない。
self.onactivate = event => event.waitUntil(self.clients.claim());

// 文字表は最初の取得の後ろで1件ずつそろえる。旧版の控えを優先し、欠けていれば取得する。
let filling;
async function fillMaps() {
  await new Promise(resolve => setTimeout(resolve,2000));
  const cache = await caches.open(cacheName);
  const kept = new Set((await cache.keys()).map(req => req.url));
  for(const path of maps){
    if(kept.has(self.registration.scope+path)) continue;
    try {
      const previous = await caches.match(path);
      if(previous) await cache.put(path,previous);
      else await cache.add(path);
    } catch { /* A missing map can be fetched on demand. */ }
  }
}

// 同じ住所に並ぶほかのアプリや端末の片付けで控えが消えたら、次に開いた時に全部入れ直す。消えたままだとオフラインで開けない。
// 配信元がもう次の版なら混ぜない。その時は、新しい見張りが自分でそろえる。
async function refill(html) {
  if(!html.includes(core[3]))return;
  const cache = await caches.open(cacheName);
  const kept = new Set((await cache.keys()).map(req => req.url));
  if(core.every(path => kept.has(new URL(path, scope).href)))return;
  await cache.addAll(core.map(path => new Request(path, {cache: "reload"}))).catch(() => {});
}

// ノートを外へ送れないように、決めた静的な部品の取得だけを通す。ほかは同じ配信元の中でも断る（#34）。
// ページの移動はログインに要るので、今までどおり配信元へ渡す。
const scope = self.registration.scope;
// 02-mixed.zip は、試験用の版にだけある架空のZIP。
const listed = new Set([...core, ...maps, "02-mixed.zip"].map(path => new URL(path, scope).href.replace(/\?v=.*$/, "")));
// 更新の直後は、古い見張りが次の版の部品を渡す。名前は決めたものだけ、版の番号は短い形だけを通す。
// 新しい名前の部品を足す時は、その名前を1つ前の版の core に先に入れる。入れないと更新直後の1回目が開かない。
const known = url => {
  const [path, version] = url.split("?v=");
  return listed.has(path) && (version === undefined || /^(ink\d{1,3}|\d{1,2}\.\d{1,2}\.\d{1,2}|zipfix2)$/.test(version));
};
// Workerの部品には「通信禁止」の札を付けて渡す。画面の制限はWorkerには効かないため。
const sealed = (url, response) => {
  if (!response.ok || !/\/(storage\.js|pdf\.worker\.min\.mjs)(\?|$)/.test(url)) return response;
  const headers = new Headers(response.headers);
  headers.set("Content-Security-Policy", "default-src 'none'; script-src 'wasm-unsafe-eval'");
  return new Response(response.body, {status: response.status, headers});
};
// このアプリではない画面（ログイン、ロボット確認、学校のWi-Fiが返す画面など）。その画面の部品は止めずに通す。
// 覚えるのは画面ごとの番号だけ。
const outside = new Set();
// ログインが切れているなどで、控えのアプリを代わりに開いた画面。一覧に「ログインし直す」を出す。
const lapsed = new Set();
self.onmessage = event => {
  if(event.data==="login?" && lapsed.has(event.source?.id))event.source.postMessage("login");
};
// 電波はあるのに返事が来ない時は、待ち続けずに控えのアプリを開く。ログインし直す時だけ長く待つ。
const patience = 4000;
const pages = ["", "index.html", "check-notes.html"];
self.onfetch = event => {
  const req=event.request, inside=req.url.startsWith(scope);
  if(req.mode!=="navigate" && outside.has(event.clientId))return;
  if(req.mode==="navigate"){
    if(req.method!=="GET" || !inside)return;
    event.waitUntil(filling ??= fillMaps());
    event.respondWith((async()=>{
      const url=new URL(req.url), login=url.search==="?login", page=pages.includes(req.url.slice(scope.length).split(/[?#]/)[0]);
      const cache=await caches.open(cacheName);
      const kept=(await cache.match(req)) || (await cache.match("index.html"));
      // 届いたのがこのアプリの画面かを、中身で見分ける。別の画面が「成功」で返ることもあるため。
      const asked=fetch(req,{cache:"no-cache"}).then(async response=>{
        const html=page && response.ok ? await response.clone().text() : "";
        return [response,/(app|check-notes)\.js\?v=/.test(html) && html];
      }).catch(()=>[]);
      const [response,ours]=await (kept ? Promise.race([asked,new Promise(resolve=>setTimeout(resolve,login ? patience*4 : patience,[]))]) : asked);
      const id=event.resultingClientId;
      outside.delete(id);
      lapsed.delete(id);
      if(ours){
        event.waitUntil(refill(ours));
        return response;
      }
      if(!response || response.status>=500)return kept || Response.error();
      if(page && !login && kept){
        lapsed.add(id);
        return kept;
      }
      if(id)outside.add(id);
      return response;
    })());
    return;
  }
  if(req.method!=="GET" || !inside){
    event.respondWith(Response.error());
    return;
  }
  event.waitUntil(filling ??= fillMaps());
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    // 写し終える前でも、旧版の控えにある文字表はオフラインで使える。
    // 更新前から開いたままの画面が後から呼ぶ部品も、同じ版のものを旧版の控えから渡す。
    const hit=(await cache.match(req.url)) || (await caches.match(req.url));
    if(hit)return sealed(req.url,hit);
    if(!known(req.url))return Response.error();
    // 画面が付けたヘッダーは引き継がず、住所だけで取り直す。
    const response=await fetch(req.url,{credentials:"same-origin"});
    if(response.ok && !response.redirected && maps.includes(req.url.slice(scope.length))){
      await cache.put(req.url,response.clone()).catch(()=>{});
    }
    return sealed(req.url,response);
  })());
};
