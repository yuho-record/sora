import { strokePaths, landing, landingView, landingWait, entryTip, batchPressure, pageSize, paperColors, paperTone, dotStep, cropOf, imageFrame, drawPhoto, tidyShape, denseLine } from "./ink.js?v=ink51";
import { addRef, keepStamp,
  moveStamp,
  commitBook,
  commitTransfer,
  coverReader,
  inkSaver,
  listBooks,
  editions,
  matchesLibrary, fileBooks, bin, stampShelf, inStampShelf, gatherStamps, purgeBooks, copyBooks,
  nameBook, historyOf, historyFiles, forgetHistory, clearHistory, openPast } from "./storage.js?v=ink51";
const backup = () => import("./backup.js?v=ink51");
const $ = (id) => document.getElementById(id);
// 窓を開く。Safariは中の最初のボタンに枠を付けるので、選ばれているように見えないよう、窓そのものを選んでおく。
function present(dialog) {
  dialog.showModal();
  dialog.tabIndex = -1;
  dialog.focus({ preventScroll: true });
}
// 指やペンだけで使う間は、選んだ所の枠を出さない。Tabキーを使い始めたら出す。
// 触れた時の受け口は足さない。書き始めの通知を待たせ、画が抜けるもとになる（tests/ink-listen.cjs）。
addEventListener("keydown", (e) => { if (e.key === "Tab") document.documentElement.dataset.keys = ""; }, true);
// 一括保存のZIPで持ち運ぶ設定。ここを通して読む設定だけを、ZIPに入れ、復元の時に読み直す。
// 端末ごとに違う物（見え方の調整・最後に開いた場所・打ちかけの文字など）と、ノートの番号が付く物は通さない。
const roaming = new Map();
function roam(key, read) {
  roaming.set(key, read);
  read();
}
// 2画面の時は、使っている側の面を指す。
let desk = $("desk"),
  paper = $("paper"),
  ink = $("ink"),
  base = $("base"),
  ctx = ink.getContext("2d"),
  bg = base.getContext("2d");
// 画面の色。白と紙の2組を、この端末の設定にだけ残す。ノートの紙色・線の色・書き出しには関係しない。
const lookKey = "sora.look.v1", lookButtons = document.querySelectorAll("button[data-look]");
function applyLook(name) {
  document.documentElement.dataset.look = name;
  for (const b of lookButtons) b.setAttribute("aria-pressed", String(b.dataset.look === name));
  // 時計や電池の出る帯も、アプリの上の帯と同じ色にする。
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.documentElement).getPropertyValue("--bar").trim();
}
function switchLook(name) {
  applyLook(name);
  try { localStorage.setItem(lookKey, name); } catch {}
}
roam(lookKey, () => {
  let kept;
  try { kept = localStorage.getItem(lookKey); } catch {}
  applyLook(kept === "white" ? "white" : "paper");
});
for (const b of lookButtons) b.onclick = () => switchLook(b.dataset.look);
// 開いた直後は何も見せず、文字の大きさが決まり、一覧と見えている表紙が並んでから、1回で出す。途中の画面がちらつかないように。
// 表紙を待つのは、一覧が並んでから0.6秒まで。全体でも、長くて1.8秒で必ず出す。
const waiting = new Set(["size", "list", "covers"]), veiled = document.documentElement;
function arrived(what) {
  waiting.delete(what);
  if (!waiting.size) delete veiled.dataset.sizing;
}
setTimeout(() => { arrived("size"); arrived("list"); arrived("covers"); }, 1800);
// 古いiPadのSafariは、ペンの座標の小数を切り捨てる。ページを1/4で表示し、中身を4倍に描くと、
// 見た目を変えずに、届く座標の刻みが1/4になる。1/4が効かなければ1/2を試す。unit はページの1pxに対する見た目の倍率。
// 効かない端末では元の表示に戻す。26.2以降のSafariは小数を渡すので使わない。
let unit = 1, textAdjust = "";
// ホーム画面のアイコンから開いているか。
const alone = () => matchMedia("(display-mode: standalone)").matches;
const textWayKey = "sora.textWay.v1";
const safari = /Version\/(\d+)\.(\d+)/.exec(navigator.userAgent);
const oldPad = /^Apple/.test(navigator.vendor) && navigator.maxTouchPoints > 1 &&
  !(safari && +safari[1] + safari[2] / 100 >= 26.02);
// WebKitは倍率や幅の指定を替えた後、中身の幅を前の値のまま残すことがある（枠は1180でも、中は688のまま等）。全体を並べ直させる。
function relay() {
  // 書いている間に全体を消すと、その画が途中で切れる。離してから行う。
  if (active !== null) return void setTimeout(relay, 200);
  if (document.activeElement?.matches("input,textarea,#textField")) return;
  const at = $("home").scrollTop;
  document.body.style.display = "none";
  document.body.offsetWidth;
  document.body.style.display = "";
  $("home").scrollTop = at;
}
function finerInput() {
  const root = document.documentElement, meta = document.querySelector("meta[name=viewport]");
  if (!oldPad || innerWidth <= 720) return arrived("size");
  const normal = meta.content, wide = innerWidth;
  const sizes = document.createElement("style");
  // 文字の幅を、同じ画面の100pxの枠と比べる。拡大の前と同じ割合なら、文字も一緒に拡大されている。
  function textWidths() {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;left:0;top:0;visibility:hidden;white-space:nowrap";
    probe.innerHTML = '<div style="width:100px"></div><span>文字の幅</span><br><span style="font-size:12px">文字の幅</span><br><span style="font-size:28px">文字の幅</span><button><span>文字の幅</span></button>';
    document.body.append(probe);
    const [box, ...texts] = [probe.firstChild, ...probe.querySelectorAll("span")].map(e => e.getBoundingClientRect().width);
    probe.remove();
    return texts.map(width => width / box);
  }
  const right = textWidths();
  // 前に合った方から試す。ホーム画面から開いた時は「auto」が合う。
  const ways = ["100%", "auto"];
  let known = alone() ? "auto" : "";
  try { known = localStorage.getItem(textWayKey) || known; } catch {}
  if (known === "auto") ways.reverse();
  textAdjust = ways[0];
  // 文字の大きさが決まるまでは見せない。小さい文字が一瞬出るのを防ぐ。
  const reveal = () => arrived("size");
  // 古いWebKitは、ホーム画面から開いた時だけ「100%」の指定で拡大を掛け忘れ、文字が1/4になる。
  // Safariで開いた時は、指定が無いと文字を勝手に大きくする。開き方を推し量らず、測って合う方を使う。
  function fitText() {
    return [textAdjust, ...ways.filter(value => value !== textAdjust)].some(value => {
      textAdjust = value;
      measure();
      return textWidths().every((width, i) => Math.abs(width / right[i] - 1) < .08);
    });
  }
  function measure() {
    // 画面に対する割合の単位は、倍率のかけ方がブラウザの版で違う。実際の寸法で置き換える。
    const w = innerWidth / unit / 100, h = innerHeight / unit / 100;
    sizes.textContent = `html{-webkit-text-size-adjust:${textAdjust}}main{padding:16px 24px 96px}
      dialog{max-height:${92 * h}px}#lassoMenu{max-width:${100 * w - 24}px}
      #overviewDialog,#trashDialog{width:${Math.min(920, 94 * w)}px;height:${Math.min(840, 88 * h)}px}
      #modal:has(:is(#paperOptions,#pdfPlace):not([hidden])){width:${Math.min(438, 95 * w)}px;max-height:${94 * h}px}
      #tools{--part:${100 * w > 800 ? 9 : 0}px;--slot:${100 * w > 860 ? 37 : 100 * w > 800 ? 35 : 34}px}`
      // style.css の「題名に1段使う」「検索にも1段使う」と同じ。この表示では @media の幅が効かない。
      + (100 * w > 900 ? "" : `main>.line:first-of-type{flex-wrap:wrap}main>.line:first-of-type h1{max-width:calc(100% - 60px)}
      main>.line:first-of-type .grow{flex:1 0 100%}`)
      + (100 * w > 800 ? "" : `#finder{flex-wrap:wrap}#find{flex:1 0 100%}#finder #order{margin-left:0}#findCount:empty{display:none}
      #home:not(.finding) #views{margin-left:auto}`);
  }
  function restore() {
    reveal();
    if (unit === 1) return;
    finish();
    unit = 1;
    textAdjust = "";
    clearTimeout(turning);
    removeEventListener("resize", turned);
    sizes.remove();
    root.style.zoom = "";
    meta.content = normal;
    loose = "";
    relay();
    // 幅の指定は少し後から効く。
    setTimeout(relay, 150);
    if (ready) layout();
  }
  // 倍率の変更の直後は、ブラウザの計算が遅れることがある。合わなければ1秒まで測り直す。
  let again = 0, missed = 0, fits = 0, turning = 0, spread = 0;
  const shrink = () => {
    const s = 1 / unit;
    return `initial-scale=${s},minimum-scale=${s},maximum-scale=${s},user-scalable=no`;
  };
  // 向きを変えている途中は、幅が前の向きや元の倍率のまま届く。落ち着くまで、倍率を戻すかは決めない。
  function turned() {
    clearTimeout(turning);
    if (unit !== 1 && innerWidth / unit > 720) measure();
    turning = setTimeout(check, 350);
  }
  function check() {
    clearTimeout(again);
    if (unit === 1) return;
    if (innerWidth / unit <= 720) {
      // 回した時に縮小の指定が外れていたら、掛け直す。それでも狭ければ、本当に狭い画面。
      if (spread++ > 1) return restore();
      meta.content = normal;
      again = setTimeout(() => {
        if (unit === 1) return;
        meta.content = shrink();
        again = setTimeout(check, 250);
      }, 50);
      return;
    }
    spread = 0;
    if (fitText()) {
      // 続けて2回合ってから見せる。
      if (++fits > 1) reveal();
      else again = setTimeout(check, 60);
      return missed = 0;
    }
    fits = 0;
    missed ||= performance.now();
    if (performance.now() - missed > 1000) restore();
    else again = setTimeout(check, 100);
  }
  document.head.append(sizes);
  (function enlarge(times) {
    let tries = 0;
    unit = times;
    measure();
    root.style.zoom = unit;
    meta.content = shrink();
    (function confirm() {
      if (Math.abs(innerWidth / wide - unit) < .1 * unit) {
        check();
        addEventListener("resize", turned);
        for (const wait of [300, 1500]) setTimeout(check, wait);
        setTimeout(() => {
          if (unit !== 1 && !missed) try { localStorage.setItem(textWayKey, textAdjust); } catch {}
        }, 2500);
        if (ready) layout();
      } else if (++tries < 20) setTimeout(confirm, 50);
      else if (unit > 2) enlarge(2);
      else restore();
    })();
  })(4);
}
// ホーム画面版は、横向きなのに縦の幅のまま描かれることがある（右の1/4が白く空く）。回していなくても起きたので、
// 向きの変化・裏からの復帰に加えて、押した後にも確かめ、気づいたら幅の指定を掛け直す。
// 掛け直しても戻らなければ、幅を数字で決めておき、次に向きが変わった時に外す。
const sizeKey = "sora.sizes.v1", screenMeta = document.querySelector("meta[name=viewport]");
let unsticking = 0, lastSize = "", lastPress = "", loose = "", mended = 0;
// 何の後に変わったかを、この端末にだけ残す（最後の30件）。押した物の部品名と寸法だけで、ノートの中身は入れない。
function noteSize(why, drawn) {
  const v = window.visualViewport;
  const now = [innerWidth / unit, innerHeight / unit, drawn, (v?.width || 0) * (v?.scale || 1), window.orientation ?? 0].map(Math.round).join(" ") + " x" + unit;
  if (now === lastSize) return;
  lastSize = now;
  try {
    const kept = JSON.parse(localStorage.getItem(sizeKey)) || [];
    localStorage.setItem(sizeKey, JSON.stringify([...kept, [Date.now(), now, why, lastPress]].slice(-30)));
  } catch {}
}
function unstick(why) {
  clearTimeout(unsticking);
  unsticking = setTimeout(() => {
    // 通信の故障などでページの中身が消えた後は、測る物が無い。
    if (document.hidden || active !== null || !document.body) return;
    const drawn = boxOf(document.body).right, short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height);
    noteSize(why, drawn);
    const side = Math.abs(window.orientation) === 90, wrong = side ? short : long;
    if (!alone() || loose) return;
    if (![innerWidth / unit, drawn].some((wide) => Math.abs(wide - wrong) < 3)) return void (mended = 0);
    const now = screenMeta.content, fixed = "width=" + (side ? long : short) * unit + "," + now.replace(/width=[^,]*,?\s*/, "");
    screenMeta.content = fixed;
    if (++mended > 2) {
      loose = now;
      setTimeout(relay, 150);
    }
    else setTimeout(() => {
      if (screenMeta.content === fixed) screenMeta.content = now;
      relay();
      unstick("fix");
    }, 80);
  }, 500);
}
document.addEventListener("click", (e) => {
  lastPress = e.target.closest?.("button,select,a,input")?.id || "";
  unstick("press");
}, true);
for (const type of ["resize", "orientationchange", "pageshow"]) window.addEventListener(type, () => {
  if (type === "orientationchange" && loose) {
    screenMeta.content = loose;
    loose = "";
    mended = 0;
  }
  unstick(type);
});
document.addEventListener("visibilitychange", () => unstick("back"));
// 要素の位置を見た目のpxで返す。新しいブラウザはページのpxで返すため、幅から見分ける。
function boxOf(element) {
  const r = element.getBoundingClientRect();
  if (unit === 1 || !(r.width > 1.5 * element.offsetWidth)) return r;
  return { left: r.left / unit, top: r.top / unit, right: r.right / unit, bottom: r.bottom / unit };
}
// ページ自体が動いていたら元に戻す。キーボードを出している間は、Safariが入力欄を見せるために動かすので待つ。
function settle() {
  if (document.activeElement?.matches("input:not([type=checkbox]):not([type=radio]),textarea,#textField")) return;
  const v = window.visualViewport;
  if (!(window.scrollX || window.scrollY || v?.offsetLeft > 1 || v?.offsetTop > 1)) return;
  window.scrollTo(0, 0);
}
window.addEventListener("scroll", settle, { passive: true });
window.addEventListener("focusout", () => setTimeout(settle, 60));
window.visualViewport?.addEventListener("resize", settle);
window.visualViewport?.addEventListener("scroll", settle);
const request = indexedDB.open("sora-notes", 1);
request.onupgradeneeded = () => {
  for (const s of ["books", "files"]) request.result.createObjectStore(s);
};
// 保存先との接続。iPadのSafariは、裏にいる間などに接続を切ることがある（WebKit 197050・273827）。
// 切れたまま使うと何度やっても保存できないので、開き直す。開き直せない時は unlinked が true になる。
let database = null, reopening = null, broken = false, unlinked = false, retired = false;
function adopt(next) {
  database = next;
  broken = unlinked = false;
  next.onclose = () => {
    if (database !== next || retired) return;
    broken = true;
    if (!document.hidden) reopen().catch(() => {});
  };
  next.onversionchange = () => {
    next.close();
    if (database !== next) return;
    retired = broken = true;
    writable(false);
    libraryError("保存場所が更新されました。再読み込みしてください。");
  };
}
function reopen() {
  if (retired) return Promise.reject(Error("保存場所の更新"));
  return reopening ||= new Promise((resolve, reject) => {
    let late = false;
    const again = indexedDB.open("sora-notes", 1);
    // 返事が来ないまま待ち続けない。
    const timer = setTimeout(() => { late = true; reject(Error("保存場所の応答なし")); }, 4000);
    again.onupgradeneeded = () => {
      for (const s of ["books", "files"]) again.result.createObjectStore(s);
    };
    again.onerror = () => { clearTimeout(timer); reject(again.error); };
    again.onsuccess = () => {
      clearTimeout(timer);
      if (late) return again.result.close();
      const old = database;
      adopt(again.result);
      try { old?.close(); } catch {}
      resolve(database);
    };
  }).catch((error) => {
    unlinked = true;
    throw error;
  }).finally(() => { reopening = null; });
}
// 保存の係に渡す。again は、書けなかったので開き直してほしい時。
const linked = (again) => again || broken ? reopen() : database;
// 読み書きの前に、接続が生きているかを確かめる。切れていたら開き直してから返す。
async function steadyLink() {
  if (!broken) try {
    await new Promise((resolve, reject) => {
      const tx = database.transaction("books"), timer = setTimeout(() => reject(Error("応答なし")), 4000);
      tx.objectStore("books").getKey("");
      tx.oncomplete = () => { clearTimeout(timer); resolve(); };
      tx.onabort = () => { clearTimeout(timer); reject(tx.error); };
    });
    return database;
  } catch {}
  return reopen();
}
async function db(store, key, value) {
  try {
    return await dbOnce(linked(), store, key, value);
  } catch (error) {
    if (error?.name === "QuotaExceededError") throw error;
    return dbOnce(reopen(), store, key, value);
  }
}
async function dbOnce(link, store, key, value) {
  const from = await link;
  return new Promise((resolve, reject) => {
    const tx = from.transaction(
        store,
        value ? "readwrite" : "readonly",
      ),
      s = tx.objectStore(store);
    const r = value
      ? s.put(value, key)
      : key !== undefined
        ? s.get(key)
        : s.getAllKeys();
    tx.oncomplete = () => resolve(r.result);
    tx.onabort = () => reject(tx.error);
  });
}
// 一覧の上には、読み込み中・失敗・残りが少ない時だけ出す。普段の冊数は「バックアップ」の中。
function tellLibrary(message, loud = false) {
  $("libraryInfo").textContent = message;
  $("libraryInfo").hidden = !loud && !!cards.size;
  $("shelfTotal").textContent = message.startsWith("まだノートがありません") ? "ノートは、まだありません。" : message;
}
function libraryError(message) {
  $("backupStatus").hidden = true;
  tellLibrary(message, true);
  $("retryLibrary").hidden = false;
  arrived("list");
}
$("retryLibrary").onclick = () => location.reload();
function writable(enabled) {
  for (const key of ["new", "quick", "restore", "pdf", "backupAll"])
    $(key).disabled = !enabled;
}
writable(false);
request.onsuccess = async () => {
  adopt(request.result);
  // 控えが残っている時だけ、ノートへ戻してから一覧を出す。開いた後に戻すと、書いている内容と食い違う。
  const count = await useSpare().catch(() => 0);
  await library(!count);
  if (count) shelfNote("前に閉じた時に保存が終わっていなかった" + count + "冊を、書いた所まで戻しました。");
};
request.onerror = () =>
  libraryError("保存場所を開けません。ノートの有無は未確認です。");
request.onblocked = () => libraryError("ほかの画面の接続を待っています。");

const blank = (dots = false) => ({ pageId: uid(), dots, items: [] });
let book,
  page,
  index,
  doc,
  version = 0,
  writer,
  loading = false;
const uid = () => crypto.randomUUID();
// 前に確かめた一覧（題名・枚数・日付・フォルダ・版だけ）を端末に覚えておき、先に出す。中身を全部読んで照合し、違えば出し直す。
const listKey = "sora.list.v1";
let checking = null;
function knownRows() {
  try {
    const rows = JSON.parse(localStorage.getItem(listKey));
    return Array.isArray(rows) && rows.length && rows.every((row) => row && typeof row.id === "string" &&
      typeof row.title === "string" && Number.isInteger(row.count) && Number.isFinite(row.time)) ? rows : null;
  } catch { return null; }
}
function keepRows(rows) {
  try { localStorage.setItem(listKey, JSON.stringify(rows)); } catch {}
}
// 書き終えたノートの行だけを新しくする。
function renewRow(b) {
  const rows = knownRows();
  if (!rows) return;
  const row = { id: b.id, title: b.title, count: b.pages.length, time: b.time || 0, revision: b.revision,
    ...(b.folder ? { folder: b.folder } : {}), ...(b.stamps === true ? { stamps: true } : {}) };
  keepRows([row, ...rows.filter((old) => old.id !== b.id)].sort((x, y) => y.time - x.time));
}
function stopChecking() {
  if (checking) checking.now = true;
  checking = null;
  // 「前の状態」を残している途中なら止める。続きは次に一覧を開いた時に残す。
  keeping?.end?.();
  keeping = null;
}
let keeping = null;
async function library(quick = false) {
  stopChecking();
  const own = checking = { now: false };
  // 一覧で移した・消した後の読み直しでは、今の並びを見せたまま、読めた時に入れ替える。
  const here = !$("home").hidden && $("home").inert && cards.size > 0;
  $("backupStatus").hidden = true;
  $("editor").hidden = true;
  closeStamps();
  $("home").hidden = false;
  if (!here) $("home").scrollTop = 0;
  writable(false);
  stopCovers();
  cameFrom = null;
  showLinkBar();
  const clear = () => {
    $("grid").replaceChildren();
    cards = new Map();
  };
  if (!here) clear();
  shelfNote("");
  if (!here) tellLibrary("読み込み中…", true);
  $("retryLibrary").hidden = true;
  const known = quick && knownRows();
  if (known) {
    writable(true);
    showRows(known);
    tellLibrary(outside(known) + "冊 ・ 確かめています…");
    // 先に画面へ出してから照合を始める。
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (own.now) return;
  }
  let result, gathered = false;
  try {
    result = await listBooks(steadyLink, own);
    if (own.now) return own.end?.();
    // スタンプのノートが「スタンプ」の外にあれば、まとめて入れる。前の版で作った物が、ここで1回だけ動く。
    const stray = cutPage || awayCut ? [] : result.rows.filter((row) => row.stamps && row.folder !== bin && !inStampShelf(row.folder));
    if (stray.length) {
      const link = await steadyLink().catch(() => null);
      if (own.now) return own.end?.();
      try {
        await gatherStamps(link, stray.map((row) => row.id));
        // 出ていったフォルダは、空のまま残す（fileInto と同じ）。
        keepFolders([...keptFolders(), ...stray.map((row) => row.folder).filter(Boolean)]);
        for (const row of stray) row.folder = stampShelf;
        gathered = true;
      } catch { /* 入れられなくても、一覧はそのまま出す。次に開いた時にもう一度試す。 */ }
      if (own.now) return own.end?.();
    }
    checking = null;
    keeping = own;
  } catch {
    if (own.now) return;
    checking = null;
    clear();
    libraryError(
      "ノート一覧を読み取れません。右上の「設定」の「ノートが出てこない時」を開いてください。",
    );
    return;
  }
  writable(true);
  const { rows, failed } = result;
  if (!failed) keepRows(rows);
  showBackupStatus(result);
  if (failed)
    libraryError(
      rows.length +
        "冊を表示・" +
        failed +
        "冊を読み取れません。右上の「設定」の「ノートが出てこない時」を開いてください。",
    );

  if (!known || JSON.stringify(known) !== JSON.stringify(rows)) showRows(rows);
  if (gathered) shelfNote("スタンプのノートを、「スタンプ」フォルダにまとめました。");
  if (!failed)
    tellLibrary(rows.length
      ? outside(rows) + "冊 ・ この端末内に保存"
      : "まだノートがありません。「すぐ書く」を押すと、すぐに書き始められます。", !rows.length);
  showRoom();
}
// 使っている容量と、残りが少ない時の知らせ。残りは端末が教える目安で、写真などの分は含まないことがある。
async function roomLeft() {
  let used = 0, quota = 0;
  try { ({ usage: used = 0, quota = 0 } = await navigator.storage.estimate()); } catch {}
  return { used, quota, short: quota > 0 && quota - used < 300e6 };
}
// 空きが少なくて保存できない時は、「前の状態」を手放してノートの保存に使う。
async function makeRoom() {
  if (!(await roomLeft()).short) return;
  stopChecking();
  await clearHistory();
}
async function showRoom() {
  const room = $("room"), { used, quota, short } = await roomLeft();
  const size = (n) => n >= 1e9 ? (n / 1e9).toFixed(1) + "GB" : Math.max(1, Math.round(n / 1e6)) + "MB";
  room.textContent = !used ? "" : short
    ? "保存できる残りが少なくなっています（約" + size(Math.max(0, quota - used)) + "）。要らないノートを減らしてください。"
    : "使っている容量 約" + size(used);
  room.classList.toggle("short", short);
  if (short && used && $("retryLibrary").hidden) {
    $("libraryInfo").textContent = room.textContent;
    $("libraryInfo").hidden = false;
  }
}
// 一覧の並び。選んだ順は、この端末の設定にだけ残す。題名順では「第2回」を「第10回」より前に置く。
const orderKey = "sora.order.v1";
roam(orderKey, () => {
  try { $("order").value = localStorage.getItem(orderKey) === "title" ? "title" : $("order").options[0].value; } catch {}
});
const inOrder = (rows) => $("order").value !== "title" ? rows
  : [...rows].sort((a, b) => a.title.localeCompare(b.title, "ja", { numeric: true }) || b.time - a.time);
$("order").onchange = () => {
  try { localStorage.setItem(orderKey, $("order").value); } catch {}
  // 作り直さずに並べ替え、描いた表紙と選んだノートを残す。
  const cardOf = new Map([...cards].map(([el, row]) => [row, el])), rows = [...cards.values()].sort((a, b) => b.time - a.time);
  $("grid").append(...inOrder(rows).map((row) => cardOf.get(row)));
};
// 一覧の見せ方。大・中・小・リスト。この端末の設定にだけ残す。
const viewKey = "sora.view.v1";
function showView(view) {
  $("grid").dataset.view = view;
  for (const b of $("views").children) b.setAttribute("aria-pressed", String(b.dataset.view === view));
}
$("views").onclick = (e) => {
  const view = e.target.closest("button")?.dataset.view;
  if (!view) return;
  try { localStorage.setItem(viewKey, view); } catch {}
  showView(view);
};
roam(viewKey, () => {
  let view = "";
  try { view = localStorage.getItem(viewKey); } catch {}
  showView([...$("views").children].some((b) => b.dataset.view === view) ? view : "large");
});
const outside = (rows) => rows.filter((row) => row.folder !== bin).length;
function showRows(rows) {
  const grid = $("grid"), scrolled = $("home").scrollTop;
  stopCovers();
  cards = new Map();
  grid.replaceChildren();
  // ノートが1冊も無い時だけ、作る場所を大きく出す。
  const add = document.createElement("button");
  add.className = "book empty";
  add.innerHTML =
    '<strong><i data-lucide="plus"></i>新規ノート</strong><small>用紙を選んで作る</small>';
  add.onclick = create;
  if (!rows.length) grid.append(add);
  for (const b of inOrder(rows)) {
    const el = document.createElement("button");
    el.className = "book";
    el.innerHTML = '<span class="cover" aria-hidden="true"></span><strong></strong><small></small>';
    el.querySelector("strong").textContent = b.title;
    el.lastChild.textContent =
      b.count + "ページ ・ " + new Date(b.time).toLocaleDateString("ja-JP");
    if (b.folder && b.folder !== bin) {
      const where = document.createElement("span");
      where.textContent = " ・ " + b.folder;
      el.lastChild.append(where);
    }
    if (b.stamps) {
      // 言葉の途中で折り返さない。
      const mark = document.createElement("span");
      mark.style.display = "inline-block";
      mark.textContent = "登録したスタンプ";
      el.lastChild.append(" ・ ", mark);
    }
    el.onclick = () => {
      if (!sorting && shelf !== bin) return openBook(b);
      if (filing) return;
      if (!chosenBooks.delete(b.id)) chosenBooks.add(b.id);
      showSorting();
    };
    cards.set(el, b);
    grid.append(el);
  }
  $("find").hidden = $("order").hidden = rows.length < 2;
  $("views").hidden = !rows.length;
  if (rows.length < 2) $("find").value = "";
  chosenBooks = new Set([...chosenBooks].filter((id) => rows.some((row) => row.id === id)));
  showFolders();
  lucide.createIcons();
  $("home").scrollTop = scrolled;
  startCovers();
  arrived("list");
  if (waiting.has("covers")) setTimeout(() => arrived("covers"), rows.length ? 600 : 0);
}
// 一覧に、それぞれのノートの1枚目を小さく出す。題名を先に出し、見えている分だけを後から1つずつ描く。
// 描いた絵は、ノートの版が同じ間だけこの画面で使い回す。保存はしない。
const coverKept = new Map(), coverMost = 48;
let covers = null;
let justClosed = null;
function stopCovers() {
  if (!covers) return;
  covers.closed = true;
  covers.reader.close();
  covers.observer.disconnect();
  if (covers.job) {
    covers.job.stopped = true;
    covers.job.pdf?.cancel();
  }
  covers = null;
}
function startCovers(shownCards = cards, root = $("home")) {
  stopCovers();
  // 縮小版は飾りなので、出せない環境でも一覧は使えるようにする。
  if (typeof IntersectionObserver !== "function") return;
  const own = covers = { closed: false, job: null, seen: new Set(), failed: new Set(), reader: coverReader(steadyLink) };
  const keyOf = (row) => row.revision + ":" + row.time;
  const place = (el, canvas) => el.querySelector(".cover").replaceChildren(canvas);
  own.observer = new IntersectionObserver((entries) => {
    if (own.closed) return;
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) own.seen.add(target);
      else own.seen.delete(target);
    }
    drawCovers(own);
  }, { root, rootMargin: "120px 0px" });
  for (const [el, row] of shownCards) {
    const kept = coverKept.get(row.id);
    if (kept?.key === keyOf(row)) place(el, kept.canvas);
    own.observer.observe(el);
  }
  const ids = new Set([...shownCards.values()].map((row) => row.id));
  if (root === $("home")) for (const [id, { canvas }] of coverKept) if (!ids.has(id)) {
    canvas.width = 0;
    coverKept.delete(id);
  }
  async function drawCovers() {
    if (own.job) return;
    let el;
    while (!own.closed && (el = [...own.seen].find((v) => !own.failed.has(v) && !v.querySelector("canvas")))) {
      const row = shownCards.get(el), job = own.job = { stopped: false, doc: null }, dots = document.createElement("canvas");
      dots.width = 0;
      try {
        const b = justClosed?.id === row.id && justClosed.key === keyOf(row) ? { page: justClosed.pages[0], pdf: justClosed.pdf, more: justClosed.more } : await own.reader.first(row.id), sheet = b.page;
        if (!job.stopped && sheet.num && b.pdf) job.doc = await bookPDF(b, true);
        const canvas = job.stopped ? null : await thumbnail(sheet, job, dots, 420, 280);
        if (canvas && !job.stopped) {
          const old = coverKept.get(row.id);
          if (old) old.canvas.width = 0;
          coverKept.delete(row.id);
          coverKept.set(row.id, { key: keyOf(row), canvas });
          // 一覧を出した後に描けた分だけ、ふわっと出す。前に描いた絵は、そのまま出す。
          if (!waiting.size) {
            canvas.className = "late";
            canvas.onanimationend = () => { canvas.className = ""; };
          }
          place(el, canvas);
          trim();
        }
      } catch {
        // 描けない時は空のままにする。ノートは題名から開ける。
        own.failed.add(el);
      } finally {
        dots.width = 0;
        job.doc?.destroy();
        own.job = null;
      }
      // 続けて描いても、スクロールとタップが先に進むように間を空ける。
      await new Promise((resolve) => setTimeout(resolve, 16));
      if (own.job) return;
    }
    own.reader.rest();
    if (!own.closed) arrived("covers");
  }
  // 古いiPadで絵を抱え過ぎないよう、画面の外の古いものから手放す。
  function trim() {
    const shown = new Set([...own.seen].map((v) => shownCards.get(v)?.id));
    for (const [id, { canvas }] of coverKept) {
      if (coverKept.size <= coverMost) break;
      if (shown.has(id)) continue;
      canvas.remove();
      canvas.width = 0;
      coverKept.delete(id);
    }
  }
}
// 題名の一部で絞り込む。全角と半角、大文字と小文字、ひらがなとカタカナの違いは区別しない。言葉を空けて並べると、全部を含むものを出す。
const plain = (text) => text.normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
function findBooks() {
  const words = plain($("find").value).split(/\s+/).filter(Boolean);
  let n = 0, tiles = 0;
  for (const el of $("grid").children) {
    if (el.className === "tile") {
      el.hidden = words.length > 0;
      tiles++;
      continue;
    }
    const row = cards.get(el), text = plain(el.querySelector("strong").textContent);
    // 探す時はフォルダに関係なく全部から。探している間と選んでいる間は「新規ノート」も隠す。
    // ゴミ箱のノートは、ゴミ箱を開いた時だけ出す。
    el.hidden = !row ? words.length > 0 || sorting || shelf === bin
      : (row.folder === bin) !== (shelf === bin) ? true
      : words.length ? !words.every((w) => text.includes(w)) : shelf !== null && (row.folder || "") !== shelf;
    if (!el.hidden && row) n++;
  }
  // フォルダの名前は、全部を見ている時と、探している時だけ添える。
  $("grid").classList.toggle("here", !words.length && shelf !== null);
  $("findCount").textContent = !words.length ? "" : n + "冊";
  // 探している間は全部のノートが相手なので、見出しもそう言う。フォルダへ戻る物は隠す。
  const inside = !!shelf && shelf !== bin && !words.length;
  document.querySelector("main h1").textContent = words.length ? "全部のノートから探す" : shelf === null ? "すべてのノート" : leafOf(shelf) || "ホーム";
  $("home").classList.toggle("finding", words.length > 0);
  $("folderMore").hidden = $("upFolder").hidden = !inside;
  // 何も無い時は、次にできることを真ん中に出す。
  const empty = !cards.size || n || tiles && !words.length ? null : words.length ? ["「" + $("find").value.trim() + "」は見つかりません", "題名の一部でも探せます。"]
    : shelf === stampShelf ? ["「スタンプ」は空です", "ノートの中で、投げ縄で選び、出てくる帯の判子の絵（スタンプに登録）を押すと、ここに入ります。"]
    : !shelf ? ["ここにはノートがありません", "フォルダに入れていないノートが、ここに並びます。"]
    : ["「" + leafOf(shelf) + "」は空です", "ここで「すぐ書く」か「新規ノート」を押すと、この中にできます。ほかのノートは、長押しして左のフォルダへ運べます。"];
  $("hollow").hidden = !empty;
  if (empty) [$("hollow").firstChild.textContent, $("hollow").lastChild.textContent] = empty;
  $("sortBooks").hidden = !sorting && (shelf === bin || !n && !(tiles && !words.length));
}
// フォルダはノートごとの名前で表す。ノートの入っていないフォルダの名前だけは、この端末の設定に残す（ZIPには入らない）。
// 中のフォルダは「授業 › 1学期」のように、上の名前からつなげた1つの名前で持つ。前の版では、そのままの名前のフォルダに見える。
// shelf は見ている所。"" はホーム（フォルダに入れていないノート）、null は全部。フォルダを開くと、すぐ中にある物だけを出す。
const sep = " › ", deepest = 5;
const leafOf = (name) => name.split(sep).at(-1);
const parentOf = (name) => name.includes(sep) ? name.slice(0, name.lastIndexOf(sep)) : "";
const under = (parent, leaf) => parent ? parent + sep + leaf : leaf;
const within = (name, top) => name === top || !!name && name.startsWith(top + sep);
const depthOf = (name) => name.split(sep).length;
const folderName = (typed) => typed.replaceAll("›", "＞").trim().slice(0, 40);
let cards = new Map(), shelf = "", sorting = false, chosenBooks = new Set(), chosenFolders = new Set(), unfile = null, filing = false;
const unchoose = () => { chosenBooks.clear(); chosenFolders.clear(); };
const folderKey = "sora.folders.v1";
function keptFolders() {
  try {
    const kept = JSON.parse(localStorage.getItem(folderKey));
    return Array.isArray(kept) ? kept.filter((name) => name && typeof name === "string" && name !== bin) : [];
  } catch { return []; }
}
function keepFolders(names) {
  try { localStorage.setItem(folderKey, JSON.stringify([...new Set(names)])); } catch {}
}
function folderNames() {
  const names = new Set();
  for (let name of [...keptFolders(), ...[...cards.values()].map((row) => row.folder)])
    for (; name && name !== bin; name = parentOf(name)) names.add(name);
  // 親のすぐ下に子が続く順。「2学期」は「10学期」より前。スタンプのフォルダは、ふだんのフォルダの後ろ。
  return [...names].sort((a, b) => {
    if (inStampShelf(a) !== inStampShelf(b)) return inStampShelf(a) ? 1 : -1;
    const x = a.split(sep), y = b.split(sep);
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      const d = x[i].localeCompare(y[i], "ja", { numeric: true }) || (x[i] < y[i] ? -1 : x[i] > y[i] ? 1 : 0);
      if (d) return d;
    }
    return x.length - y.length;
  });
}
// 中をたたんだフォルダ。この端末の設定にだけ残す。
const shutKey = "sora.shut.v1";
let shut = new Set();
try { shut = new Set(JSON.parse(localStorage.getItem(shutKey)) || []); } catch {}
function showFolders() {
  const names = folderNames(), all = [...cards.values()], rows = all.filter((row) => row.folder !== bin), binned = all.length - rows.length;
  if (shelf === bin) sorting = false;
  if (shelf && !names.includes(shelf) && !(shelf === bin && binned) || shelf === null && !names.length) shelf = "";
  const look = (value) => {
    shelf = value;
    unchoose();
    $("home").scrollTop = 0;
    showFolders();
  };
  const chip = (label, value, count = "") => {
    const b = document.createElement("button"), text = document.createElement("span");
    text.textContent = count ? label + " " : label;
    b.append(text);
    if (count) {
      const many = document.createElement("small");
      many.textContent = count;
      b.append(many);
    }
    b.className = "folder";
    if (value !== null) b.dataset.into = value;
    b.setAttribute("aria-pressed", String(shelf === value));
    b.onclick = () => look(value);
    return b;
  };
  const branches = names.filter((name) => names.some((v) => parentOf(v) === name));
  const branch = (name) => {
    const line = document.createElement("div"), b = chip(leafOf(name), name);
    line.className = "branch";
    line.style.setProperty("--deep", depthOf(name) - 1);
    line.append(b);
    if (branches.includes(name)) {
      const fold = document.createElement("button"), open = !shut.has(name);
      fold.className = "fold";
      fold.setAttribute("aria-expanded", String(open));
      fold.setAttribute("aria-label", "「" + leafOf(name) + "」の中を" + (open ? "たたむ" : "開く"));
      fold.append(iconOf("chevron-right"));
      fold.onclick = () => {
        if (open) shut.add(name);
        else shut.delete(name);
        try { localStorage.setItem(shutKey, JSON.stringify([...shut].filter((v) => names.includes(v)))); } catch {}
        // 見ているフォルダがたたまれたら、見えている親に移る。
        if (open && shelf !== name && within(shelf, name)) look(name);
        else showFolders();
      };
      line.prepend(fold);
    }
    return line;
  };
  const hidden = (name) => { for (let v = parentOf(name); v; v = parentOf(v)) if (shut.has(v)) return true; };
  const fresh = document.createElement("button");
  fresh.id = "newFolder";
  fresh.dataset.into = "";
  fresh.textContent = "＋ フォルダを作る";
  fresh.onclick = () => newFolder();
  const organize = $("sortBooks"), scrolled = $("folders").scrollTop;
  organize.textContent = sorting ? "選択を終える" : "選択";
  organize.setAttribute("aria-pressed", String(sorting));
  // 選んでいる間は、いつも見える帯の中に「完了」を置く。
  $(sorting ? "shelfTools" : "finder").append(organize);
  $("folders").classList.toggle("deep", !!branches.length);
  $("folders").replaceChildren(chip("ホーム", ""), ...names.filter((name) => !inStampShelf(name) && !hidden(name)).map(branch),
    ...(names.length ? [chip("すべてのノート", null)] : []), ...names.filter((name) => inStampShelf(name) && !hidden(name)).map(branch), ...(binned ? [chip("ゴミ箱", bin, binned)] : []), fresh);
  $("folders").scrollTop = scrolled;
  const inside = !!shelf && shelf !== bin, up = $("upFolder");
  up.lastChild.textContent = inside ? leafOf(parentOf(shelf)) || "ホーム" : "";
  up.dataset.into = inside ? parentOf(shelf) : "";
  up.onclick = () => look(parentOf(shelf));
  // 見ている所のすぐ中にあるフォルダを、ノートの前に札で並べる。「スタンプ」は、ゴミ箱と同じで左の列にだけ出す。
  for (const el of [...$("grid").querySelectorAll(".tile")]) el.remove();
  $("grid").prepend(...(shelf === null || shelf === bin ? [] : names.filter((name) => parentOf(name) === shelf && name !== stampShelf)).map((name) => {
    const b = document.createElement("button"), face = document.createElement("span"), title = document.createElement("strong"), what = document.createElement("small");
    const notes = rows.filter((row) => row.folder === name).length, more = names.filter((v) => parentOf(v) === name).length;
    b.className = "tile";
    b.dataset.into = name;
    face.className = "cover";
    face.append(iconOf("folder"));
    title.textContent = leafOf(name);
    what.textContent = [notes ? notes + "冊" : "", more ? "フォルダ" + more : ""].filter(Boolean).join(" ・ ") || "空";
    b.append(face, title, what);
    b.onclick = () => {
      if (!sorting) return look(name);
      if (filing) return;
      if (!chosenFolders.delete(name)) chosenFolders.add(name);
      showSorting();
    };
    return b;
  }));
  lucide.createIcons();
  $("shelfTools").hidden = !sorting && shelf !== bin;
  chosenFolders = new Set([...chosenFolders].filter((name) => names.includes(name)));
  for (const to of [$("shelfTo"), $("menuTo")]) to.replaceChildren(new Option("フォルダへ移す", ""), ...(names.length ? [new Option("ホーム（フォルダから出す）", "-")] : []),
    ...names.map((name) => new Option(name, "=" + name)), new Option("新しいフォルダ…", "+"));
  showSorting();
  findBooks();
}
$("sortBooks").onclick = () => {
  if (filing) return;
  if (!sorting && (cutPage || awayCut)) return shelfNote("貼り付けるかカットを取り消してから分けてください。");
  sorting = !sorting;
  unchoose();
  shelfNote("");
  showFolders();
};
const iconOf = (name) => {
  const i = document.createElement("i");
  i.dataset.lucide = name;
  return i;
};
// スタンプのノートは、いつも「スタンプ」の中に置く。それが入っているフォルダも、外へは出さない。
const holdsStamps = (name) => name === stampShelf || [...cards.values()].some((row) => row.stamps && within(row.folder, name));
const stampsOnly = (rows, folders) => rows.length + folders.length > 0 && rows.every((row) => row.stamps) && folders.every(holdsStamps);
const rowsOf = (ids) => [...cards.values()].filter((row) => ids.includes(row.id));
// 行き先の一覧で、選んでも何も起きない所（見出し・もう入っている所・自分の中）は薄くして、押せなくする。
function greyPlaces(select, rows, folders) {
  const stay = stampsOnly(rows, folders);
  for (const o of select.options) {
    const to = o.value === "-" ? "" : o.value.slice(1);
    o.disabled = !o.value || o.value !== "+" && (stay && !inStampShelf(to) || folders.some((name) => within(to, name)) ||
      rows.every((row) => (row.folder || "") === to) && folders.every((name) => parentOf(name) === to));
  }
}
function showSorting() {
  const inBin = shelf === bin, books = chosenBooks.size, folders = chosenFolders.size, none = !books && !folders;
  for (const [el, row] of cards) {
    if (sorting || inBin) el.setAttribute("aria-pressed", String(chosenBooks.has(row.id)));
    else el.removeAttribute("aria-pressed");
  }
  for (const el of $("grid").querySelectorAll(".tile")) {
    if (sorting) el.setAttribute("aria-pressed", String(chosenFolders.has(el.dataset.into)));
    else el.removeAttribute("aria-pressed");
  }
  $("grid").classList.toggle("choosing", sorting || inBin);
  $("shelfCount").textContent = none ? "選んでください（横になぞると、まとめて）" : [books ? books + "冊" : "", folders ? "フォルダ" + folders + "つ" : ""].filter(Boolean).join("と") + "を選択中";
  $("shelfNone").hidden = none;
  $("shelfTo").value = "";
  greyPlaces($("shelfTo"), [...cards.values()].filter((row) => chosenBooks.has(row.id)), [...chosenFolders]);
  $("shelfTo").hidden = $("shelfCopy").hidden = $("shelfPast").hidden = $("shelfBin").hidden = inBin;
  $("shelfName").hidden = inBin;
  $("shelfName").disabled = books + folders !== 1;
  $("shelfPast").disabled = books !== 1 || folders > 0;
  $("shelfCopy").disabled = !books || folders > 0;
  $("shelfTo").disabled = $("shelfBin").disabled = $("binBack").disabled = $("binPurge").disabled = none;
  $("binBack").hidden = $("binPurge").hidden = !inBin;
}
let noteTimer = 0;
function shelfNote(text, undo = null) {
  $("shelfMessage").textContent = text;
  // 書く画面と同じ、画面の下の決まった所に出す。一覧は動かさない。戻せる時は長めに残す。
  clearTimeout(noteTimer);
  if (text) noteTimer = setTimeout(() => shelfNote(""), undo ? 30000 : 9000);
  unfile = undo;
  $("shelfUndo").hidden = !undo;
}
function canFile() {
  if (filing) return false;
  if (cutPage || awayCut) shelfNote("貼り付けるかカットを取り消してから分けてください。");
  return !cutPage && !awayCut;
}
// 保存が済むまで画面の分類は変えない。戻せるのは直前の1回だけ。
// folders は、この後に残すフォルダの名前。渡さない時は、ノートが出ていったフォルダも空のまま残す。
async function fileInto(places, text, undoing = false, folders = null) {
  if (!canFile()) return false;
  for (const row of rowsOf([...places.keys()])) {
    const to = places.get(row.id);
    if (row.stamps && to !== bin && !inStampShelf(to)) places.set(row.id, stampShelf);
  }
  const before = new Map([...cards.values()].filter((row) => places.has(row.id)).map((row) => [row.id, row.folder || ""]));
  before.folders = keptFolders();
  const names = folders || [...before.folders, ...[...before.values()].filter((name) => name && name !== bin)];
  filing = true;
  $("home").inert = true;
  try {
    if (places.size) await fileBooks(await steadyLink(), places);
    keepFolders(names);
    unchoose();
    await library();
    shelfNote(text, undoing ? null : before);
    return true;
  } catch {
    shelfNote("保存できませんでした。分類は変わっていません。");
    return false;
  } finally {
    filing = false;
    $("home").inert = false;
  }
}
// フォルダの名前や場所を変える。中のノートとフォルダも一緒に動く。
// moves は [前の名前, 新しい名前] の組。ids があれば、そのノートも一緒に into へ移す。
async function moveFolders(moves, text, ids = [], into = "") {
  if (!canFile()) return;
  const names = folderNames(), inside = names.filter((name) => moves.some(([from]) => within(name, from))), to = moves.map((v) => v[1]);
  if (to.includes(stampShelf)) return shelfNote("「スタンプ」は、スタンプ用に決まったフォルダの名前です。");
  if (new Set(to).size < to.length || to.some((name) => names.includes(name))) return shelfNote("同じ名前のフォルダがあります。");
  if (moves.some(([from, next]) => Math.max(...inside.filter((name) => within(name, from)).map(depthOf)) - depthOf(from) + depthOf(next) > deepest)) return shelfNote("フォルダは" + deepest + "段までです。");
  const change = (name) => {
    const [from, next] = moves.find((v) => within(name, v[0])) || [];
    return from ? next + name.slice(from.length) : name;
  };
  const was = shelf, rows = [...cards.values()], left = rows.filter((row) => ids.includes(row.id) && row.folder).map((row) => row.folder);
  if (shelf) shelf = change(shelf);
  const places = new Map(rows.filter((row) => moves.some(([from]) => within(row.folder, from))).map((row) => [row.id, change(row.folder)]));
  for (const id of ids) places.set(id, into);
  if (await fileInto(places, text, false, [...keptFolders(), ...inside, ...left].map(change))) return;
  shelf = was;
  showFolders();
}
const moveFolder = (from, to, text) => moveFolders([[from, to]], text);
// 選んだノートとフォルダを、まとめて移す。into は行き先のフォルダ。"" はホーム、bin はゴミ箱。
function relocate(ids, folders, into) {
  if (into === bin) return throwAway(ids, folders);
  let tail = "";
  if (!inStampShelf(into)) {
    const stay = rowsOf(ids).filter((row) => row.stamps).map((row) => row.id), held = folders.filter(holdsStamps);
    if (stay.length + held.length) {
      ids = ids.filter((id) => !stay.includes(id));
      folders = folders.filter((name) => !held.includes(name));
      if (!ids.length && !folders.length) return shelfNote("スタンプのノートは、いつも「スタンプ」フォルダに入ります。");
      tail = "スタンプのノートは「スタンプ」に残しました。";
    }
  }
  if (folders.some((name) => within(into, name))) return shelfNote("自分の中のフォルダには入れられません。");
  const place = into ? "「" + leafOf(into) + "」" : "", tops = folders.filter((name) => parentOf(name) !== into);
  const moving = [...cards.values()].filter((row) => ids.includes(row.id) && (row.folder || "") !== into).map((row) => row.id);
  if (!moving.length && !tops.length) return shelfNote(folders.length || !into ? "もうそこにあります。" : "もう" + place + "に入っています。");
  shut.delete(into);
  if (!tops.length) return fileInto(new Map(moving.map((id) => [id, into])), moving.length + "冊を" + (into ? place + "に移しました。" : "フォルダから出しました。") + tail);
  const what = moving.length ? moving.length + "冊とフォルダ" + tops.length + "つを" : tops.length > 1 ? "フォルダ" + tops.length + "つを" : "「" + leafOf(tops[0]) + "」を";
  return moveFolders(tops.map((name) => [name, under(into, leafOf(name))]), what + (into ? place + "の中に移しました。" : "いちばん上に出しました。") + tail, moving, into);
}
// 行き先を選んだら、すぐ移す。直後なら「元に戻す」で戻せる。
$("shelfTo").onchange = () => {
  const to = $("shelfTo").value;
  $("shelfTo").value = "";
  if (chosenBooks.size + chosenFolders.size) sendTo(to, [...chosenBooks], [...chosenFolders]);
};
function sendTo(to, ids, folders) {
  if (!to) return;
  if (to === "+") return void newFolder(ids, folders);
  relocate(ids, folders, to === "-" ? "" : to.slice(1));
}
// 長押しした指を離すと、その分のクリックが、開いたばかりのメニューに届く。メニューの上で押し始めたクリックだけを受ける。
let menuPressed = false;
$("folderMenu").addEventListener("pointerdown", () => { menuPressed = true; }, true);
$("folderMenu").addEventListener("click", (e) => {
  if (e.detail && !menuPressed) e.stopImmediatePropagation();
}, true);
closeOutside($("folderMenu"));
// ノートかフォルダの、1つ分のメニュー。長押しして離すか、フォルダの名前の横の「⋯」で出す。
let picked = null;
function itemMenu(what, x, y) {
  const menu = $("folderMenu"), row = what.row;
  if (filing || menu.open) return;
  picked = what;
  $("menuTitle").textContent = row ? row.title : leafOf(what.folder);
  $("menuCopy").hidden = $("menuPast").hidden = !row;
  // 「スタンプ」は決まったフォルダ。できるのは、中のノートごとゴミ箱に入れることだけ。
  const fixed = what.folder === stampShelf;
  $("shelfRename").hidden = $("menuTo").parentElement.hidden = fixed;
  $("shelfDissolve").hidden = !!row || fixed;
  $("menuBinLabel").textContent = row ? "ゴミ箱に入れる" : "中のノートごとゴミ箱に入れる";
  $("menuTo").value = "";
  greyPlaces($("menuTo"), row ? [row] : [], row ? [] : [what.folder]);
  menuPressed = false;
  present(menu);
  const r = boxOf(menu), wide = innerWidth / unit, high = innerHeight / unit;
  menu.style.left = Math.max(8, Math.min(wide - (r.right - r.left) - 8, x)) + "px";
  menu.style.top = Math.max(8, Math.min(high - (r.bottom - r.top) - 8, y)) + "px";
}
$("folderMore").onclick = () => {
  const box = boxOf($("folderMore"));
  itemMenu({ folder: shelf }, box.left, box.bottom + 6);
};
$("menuTo").onchange = () => {
  const to = $("menuTo").value;
  $("folderMenu").close();
  sendTo(to, picked.row ? [picked.row.id] : [], picked.row ? [] : [picked.folder]);
};
$("menuCopy").onclick = () => { $("folderMenu").close(); copyNotes([picked.row.id]); };
$("menuPast").onclick = () => { $("folderMenu").close(); showPast(picked.row); };
$("menuBin").onclick = () => {
  $("folderMenu").close();
  throwAway(picked.row ? [picked.row.id] : [], picked.row ? [] : [picked.folder]);
};
$("shelfName").onclick = () => {
  const row = [...cards.values()].find((v) => chosenBooks.has(v.id));
  if (chosenBooks.size + chosenFolders.size === 1) rename(row ? { row } : { folder: [...chosenFolders][0] });
};
$("shelfRename").onclick = () => {
  $("folderMenu").close();
  rename(picked);
};
async function rename({ row, folder: from }) {
  if (filing || !row && (!from || from === bin || from === stampShelf)) return;
  if (row) {
    const answer = await ask("ノートの名前を変える", [], row.title, null, false, "変える");
    if (!answer || filing || answer[0] === row.title || $("home").hidden) return;
    return nameNote(row.id, answer[0], row.title);
  }
  $("title").placeholder = "フォルダの名前";
  const answer = await ask("フォルダの名前を変える", [], leafOf(from), null, false, "変える"), typed = folderName($("title").value);
  $("title").placeholder = "ノート名";
  if (!answer || !folderNames().includes(from) || typed === leafOf(from)) return;
  if (!typed) return shelfNote("名前が無いため、変えていません。");
  if (typed === bin) return shelfNote("「ゴミ箱」はフォルダの名前に使えません。");
  return moveFolder(from, under(parentOf(from), typed), "「" + leafOf(from) + "」を「" + typed + "」に変えました。");
}
async function nameNote(id, title, was, undoing = false) {
  if (!canFile()) return;
  filing = true;
  $("home").inert = true;
  let text = undoing ? "名前を元に戻しました。" : "「" + was + "」を「" + title + "」に変えました。", done = false;
  try {
    await nameBook(await steadyLink(), id, title);
    unchoose();
    done = true;
  } catch { text = "保存できませんでした。名前は変わっていません。"; }
  await library();
  shelfNote(text, done && !undoing ? () => nameNote(id, was, title, true) : null);
  filing = false;
  $("home").inert = false;
}
$("shelfDissolve").onclick = async () => {
  $("folderMenu").close();
  const from = picked.folder;
  if (!from || from === bin || from === stampShelf || !canFile()) return;
  // 中のノートとフォルダは、1つ上へ出す。
  const was = shelf, up = parentOf(from), change = (name) => name === from ? up : within(name, from) ? under(up, name.slice(from.length + sep.length)) : name;
  const inside = folderNames().filter((name) => within(name, from));
  if (inside.some((name) => name !== from && change(name) === stampShelf)) return shelfNote("「スタンプ」は、スタンプ用に決まったフォルダの名前です。中のフォルダの名前を変えてから、なくしてください。");
  if (shelf) shelf = change(shelf);
  if (await fileInto(new Map([...cards.values()].filter((row) => within(row.folder, from)).map((row) => [row.id, change(row.folder)])),
    "「" + leafOf(from) + "」をなくしました。ノートは残っています。", false, [...keptFolders(), ...inside].map(change).filter(Boolean))) return;
  shelf = was;
  showFolders();
};
// 前にいたフォルダは、この端末の設定にだけ残す。分からなくなったら、ホームに戻す。
const binKey = "sora.bin.v1";
function binPlaces() {
  try {
    const kept = JSON.parse(localStorage.getItem(binKey));
    return kept && typeof kept === "object" && !Array.isArray(kept) ? kept : {};
  } catch { return {}; }
}
// フォルダを入れる時は、中のノートを全部入れて、フォルダの名前を消す。「元に戻す」か「元の場所に戻す」で、フォルダごと戻る。
async function throwAway(ids, folders = []) {
  if (!canFile()) return;
  const places = binPlaces(), gone = (name) => folders.some((from) => within(name, from));
  const rows = [...cards.values()].filter((row) => row.folder !== bin && (ids.includes(row.id) || gone(row.folder)));
  if (!rows.length && !folders.length) return shelfNote("もうそこにあります。");
  for (const row of rows) {
    if (row.folder) places[row.id] = row.folder;
    else delete places[row.id];
  }
  try { localStorage.setItem(binKey, JSON.stringify(places)); } catch {}
  const was = shelf, one = folders.length === 1 && !ids.length ? "「" + leafOf(folders[0]) + "」" : "フォルダ" + folders.length + "つ";
  if (gone(shelf)) shelf = parentOf(folders.find((from) => within(shelf, from)));
  if (await fileInto(new Map(rows.map((row) => [row.id, bin])),
    !folders.length ? rows.length + "冊をゴミ箱に入れました。自動では消えません。" : !rows.length ? "空の" + (one[0] === "「" ? "フォルダ" : "") + one + "をなくしました。"
      : one + "をなくし、" + rows.length + "冊をゴミ箱に入れました。自動では消えません。",
    false, [...keptFolders(), ...rows.map((row) => row.folder).filter(Boolean)].filter((name) => !gone(name)))) return;
  shelf = was;
  showFolders();
}
$("shelfBin").onclick = () => throwAway([...chosenBooks], [...chosenFolders]);
$("shelfNone").onclick = () => {
  unchoose();
  showSorting();
};
$("binAll").onclick = () => {
  const ids = [...cards].filter(([el]) => !el.hidden).map(([, row]) => row.id), folders = sorting ? [...$("grid").querySelectorAll(".tile:not([hidden])")].map((el) => el.dataset.into) : [];
  const all = chosenBooks.size === ids.length && chosenFolders.size === folders.length;
  chosenBooks = new Set(all ? [] : ids);
  chosenFolders = new Set(all ? [] : folders);
  showSorting();
};
$("binBack").onclick = () => {
  const places = binPlaces();
  fileInto(new Map([...chosenBooks].map((id) => [id, typeof places[id] === "string" ? places[id] : ""])), chosenBooks.size + "冊を元の場所に戻しました。");
};
$("binPurge").onclick = async () => {
  if (filing) return;
  if (clip || cutPage || awayCut) return shelfNote("コピーかカットを解除してから削除してください。");
  const rows = [...cards.values()].filter((row) => chosenBooks.has(row.id));
  if (!rows.length || !confirm((rows.length === 1 ? "「" + rows[0].title + "」" : rows.length + "冊") + "を完全に削除します。前の状態も一緒に消え、元には戻せません。よいですか？")) return;
  filing = true;
  $("home").inert = true;
  let text;
  try {
    const ids = rows.map((row) => row.id);
    stopChecking();
    text = (await purgeBooks(await steadyLink(), rows.map((row) => [row.id, row.revision]), await historyFiles(ids).catch(() => null))) + "冊を完全に削除しました。";
    await forgetHistory(ids).catch(clearHistory);
    // 消したノートの、打ちかけの文字の控えも残さない。
    dropDrafts(ids);
    unchoose();
  } catch (error) {
    text = error?.name === "VersionError" ? "ノートが変わっていたため、削除を中止しました。" : "削除できませんでした。ノートは残っています。";
  }
  await library();
  shelfNote(text);
  filing = false;
  $("home").inert = false;
};
// 前の状態。一覧に戻るたびに裏で残した写しから選び、別のノートとして開く。今のノートは変えない。
const pastDialog = document.createElement("div");
pastDialog.innerHTML = '<dialog id="pastDialog" aria-labelledby="pastTitle"><div class="line"><h2 id="pastTitle">前の状態</h2><span class="grow"></span><button id="closePast" autofocus>閉じる</button></div><p id="pastNote" role="status"></p><div id="pastList"></div></dialog>';
document.body.append(pastDialog);
$("closePast").onclick = () => $("pastDialog").close();
const pastTime = (time) => new Date(time).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
$("shelfPast").onclick = () => {
  if (chosenBooks.size === 1) showPast([...cards.values()].find((v) => chosenBooks.has(v.id)));
};
async function showPast(row) {
  if (filing || !row) return;
  let list = null;
  try { list = (await historyOf(row.id)).filter((v) => v.revision !== row.revision); } catch {}
  if (filing || $("pastDialog").open || $("home").hidden) return;
  $("pastTitle").textContent = "「" + row.title + "」の前の状態";
  $("pastNote").textContent = !list ? "読み取れませんでした。ノートはそのままです。"
    : list.length ? "選ぶと、別のノートとして開きます。今のノートは変わりません。"
    : "まだありません。書いて一覧に戻るたびに、その時の状態をこの端末に残します。";
  $("pastList").replaceChildren(...(list || []).map((v) => {
    const b = document.createElement("button"), when = document.createElement("strong"), what = document.createElement("small");
    when.textContent = pastTime(v.time);
    what.textContent = v.count + "ページ ・ " + v.strokes.toLocaleString("ja-JP") + "画";
    b.append(when, what);
    b.onclick = async () => {
      if (filing) return;
      filing = true;
      $("pastDialog").close();
      $("home").inert = true;
      let text;
      try {
        await openPast(await steadyLink(), v.key, row.title.slice(0, 55) + "（" + pastTime(v.time) + "の状態）");
        text = "前の状態を、別のノートとして一覧に出しました。";
        unchoose();
      } catch { text = "前の状態を開けませんでした。今のノートはそのままです。"; }
      await library();
      shelfNote(text);
      filing = false;
      $("home").inert = false;
    };
    return b;
  }));
  present($("pastDialog"));
}
$("shelfCopy").onclick = () => copyNotes([...chosenBooks]);
async function copyNotes(ids) {
  if (filing || !ids.length) return;
  filing = true;
  $("home").inert = true;
  let text;
  try {
    text = (await copyBooks(await steadyLink(), ids)).length + "冊を複製しました。";
    unchoose();
  } catch { text = "複製できませんでした。元のノートはそのままです。"; }
  await library();
  shelfNote(text);
  filing = false;
  $("home").inert = false;
}
$("shelfUndo").onclick = () => typeof unfile === "function" ? unfile() : fileInto(unfile, "元に戻しました。", true, unfile.folders);
// 名前を聞いてフォルダを作る。ids や folders があれば、それを入れる。
async function newFolder(ids = [], folders = []) {
  if (filing) return;
  $("title").placeholder = "フォルダの名前";
  // スタンプだけを入れるフォルダは、「スタンプ」の中に作る。
  const stay = stampsOnly(rowsOf(ids), folders), seen = shelf && shelf !== bin && depthOf(shelf) < deepest ? shelf : "";
  const inside = stay && !inStampShelf(seen) ? stampShelf : seen;
  const answer = await ask(stay ? "「" + leafOf(inside) + "」の中にフォルダを作る" : "フォルダを作る", inside && !stay ? ["「" + leafOf(inside) + "」の中に作る", "いちばん上に作る"] : [], "", null, false, "作る");
  const leaf = folderName($("title").value), name = leaf && under(stay || answer?.[1] === 0 ? inside : "", leaf);
  $("title").placeholder = "ノート名";
  if (!answer) return;
  if (!leaf) return shelfNote("名前が無いため、フォルダは作っていません。");
  if (leaf === bin) return shelfNote("「ゴミ箱」はフォルダの名前に使えません。");
  const known = folderNames().includes(name);
  if (name === stampShelf && !known) return shelfNote("「スタンプ」は、スタンプを登録すると自動でできます。");
  if (folders.length) {
    if (known) return shelfNote("同じ名前のフォルダがあります。");
    return relocate(ids, folders, name);
  }
  if (ids.length) return relocate(ids, [], name);
  if (known) return shelfNote("同じ名前のフォルダがあります。");
  keepFolders([...keptFolders(), name]);
  shut.delete(parentOf(name));
  showFolders();
  shelfNote("「" + leaf + "」を作りました。ノートを長押しして、フォルダの上へ動かすと入ります。");
}
// 選んでいる間は、横へなぞった所をまとめて選ぶ。選んである所からなぞり始めると、まとめて外す。
// items は選べる札を並びの順に返す（選んでいない時は null）。change(札, 選ぶか) の後に done を呼ぶ。
// 縦に動かせば、いつもどおり送れる。リスト表示では、左の絵の上から縦にもなぞれる。
function sweepable(area, scroller, items, chosen, change, done) {
  let start = null, sweep = null, swallow = false, frame = 0;
  const hit = (x, y) => document.elementFromPoint(x, y)?.closest("button");
  function reach() {
    const { list, from, was, on, x, y } = sweep, at = list.indexOf(hit(x, y));
    if (at >= 0) sweep.at = at;
    const [a, b] = [Math.min(from, sweep.at), Math.max(from, sweep.at)];
    list.forEach((el, i) => change(el, i >= a && i <= b ? on : was[i]));
    done();
  }
  // 上下の端に近づけると送る。
  function edge() {
    if (!sweep) return;
    // 上に張り付いている帯の下を、上の端とみなす。
    const lids = [...scroller.querySelectorAll(":scope > header, #shelfTop")].map((el) => boxOf(el).bottom);
    const r = boxOf(scroller), y = sweep.y / unit, top = Math.max(r.top, boxOf(area).top, ...lids), by = y < top + 44 ? -8 : y > r.bottom - 54 ? 8 : 0, was = scroller.scrollTop;
    if (by) scroller.scrollTop += by;
    if (scroller.scrollTop !== was) reach();
    frame = requestAnimationFrame(edge);
  }
  function stop() {
    start = sweep = null;
    cancelAnimationFrame(frame);
  }
  area.addEventListener("pointerdown", (e) => {
    swallow = false;
    if (sweep) return;
    stop();
    const el = e.target.closest("button"), list = e.isPrimary && !(e.pointerType === "mouse" && e.button) && items();
    if (list && list.includes(el)) start = { id: e.pointerId, el, list, x: e.clientX, y: e.clientY, any: !!e.target.closest('[data-view="list"] .cover') };
  });
  area.addEventListener("pointermove", (e) => {
    if (start?.id === e.pointerId) {
      const dx = Math.abs(e.clientX - start.x) / unit, dy = Math.abs(e.clientY - start.y) / unit;
      if (Math.hypot(dx, dy) <= 8) return;
      const { id, el, list, any } = start;
      start = null;
      if (dy > dx && !any || area.querySelector(".lifted, .along")) return;
      sweep = { id, list, from: list.indexOf(el), at: list.indexOf(el), was: list.map(chosen), on: !chosen(el) };
      swallow = true;
      try { area.setPointerCapture(id); } catch {}
      frame = requestAnimationFrame(edge);
    }
    if (sweep?.id !== e.pointerId) return;
    Object.assign(sweep, { x: e.clientX, y: e.clientY });
    reach();
  });
  for (const type of ["pointerup", "pointercancel"]) area.addEventListener(type, (e) => {
    if ((sweep || start)?.id === e.pointerId) stop();
  });
  area.addEventListener("touchmove", (e) => { if (sweep && e.cancelable) e.preventDefault(); }, { passive: false });
  area.addEventListener("click", (e) => {
    if (swallow && e.detail) {
      e.stopPropagation();
      e.preventDefault();
    }
    swallow = false;
  }, true);
}
sweepable($("grid"), $("home"), () => (sorting || shelf === bin) && !filing ? [...$("grid").children].filter((el) => (cards.has(el) || el.matches(".tile")) && !el.hidden) : null,
  (el) => cards.has(el) ? chosenBooks.has(cards.get(el).id) : chosenFolders.has(el.dataset.into),
  (el, on) => { const kept = cards.has(el) ? chosenBooks : chosenFolders, key = cards.has(el) ? cards.get(el).id : el.dataset.into; if (on) kept.add(key); else kept.delete(key); }, showSorting);
// ノートかフォルダを長押しして持ち上げ、フォルダの上で離すと入る。選んだ物の1つを持ち上げると、まとめて動く。
// 動かさずに離した時は、その1つのメニューを出す。
{
  const grid = $("grid"), bar = $("folders"), tag = document.createElement("div"), face = document.createElement("span"), label = document.createElement("strong"), going = document.createElement("small");
  tag.append(face, label, going);
  let hold = null, lift = null, swallow = false;
  tag.id = "carried";
  const dropHold = () => { clearTimeout(hold?.timer); hold = null; };
  const holds = (b, x, y) => {
    const r = boxOf(b);
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  // 入れられるのは、左の列の行と、右に並ぶフォルダの札と、親へ戻るボタン。
  const spots = () => [...$("home").querySelectorAll("[data-into]")].filter((b) => !b.hidden);
  // スタンプのノートを持ち上げている間の、「スタンプ」の外。
  const out = (b) => lift.stay && b.id !== "newFolder" && b.dataset.into !== bin && !inStampShelf(b.dataset.into);
  const targetAt = (x, y) => spots().find((b) => bar.contains(b) === holds(bar, x, y) && holds(b, x, y));
  // フォルダが多い時は、上か下の端に近づけると送る。
  let slide = 0;
  function roll() {
    slide = 0;
    if (!lift) return;
    const { x, y } = lift, area = holds(bar, x, y) ? bar : $("home"), r = boxOf(area), top = area === bar ? r.top : r.top + 52;
    const by = area.scrollHeight <= area.clientHeight ? 0 : y < top + 44 ? -7 : y > r.bottom - 44 ? 7 : 0, was = area.scrollTop;
    if (!by) return;
    area.scrollTop += by;
    if (area.scrollTop !== was) follow(x, y);
  }
  function raise() {
    const { id, el, x, y } = hold, row = cards.get(el), folder = row ? "" : el.dataset.into;
    hold = null;
    if (!row && !folder || filing || cutPage || awayCut || $("home").inert) return;
    const many = row ? chosenBooks.has(row.id) : chosenFolders.has(folder);
    const ids = many ? [...chosenBooks] : row ? [row.id] : [], folders = many ? [...chosenFolders] : row ? [] : [folder], count = ids.length + folders.length;
    lift = { id, ids, folders, row, startX: x, startY: y, moved: false };
    swallow = true;
    try { (grid.contains(el) ? grid : bar).setPointerCapture(id); } catch {}
    if (!grid.contains(el)) el.classList.add("along");
    for (const [card, v] of cards) card.classList.toggle("along", ids.includes(v.id));
    for (const card of grid.querySelectorAll(".tile")) card.classList.toggle("along", folders.includes(card.dataset.into));
    // 表紙の写しか、フォルダの形を、指に付けて動かす。
    const old = row && el.querySelector("canvas"), copy = old ? document.createElement("canvas") : iconOf(row ? "file-text" : "folder");
    if (old) {
      copy.width = old.width;
      copy.height = old.height;
      copy.getContext("2d").drawImage(old, 0, 0);
    }
    face.replaceChildren(copy);
    label.textContent = count > 1 ? [ids.length ? ids.length + "冊" : "", folders.length ? "フォルダ" + folders.length + "つ" : ""].filter(Boolean).join("と") : row ? row.title : leafOf(folder);
    going.textContent = "";
    $("home").append(tag);
    lucide.createIcons();
    $("home").classList.add("dropping");
    // もう入っている所と、自分の中には、入れられる印を出さない。
    const homes = new Set([...[...cards.values()].filter((v) => ids.includes(v.id)).map((v) => v.folder || ""), ...folders.map(parentOf)]);
    lift.stay = stampsOnly(rowsOf(ids), folders);
    for (const b of spots()) b.classList.toggle("same", b.id !== "newFolder" && (out(b) || homes.size === 1 && homes.has(b.dataset.into) || folders.some((name) => within(b.dataset.into, name))));
    follow(x, y);
  }
  function follow(x, y) {
    // 指で隠れないように、指の上に出す。上の端では下に出す。
    const wide = innerWidth / unit, low = y < 190;
    tag.style.transform = "translate(" + Math.max(8, Math.min(wide - 148, x - 70)) + "px," + (low ? y + 34 : y - 24) + "px)" + (low ? "" : " translateY(-100%)");
    if (Math.hypot(x - lift.startX, y - lift.startY) > 8) lift.moved = true;
    Object.assign(lift, { x, y });
    const over = targetAt(x, y), into = over?.dataset.into;
    going.textContent = !lift.moved ? "" : !over ? "フォルダの上へ" : over.id === "newFolder" ? "新しいフォルダへ" : out(over) ? "ここには入りません" : over.matches(".same") ? "" : "→ " + (into ? leafOf(into) : "ホーム");
    for (const b of spots()) b.classList.toggle("over", b === over && !b.matches(".same"));
    slide ||= requestAnimationFrame(roll);
  }
  function lower(over, keep = false) {
    dropHold();
    if (!lift) return;
    const { ids, folders, row, moved, x, y } = lift, into = over?.dataset.into;
    lift = null;
    tag.remove();
    $("home").classList.remove("dropping");
    for (const b of $("home").querySelectorAll(".over")) b.classList.remove("over");
    for (const b of $("home").querySelectorAll(".along, .same")) b.classList.remove("along", "same");
    if (!moved) {
      if (keep && !sorting && shelf !== bin) itemMenu(row ? { row } : { folder: folders[0] }, x + 12, y + 12);
      return;
    }
    if (into === undefined || folders.includes(into)) return;
    if (over.id === "newFolder") return void newFolder(ids, folders);
    relocate(ids, folders, into);
  }
  for (const area of [grid, bar]) {
    area.addEventListener("pointerdown", (e) => {
      if (lift) return;
      swallow = false;
      dropHold();
      const el = e.target.closest(".book, .tile, .branch .folder");
      if (!el || el.matches(".empty") || !e.isPrimary || e.pointerType === "mouse" && e.button !== 0) return;
      hold = { id: e.pointerId, el, x: e.clientX / unit, y: e.clientY / unit, timer: setTimeout(raise, 400) };
    });
    area.addEventListener("pointermove", (e) => {
      const x = e.clientX / unit, y = e.clientY / unit;
      if (hold?.id === e.pointerId && Math.hypot(x - hold.x, y - hold.y) > 8) dropHold();
      if (lift?.id === e.pointerId) follow(x, y);
    });
    area.addEventListener("pointerup", (e) => {
      dropHold();
      if (lift?.id === e.pointerId) lower(targetAt(e.clientX / unit, e.clientY / unit), true);
    });
    area.addEventListener("pointercancel", (e) => {
      dropHold();
      if (lift?.id === e.pointerId) lower();
    });
    // 持ち上げている間だけ、Safariのスクロールを止める。離した後のタップでは、ノートを開かない。
    area.addEventListener("touchmove", (e) => { if (lift && e.cancelable) e.preventDefault(); }, { passive: false });
    area.addEventListener("contextmenu", (e) => e.preventDefault());
    area.addEventListener("click", (e) => {
      if (swallow && e.detail) e.stopPropagation();
      swallow = false;
    }, true);
  }
  addEventListener("resize", () => lower());
}
$("find").oninput = findBooks;
const receiptKey = "sora.checkedZip.v1";
function showBackupStatus(result) {
  let receipt;
  try {
    receipt = JSON.parse(window.localStorage.getItem(receiptKey));
  } catch {
    /* Storage can be unavailable. Keep the reminder visible. */
  }
  const checked = matchesLibrary(result, receipt?.editions);
  $("backupStatus").hidden = !result.rows.length || !!result.failed;
  // 一度も確かめていないか、変わってから1週間たったら、「バックアップ」に小さな印を付ける。文では急かさない。
  $("keep").classList.toggle("due", !$("backupStatus").hidden && !checked && !(Date.now() - receipt?.date < 7 * 86400000));
  $("backupMessage").textContent = checked
    ? "今のノートが全部入ったZIPを確かめました ・ " + new Date(receipt.date).toLocaleString("ja-JP")
    : lateBackup(result.rows, receipt);
}
// 前に確かめたZIPから、何冊が変わったか。控えを取り直すかを自分で決められるようにする。
function lateBackup(rows, receipt) {
  if (!Array.isArray(receipt?.editions) || !Number.isFinite(receipt.date))
    return "今のノートが全部入ったZIPは、まだ確かめていません。";
  const kept = new Set(receipt.editions), changed = editions(rows).filter((v) => !kept.has(v)).length;
  const days = Math.floor((Date.now() - receipt.date) / 86400000);
  return "前に確かめたのは" + new Date(receipt.date).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }) +
    (days > 0 ? "（" + days + "日前）" : "") + "。" +
    (changed ? "その後に増えたか変わったのは" + changed + "冊です。" : "その後に減ったノートがあります。");
}
$("checkZip").onclick = () =>
  pick(".zip,application/zip", async (file) => {
    busy("ZIPを確認しています。ノートの追加や変更は行いません。");
    try {
      const report = await (await backup()).inspectArchive(file);
      const snapshot = editions(report.rows);
      const summary =
        report.rows.length +
        "冊・" +
        report.pages +
        "ページ・添付" +
        report.attachments +
        "点。ZIPの破損検査を通過しました。\n";
      let current;
      try {
        current = await listBooks(steadyLink);
      } catch {
        notice.textContent =
          summary + "端末の一覧を読み取れず、照合できませんでした。";
        return;
      }
      const warnings = [];
      if (report.partial) warnings.push("全部のノートが入ったZIPか、確かめられません。");
      if (report.missing)
        warnings.push(
          report.missing + "冊で閲覧用PDFまたは筆跡SVGが不足しています。",
        );
      if (!matchesLibrary(current, snapshot))
        warnings.push("この後に書いたノートがあり、今の中身とは違います。");
      if (warnings.length) {
        notice.textContent =
          summary +
          warnings.join("\n") +
          "\nこのZIPも残し、「全部のノートをZIPに保存」をもう一度お試しください。";
      } else {
        notice.textContent =
          summary +
          "今のノートが全部入っています。PDFとSVGもあります。";
        try {
          window.localStorage.setItem(
            receiptKey,
            JSON.stringify({
              editions: snapshot,
              date: Date.now(),
            }),
          );
        } catch {
          notice.textContent += "\n確認日時を記録できませんでした。";
        }
      }
      showBackupStatus(current);
    } catch {
      notice.textContent =
        "このZIPは読めませんでした。前に保存したZIPも残しておいてください。ノートは変わっていません。";
    } finally {
      $("file").value = "";
      $("closeNotice").disabled = false;
    }
  });
for (const input of document.querySelectorAll("#paperOptions [name=tone]"))
  input.nextElementSibling.style.setProperty("--tone", paperColors[input.value]);

function ask(label, options, name, sheet, editing = false, go = "決定") {
  return new Promise((resolve) => {
    $("agree").textContent = go;
    $("modal").returnValue = "";
    $("heading").textContent = label;
    $("title").hidden = name === undefined;
    $("title").value = name || "";
    $("mode").replaceChildren(...options.map((o, i) => new Option(o, i)));
    $("paperOptions").hidden = !sheet;
    const fields = $("form").elements;
    if (sheet) {
      $("orientation").hidden = editing;
      fields.direction.value = sheet.portrait === true && !sheet.num ? "tall" : "wide";
      fields.pattern.value = sheet.dots ? "dots" : "plain";
      fields.tone.value = paperTone(sheet);
    }
    $("mode").hidden = !options.length;
    $("cancel").onclick = () => $("modal").close("");
    $("form").onsubmit = (e) => {
      e.preventDefault();
      $("modal").close("ok");
    };
    $("modal").onclose = () => {
      if (!$("modal").returnValue) return resolve(null);
      const title = $("title").value.trim() || "無題";
      if (!sheet) return resolve([title, +$("mode").value]);
      const settings = { dots: fields.pattern.value === "dots" };
      if (!editing && fields.direction.value === "tall") settings.portrait = true;
      if (editing || fields.tone.value !== "white") settings.tone = fields.tone.value;
      resolve([title, settings]);
    };
    // ほかに選ぶ物がある窓では、名前の欄を押すまでキーボードを出さない。横向きのiPadでは、用紙と「作る」が隠れるため。
    if ($("title").hidden || sheet || options.length > 2) present($("modal"));
    else $("modal").showModal();
    fitModal();
  });
}
// 名前を打つ窓は、画面のキーボードが出ている間、見えている所に収める。下のボタンはいつも見せる。
function fitModal() {
  const m = $("modal"), v = window.visualViewport, high = innerHeight / unit;
  const from = (v?.offsetTop || 0) / unit, seen = (v?.height || innerHeight) / unit, tight = m.open && seen < high - 80;
  m.classList.toggle("tight", tight);
  m.style.maxHeight = tight ? seen - 16 + "px" : "";
  m.style.margin = tight ? Math.max(8, from + (seen - m.offsetHeight) / 2) + "px auto auto" : "";
}
for (const event of ["resize", "scroll"]) window.visualViewport?.addEventListener(event, fitModal);
// 前に選んだ台紙を、この端末の設定に覚える。
const sheetKey = "sora.sheet.v1";
// 使う時に毎回読むので、読み直しは要らない。
roam(sheetKey, () => {});
function lastSheet() {
  try {
    const kept = JSON.parse(localStorage.getItem(sheetKey));
    if (kept && typeof kept === "object") return { dots: kept.dots !== false,
      ...(kept.portrait === true ? { portrait: true } : {}),
      ...(typeof kept.tone === "string" && Object.hasOwn(paperColors, kept.tone) && kept.tone !== "white" ? { tone: kept.tone } : {}) };
  } catch {}
  return { dots: true };
}
const memoTitle = (now = new Date()) =>
  now.getMonth() + 1 + "/" + now.getDate() + " " + now.getHours() + ":" + String(now.getMinutes()).padStart(2, "0") + "のメモ";
// 題名を付けなかった時は、日付と時刻を題名にする。後から一覧で見分けられる。
async function create() {
  $("title").placeholder = memoTitle();
  const choice = await ask("新規ノート", [], "", lastSheet(), false, "作る");
  const named = $("title").value.trim(), stamp = $("title").placeholder;
  $("title").placeholder = "ノート名";
  if (!choice) return;
  try { localStorage.setItem(sheetKey, JSON.stringify(choice[1])); } catch {}
  await beginNote(named || stamp, choice[1]);
}
// 窓を出さずに、前と同じ台紙ですぐ書き始める。
// 何も書かずに閉じたメモが残っていたら、それを今の題名で使い、白いノートを増やさない。
const quickKey = "sora.quick.v1";
let quickly = false;
$("quick").onclick = async () => {
  if (quickly) return;
  quickly = true;
  try {
    const title = memoTitle(), sheet = lastSheet(), blank = await blankMemo(sheet);
    if (!blank) {
      const id = await beginNote(title, sheet);
      try { localStorage.setItem(quickKey, JSON.stringify([id, title])); } catch {}
      return;
    }
    await openBook(blank);
    if (book?.id !== blank.id || $("editor").hidden || book.title === title) return;
    $("name").textContent = book.title = title;
    showBars();
    save();
    try { localStorage.setItem(quickKey, JSON.stringify([book.id, title])); } catch {}
  } finally { quickly = false; }
};
// 前の「すぐ書く」のノートが、題名も台紙もフォルダもそのままで、まだ白い時だけ返す。
async function blankMemo(sheet) {
  try {
    const [id, title] = JSON.parse(localStorage.getItem(quickKey)), row = [...cards.values()].find((v) => v.id === id);
    if (!row || row.title !== title || row.count !== 1 || (row.folder || "") !== (shelf && shelf !== bin ? shelf : "")) return null;
    const b = await db("books", id), [{ pageId, items, ...rest }] = b.pages;
    return b.title === title && b.pages.length === 1 && !b.pdf && !b.trash?.length && !items.length &&
      Object.keys(rest).length === Object.keys(sheet).length && Object.keys(sheet).every((k) => rest[k] === sheet[k]) ? b : null;
  } catch { return null; }
}
async function beginNote(title, settings) {
  const id = uid();
  await openBook({ id, title, ...(shelf && shelf !== bin ? { folder: shelf } : {}), pages: [{ ...settings, pageId: uid(), items: [] }] }, true);
  return id;
}
$("new").onclick = create;
function pick(accept, fn, many = false) {
  const f = $("file");
  f.value = "";
  f.accept = accept;
  f.multiple = many;
  f.onchange = () => {
    if (f.files[0]) takeFile(fn, many ? byName(f.files) : f.files[0]);
  };
  f.click();
}
const takeFile = (fn, f) => fn(f).catch((error) => {
  makeRoom();
  alert((error?.file ? "「" + error.file + "」が読み込めないので、どのPDFも入れていません。" : "読み込めません。") + "ファイル形式と空き容量を確認してください。");
});
async function pdf(file, quiet = false) {
  const lib = await import("./pdf.min.mjs");
  lib.GlobalWorkerOptions.workerSrc = new URL(
    "./pdf.worker.min.mjs",
    location.href,
  ).href;
  const job = lib.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
    // JPEGはブラウザ本体に読み解かせる（pdf.worker.min.mjs の先頭）。
    isImageDecoderSupported: true,
    cMapUrl: new URL("./cmaps/", location.href).href,
    cMapPacked: true,
  });
  job.onPassword = () => {
    job.destroy();
    if (!quiet) alert("パスワード付きPDFには未対応です");
  };
  return job.promise;
}
// 1冊で使うPDFをまとめて、1つのPDFのように扱う。ページの番号は、足した順に続けて数える（more の at が、その前までの枚数）。
// 前の版は続きの番号のページを描けないだけで、違うページを出すことは無い。
// あとから足したPDFは、そのページを描く時に開く。
async function bookPDF(b, quiet = false, first = null, read = (id) => db("files", id)) {
  if (!b.pdf) return null;
  const parts = [...(b.more || []).map(({ id, at }) => ({ id, at, doc: null })).sort((u, v) => v.at - u.at),
    { id: b.pdf, at: 0, doc: first || await pdf(await read(b.pdf), quiet) }];
  let closed = false;
  async function part(num) {
    const own = parts.find((v) => num > v.at);
    own.doc ??= (async () => pdf(await read(own.id), true))();
    try { return { d: await own.doc, at: own.at }; }
    catch (error) {
      own.doc = null;
      throw error;
    }
  }
  return {
    part,
    async getPage(num) {
      const { d, at } = await part(num);
      if (closed) throw Error("中止");
      return d.getPage(num - at);
    },
    // 次に足すPDFの番号の始まり。
    async end() {
      const { d, at } = await part(Infinity);
      return at + d.numPages;
    },
    join: (id, at, d) => parts.unshift({ id, at, doc: d }),
    destroy() {
      closed = true;
      return Promise.all(parts.map(async ({ doc: d }) => (await Promise.resolve(d).catch(() => null))?.destroy()));
    },
  };
}
// PDFの入れ先を選ぶ欄。一覧からは新しいノートか今あるノート、ノートの中からは場所だけを選ぶ。
const pdfPlace = document.createElement("div");
pdfPlace.id = "pdfPlace";
pdfPlace.hidden = true;
pdfPlace.innerHTML = '<fieldset id="pdfInto"><legend>入れ先</legend><div><label><input type="radio" name="into" value="new"><span>新しいノート</span></label>' +
  '<label><input type="radio" name="into" value="old"><span>今あるノートに足す</span></label></div></fieldset>' +
  '<select id="pdfNote" aria-label="足すノート"></select>' +
  '<fieldset id="pdfSpot"><legend>場所</legend><div><label><input type="radio" name="spot" value="first"><span>先頭</span></label>' +
  '<label><input type="radio" name="spot" value="next"><span id="pdfNext"></span></label>' +
  '<label><input type="radio" name="spot" value="last"><span>最後</span></label></div><small id="pdfHint">「続き」は、最後に開いていたページのすぐ次。</small></fieldset>' +
  '<small id="pdfMany"></small>';
$("title").before(pdfPlace);
const joinable = (b) => !b.stamps && b.folder !== bin;
// 足せるノート。最近開いた順に並べ、開いたことの無いものは日付の新しい順に続ける。
function notesToJoin() {
  const seen = readPlaces().map((p) => p[0]), turn = (b) => (seen.indexOf(b.id) + 1) || Infinity;
  return [...cards.values()].filter(joinable)
    .sort((a, b) => (turn(a) === turn(b) ? b.time - a.time : turn(a) - turn(b)));
}
// 足すノートの名前。フォルダを添え、それでも同じ名前が並ぶ時は、枚数と日付でも見分けられるようにする。
function namesToJoin(notes) {
  const names = notes.map((b) => b.title + (b.folder ? " ・ " + b.folder : ""));
  return names.map((name, i) => names.indexOf(name) === names.lastIndexOf(name) ? name
    : name + " ・ " + notes[i].count + "ページ ・ " + new Date(notes[i].time).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" }));
}
// into は初めに選んでおくノート、at は決まっている入れ場所（何ページ目の後ろか）。
async function askPDF(files, { home = false, into = null, at = null } = {}) {
  const many = files.length > 1, notes = home ? notesToJoin() : [], names = namesToJoin(notes), fields = $("form").elements;
  const asked = ask(home ? (many ? files.length + "つのPDFを読み込む" : "PDFを読み込む")
    : at === null ? "PDFのページを入れる" : at ? at + "ページ目の次にPDFを入れる" : "先頭にPDFを入れる",
    ["PDFと同じ用紙", "A4 横・左に配置 ＋ 右に白紙", "A4 横・左に配置 ＋ 右にドット方眼"], home ? files[0].name.replace(/\.pdf$/i, "") : undefined, null, false, home ? "読み込む" : "入れる");
  $("pdfNote").replaceChildren(...notes.map((b, i) => new Option(names[i], b.id)));
  const known = notes.some((b) => b.id === into);
  if (known) $("pdfNote").value = into;
  fields.into.value = home && !known ? "new" : "old";
  fields.spot.value = "next";
  $("pdfInto").hidden = !notes.length;
  $("pdfNext").textContent = home ? "続き" : "このページの次";
  const tell = pdfPlace.onchange = () => {
    const old = fields.into.value === "old";
    $("title").hidden = old || many;
    $("pdfNote").hidden = !home || !old;
    $("pdfHint").hidden = !home;
    $("pdfSpot").hidden = !old || at !== null;
    $("pdfMany").hidden = !many;
    $("pdfMany").textContent = old ? "PDFの名前の順に、続けて入れます。" : "PDF1つにつき、ノートを1冊作ります。題名はPDFの名前です。";
  };
  tell();
  pdfPlace.hidden = false;
  const choice = await asked;
  pdfPlace.hidden = true;
  return choice && { title: choice[0], kind: choice[1], spot: fields.spot.value, at,
    into: home && fields.into.value === "old" ? $("pdfNote").value : null };
}
// 開いているノートに、PDFのページを足す。元のPDFはそのまま持ち、書いたページは動かさない。
async function addPDF(files, at = null) {
  if (!ready || inserting || $("editor").inert || document.querySelector("dialog[open]")) return;
  const v = version, choice = await askPDF(files, { at });
  if (choice && v === version) await putPDF(files, choice);
}
// さっき入れたPDFのページ。10分の間は、下の知らせ・右上の「取り消す」・ページ一覧の「元に戻す」で、まとめてゴミ箱へ入れられる。
let lastPut = null;
const putPages = () => lastPut?.book === book && Date.now() - lastPut.time < 600000 ? lastPut.pages.filter((p) => book.pages.includes(p)) : [];
// 右上の「取り消す」で戻すのは、入れたページを開いていて、まだ何も書いていない間だけ。書いた物を巻き込まない。
const canTakeBack = () => !!lastPut && !history.length && !redo.length && !cutPage && !awayCut && putPages().includes(page) && putPages().every((p) => !p.items.length);
async function takeBackPut() {
  if (!ready || inserting || $("editor").inert || !canTakeBack() || !letGo()) return;
  const put = putPages(), { from } = lastPut, v = version;
  inserting = true;
  finish();
  $("editor").inert = true;
  try {
    if (!(await writer.flush()) || writer.dirty || v !== version) throw Error();
    const ids = pageNames(book.pages), named = (p) => ({ ...p, pageId: ids.get(p) || p.pageId });
    const pages = book.pages.filter((p) => !put.includes(p));
    const trash = [...(book.trash || []), ...toTrash(put.map((original) => ({ original, at: book.pages.indexOf(original) })), ids)];
    const { meta, conflict } = await commitBook(await steadyLink(), { ...book, pages: pages.map(named), trash: trash.map((entry) => ({ ...entry, page: named(entry.page) })) });
    Object.assign(book, meta);
    for (const [p, id] of ids) p.pageId = id;
    Object.assign(book, { pages, trash });
    lastPut = null;
    savedState(conflict ? "conflict" : "saved");
  } catch {
    say("保存できないため、取り消せませんでした。");
    return;
  } finally {
    $("editor").inert = false;
    inserting = false;
  }
  await show(Math.max(0, book.pages.indexOf(from)));
  say("入れたPDFの" + put.length + "ページを、ゴミ箱に入れました。");
}
async function putPDF(files, { spot, kind, at }) {
  if (!canUseClipboard()) return;
  const v = version, docs = [], put = [], from = page;
  inserting = true;
  finish();
  $("editor").inert = true;
  const first = at ?? (spot === "first" ? 0 : spot === "next" ? index + 1 : book.pages.length);
  let failed = null;
  try {
    // 全部読めると分かってから入れ始める。1つでも開けなければ、ノートは変えない。
    for (const f of files) {
      docs.push(await pdf(f).catch((error) => {
        // まとめて選んだ時は、どれが読めないのかを知らせる。
        throw files.length > 1 ? Object.assign(Error(), { file: f.name }) : error;
      }));
    }
    if (!(await writer.flush()) || writer.dirty || v !== version) throw Error();
    savedState("saving");
    for (const f of files) {
      const d = docs[0], key = uid(), start = doc ? await doc.end() : 0, to = first + put.length;
      const fresh = Array.from({ length: d.numPages }, (_, i) => ({ ...blank(kind === 2), num: start + i + 1, margin: !!kind }));
      const joined = doc ? { more: [...(book.more || []), { id: key, at: start }] } : { pdf: key };
      // 写しが保存できてから、画面のノートに足す。
      const { meta, conflict } = await commitBook(await steadyLink(),
        { ...book, ...joined, pages: [...book.pages.slice(0, to), ...fresh, ...book.pages.slice(to)] },
        { id: key, blob: f });
      docs.shift();
      Object.assign(book, meta, joined);
      book.pages.splice(to, 0, ...fresh);
      put.push(...fresh);
      if (doc) doc.join(key, start, d);
      else {
        doc = await bookPDF(book, true, d);
        if (rest?.book === book) rest.doc = doc;
      }
      if (conflict) savedState("conflict");
    }
  } catch (error) {
    failed = error;
  } finally {
    for (const d of docs) d.destroy();
    if (!writer.dirty) savedState("saved");
    $("editor").inert = false;
    inserting = false;
  }
  // 途中までしか入らなかった時も、入った分に合わせて出し直す。
  if (put.length) {
    lastPut = { book, pages: put, from, time: Date.now() };
    await show(first);
    showSteps();
    say("PDFの" + put.length + "ページを入れました。", takeBackPut);
  }
  if (failed) throw failed;
}
const isPDF = (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
// 「資料2」は「資料10」より前。
const byName = (files) => [...files].sort((a, b) => a.name.localeCompare(b.name, "ja", { numeric: true }));
$("pdf").onclick = () => pick("application/pdf", importPDF, true);
async function importPDF(files, into = null) {
  const a = await askPDF(files, { home: true, into });
  if (!a) return;
  if (loading || !$("editor").hidden) return;
  if (a.into) {
    // 開くと、最後に開いていたページが出る。「続き」はその次になる。
    await openBook({ id: a.into });
    if ($("editor").hidden) return;
    if (book.id !== a.into || !ready) throw Error();
    return await putPDF(files, a);
  }
  const many = files.length > 1, failed = [];
  $("home").inert = true;
  try {
    for (const f of files) {
      if (many) shelfNote("PDFを読み込んでいます… " + (files.indexOf(f) + 1) + " / " + files.length);
      let d;
      try {
        d = await pdf(f);
        const key = uid();
        const note = {
          id: uid(),
          title: many ? f.name.replace(/\.pdf$/i, "").trim() || "無題" : a.title,
          ...(shelf && shelf !== bin ? { folder: shelf } : {}),
          pdf: key,
          pages: Array.from({ length: d.numPages }, (_, i) => ({
            ...blank(a.kind === 2),
            num: i + 1,
            margin: !!a.kind,
          })),
        };
        const { meta } = await commitBook(await steadyLink(), note, {
          id: key,
          blob: f,
        });
        if (many) await d.destroy();
        else await openBook(meta, false, d);
      } catch (error) {
        await d?.destroy();
        if (!many) throw error;
        failed.push(f.name);
      }
    }
  } finally {
    $("home").inert = false;
  }
  if (!many) return;
  await library();
  shelfNote(files.length > failed.length ? files.length - failed.length + "冊のノートを作りました。" : "");
  if (failed.length) alert("読み込めなかったPDFがあります。\n" + failed.join("\n"));
}
// 「ファイル」などから引っ張ってきたPDFを受け取る。受け取らないと、Safariは画面をそのPDFに替えてしまう。
const carriesFile = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
// 落とす先。一覧の札の上ならそのノート、ページ一覧の札の上なら、その前か後ろ。
function dropSpot(e) {
  if (overview.open) {
    const el = e.target.closest?.("#pageGrid button");
    if (!el) return { at: book.pages.length };
    const r = el.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
    return { el, side: after ? "after" : "before", at: +el.value + after };
  }
  const el = e.target.closest?.(".book"), row = cards.get(el);
  return row && joinable(row) ? { el, side: "in", into: row.id } : {};
}
let aimed = null;
function showAim({ el, side } = {}) {
  if (aimed && aimed !== el) delete aimed.dataset.aim;
  aimed = el || null;
  if (el) el.dataset.aim = side;
}
document.addEventListener("dragover", (e) => {
  if (!carriesFile(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
  showAim(dropSpot(e));
});
document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) showAim(); });
document.addEventListener("drop", (e) => {
  showAim();
  if (!carriesFile(e)) return;
  e.preventDefault();
  const files = byName(e.dataTransfer.files), atHome = !$("home").hidden, onPages = overview.open, { into, at } = dropSpot(e);
  if (!files.length) return;
  const papers = files.every(isPDF);
  if (!papers && (atHome || onPages)) return alert("ここに入れられるのはPDFだけです。");
  if (!papers && files.length > 1) return alert("まとめて入れられるのはPDFだけです。画像は1枚ずつ入れてください。");
  if (!papers && !files[0].type.startsWith("image/")) return alert("ここに入れられるのは、PDFと画像だけです。");
  if (onPages) $("closeOverview").click();
  // 2画面では、落とした側のノートに入れる。
  const across = !atHome && rest?.desk.contains(e.target);
  if (across && swapPane()) {
    visiting = false;
    showPane();
  }
  if (document.querySelector("dialog[open]") || (atHome ? loading || $("home").inert : !canUseClipboard() || rest?.desk.contains(e.target)))
    return alert("今は入れられません。開いている窓を閉じるか、読み込みが終わってから、もう一度入れてください。");
  if (atHome) return takeFile((v) => importPDF(v, into), files);
  // ページ一覧に落とした時は、入った所を一覧で見せる。そこで「元に戻す」も押せる。
  if (papers) return takeFile(async (v) => {
    const before = lastPut;
    await addPDF(v, at);
    if (onPages && lastPut !== before) $("overview").click();
  }, files);
  takeFile(insert, files[0]);
});
function save() {
  return writer.edit();
}
// 開いているページ（と sheets）の中だけの変更。ノート全体は書き直さない。
const savePage = (...sheets) => writer.touch(0, page, ...sheets);
const makeWriter = (b) => inkSaver(linked, b, (state) => savedState(state, b));
function savedState(state, b = book) {
  showNext();
  if (state === "conflict") {
    if (b === book) $("name").textContent = b.title;
    showBars();
    alert(
      "別の画面で変更がありました。両方を残すため、編集中の内容を別のノートに保存しました。",
    );
    return;
  }
  // 自動でやり直している間は「未保存・再試行」を出したままにし、押せるようにしておく。
  if (state === "saving" && retrying && b && saveStates.get(b) === "failed") return;
  if (b) saveStates.set(b, state);
  if (state === "failed") planRetry();
  else if (state === "saved" && !dirtyWriters().length) {
    dropSpare();
    retries = 0;
  }
  showSaved();
  planVisit();
}
const dirtyWriters = () => [...new Set([writer, rest?.writer])].filter((w) => w?.dirty);
// 保存に失敗したら、押されなくても間を空けてやり直す。
let retryTimer = 0, retries = 0, retrying = false;
function planRetry() {
  clearTimeout(retryTimer);
  if (!retries) makeRoom();
  retryTimer = setTimeout(retrySave, [2000, 5000, 15000, 30000][Math.min(retries++, 3)]);
}
async function retrySave() {
  clearTimeout(retryTimer);
  if (document.hidden) return;
  // 書いている途中は、線の動きを優先して待つ。
  if (stroke) return planRetry();
  retrying = true;
  try { for (const w of dirtyWriters()) await w.flush(); }
  finally { retrying = false; }
}
// 保存が済む前に画面を閉じられた時のための控え。保存できていない中身だけを、この端末の別の場所に短い間だけ置く。
// 次に開いた時にノートへ戻して消す。保存が済めばすぐ消す。サーバーには送らない。
const spareKey = "sora.unsaved.v1", spareTab = uid();
let spareKept = false;
// 前に戻せなかった控えと、別の画面の控え。この画面の控えとは別に残す。
function otherSpares() {
  try {
    const kept = JSON.parse(localStorage.getItem(spareKey));
    return Array.isArray(kept?.books) ? kept.books.filter((b) => b && b.tab !== spareTab) : [];
  } catch { return []; }
}
function keepSpare() {
  const books = dirtyWriters().map((w) => w.unsaved()).filter(Boolean);
  if (!books.length) return true;
  let points = 0;
  for (const b of books) for (const p of b.book ? b.book.pages : b.pages.map((v) => v.page))
    for (const s of p.items) points += s.pts?.length || 1;
  // 大き過ぎる控えで画面を止めない。端末の上限は約500万文字。
  if (points > 2e5) return false;
  try {
    const own = books.map((b) => ({ ...b, tab: spareTab })), most = 4.5e6;
    let text = JSON.stringify({ time: Date.now(), books: [...otherSpares(), ...own] });
    // 両方は入らない時は、今書いている分を優先する。
    if (text.length > most) text = JSON.stringify({ time: Date.now(), books: own });
    if (text.length > most) return false;
    localStorage.setItem(spareKey, text);
    sessionStorage.setItem(spareKey, "1");
    return spareKept = true;
  } catch { return false; }
}
function dropSpare() {
  if (!spareKept) return;
  spareKept = false;
  try {
    const books = otherSpares();
    if (books.length) localStorage.setItem(spareKey, JSON.stringify({ time: Date.now(), books }));
    else localStorage.removeItem(spareKey);
    sessionStorage.removeItem(spareKey);
  } catch {}
}
// 前の画面が残した控えをノートへ戻す。戻せた冊数を返す。元のノートが別に変わっていたら、競合コピーとして両方残す。
async function useSpare() {
  let kept, own;
  try {
    kept = JSON.parse(localStorage.getItem(spareKey));
    own = sessionStorage.getItem(spareKey);
  } catch { return 0; }
  if (!kept || !Array.isArray(kept.books)) return 0;
  // 別の画面がまだ保存の途中かもしれない。4秒たっても残っている控えだけを使う。
  const age = Date.now() - kept.time;
  if (!own && age >= 0 && age < 4000) {
    await new Promise((resolve) => setTimeout(resolve, 4000 - age));
    if (!localStorage.getItem(spareKey)) return 0;
  }
  let done = 0;
  const left = [];
  for (const b of kept.books) try {
    const old = await db("books", b.id);
    let next = b.book;
    if (!next) {
      if (!old) throw Error();
      const pages = old.pages.slice(), extra = [];
      for (const { index: i, page: sheet } of b.pages) {
        const at = pages[i]?.pageId === sheet.pageId ? i : pages.findIndex((p) => p.pageId && p.pageId === sheet.pageId);
        if (at >= 0) pages[at] = sheet;
        else extra.push(sheet);
      }
      next = { ...old, pages: [...pages, ...extra] };
    }
    // 同じ中身がもう保存されていたら、何もしない。
    if (old && JSON.stringify(old.pages) === JSON.stringify(next.pages) && old.title === (b.book?.title ?? old.title)) continue;
    await commitBook(await steadyLink(), { ...next, id: b.id, title: next.title, time: b.time, revision: b.revision }, null, null, undefined, b.late || []);
    done++;
  } catch { left.push(b); }
  try {
    if (left.length) localStorage.setItem(spareKey, JSON.stringify({ ...kept, books: left }));
    else localStorage.removeItem(spareKey);
    sessionStorage.removeItem(spareKey);
  } catch {}
  return done;
}
function showSaved() {
  const all = [book, rest?.book].filter(Boolean).map((b) => saveStates.get(b) || "saved");
  const state = ["failed", "saving"].find((v) => all.includes(v)) || "saved";
  const status = $("status");
  const disabled = state !== "failed";
  if (status.disabled !== disabled) status.disabled = disabled;
  const message = {
    saved: stroke ? "筆記中" : "保存済み",
    saving: "保存中",
    failed: "未保存・再試行",
  }[state];
  if (status.textContent !== message) status.textContent = message;
}
// 押したらやり直す。接続を開き直せない時（iPadのSafariで起きる）は、控えを置いてから画面を読み直すと直る。
$("status").onclick = async () => {
  for (const w of dirtyWriters()) await w.flush();
  tellUnsaved();
};
function tellUnsaved() {
  const left = dirtyWriters();
  if (!left.length) return;
  if (!unlinked) return alert(left.some((w) => w.trouble === "QuotaExceededError")
    ? "この端末の空き容量が足りず、保存できていません。\n書いた内容は画面に残っています。\n\nこのノートを閉じずに、写真やほかのアプリを減らして空きを作り、「未保存・再試行」を押してください。"
    : "まだ保存できていません。書いた内容は画面に残っています。\nこのまま閉じずに、少し待ってから「未保存・再試行」を押してください。");
  if (!confirm("保存場所につながりません。書いた内容をこの端末に控えてから、画面を開き直します。よいですか？")) return;
  if (keepSpare()) $("retryLibrary").onclick();
  else alert("控えが大き過ぎて置けません。このまま閉じずに、「⋯」の「PDFにする」で書き出してください。");
}
async function openBook(b, fresh = false, d, at) {
  if (loading || !$("editor").hidden) {
    d?.destroy();
    return;
  }
  loading = true;
  let gone = false;
  // 検索のキーボードを閉じ、画面の位置を戻してから編集画面を出す。
  document.activeElement?.blur?.();
  $("home").inert = true;
  // 書く画面では、一覧の絵を描き続けない。照合も止める。
  stopCovers();
  stopChecking();
  if (shelf === bin) shelf = null;
  try {
    justClosed = null;
    if (!fresh) b = await db("books", b.id);
    if (!b) gone = true;
    if (!b) throw Error();
    doc = await bookPDF(b, false, d);
    book = b;
    writer = makeWriter(book);
  } catch {
    // 前に出した一覧に残っていただけで、別の画面などでもう消されていた時は、一覧を新しくする。
    if (gone) {
      loading = false;
      await library();
      shelfNote("そのノートは、もうここにありません。一覧を新しくしました。");
      return;
    }
    libraryError(
      "このノートを開けません。右上の「設定」の「全部のノートをZIPに保存」で、控えを取ってください。",
    );
    startCovers();
    return;
  } finally {
    loading = false;
    $("home").inert = false;
  }
  if (awayCut?.id === b.id) clearCut();
  savedState("saved");
  $("name").textContent = b.title;
  $("home").hidden = true;
  // 一覧の表紙を待たずにノートを開いた時は、もう隠しておかない。
  arrived("covers");
  $("editor").hidden = false;
  settle();
  if (fresh) save();
  visited = new Map();
  showSwipeWay();
  const n = at ? book.pages.findIndex((p) => p.pageId === at) : -1;
  await show(fresh ? 0 : n >= 0 ? n : lastPlace());
}
// 最後に開いていたページは、この端末の設定にだけ残す。ノートの更新状態とZIPには影響しない。
const placeKey = "sora.places.v1";
function readPlaces() {
  try {
    const kept = JSON.parse(localStorage.getItem(placeKey));
    return Array.isArray(kept) ? kept.filter(Array.isArray) : [];
  } catch { return []; }
}
function lastPlace() {
  const [, n, id] = readPlaces().find((p) => p[0] === book.id) || [];
  const at = id ? book.pages.findIndex((p) => p.pageId === id) : -1;
  if (at >= 0) return at;
  return Number.isInteger(n) ? Math.max(0, Math.min(book.pages.length - 1, n)) : 0;
}
function keepPlace() {
  const places = readPlaces().filter((p) => p[0] !== book.id);
  places.unshift([book.id, index, page.pageId]);
  try { localStorage.setItem(placeKey, JSON.stringify(places.slice(0, 200))); } catch {}
}
$("back").onclick = async () => {
  if (!(await endText())) return;
  finish();
  if (!writer || $("editor").inert) return;
  $("editor").inert = true;
  closeChooser();
  const ok = (await settled(writer)) && (!rest || (await settled(rest.writer)));
  $("editor").inert = false;
  if (!ok || writer.dirty || rest?.writer.dirty || active !== null) {
    // 押しても戻らない理由を伝える。
    if (!ok) tellUnsaved();
    return;
  }
  keepPair();
  // 表紙を描くために、閉じたノートを丸ごと読み直さなくて済むようにする。
  justClosed = { id: book.id, key: book.revision + ":" + book.time, pdf: book.pdf, more: book.more, pages: [book.pages[0]] };
  tap = null;
  fingers.clear();
  // 保存済みの版と選択位置だけで元の配置を特定し、冊子全体は解放する。
  if (cutPage) {
    const slots = [];
    cutPage.items.forEach((s, i) => {
      if (clip.members.has(s)) slots.push(i);
    });
    const home = book.pages.includes(cutPage) ? book : rest?.book ?? book;
    const { id, time, revision } = home;
    awayCut = { id, time, revision, index: home.pages.indexOf(cutPage),
      slots, lines: slots.map((i) => cutPage.items[i]) };
    cutPage = null;
    if (slots.length !== clip.lines.length || awayCut.index < 0) {
      clearCut();
      alert("移動元を確認できないためカットを中止しました。");
    }
  }
  $("copyNotice").hidden = !clip;
  $("cutMessage").hidden = !awayCut;
  $("copyMessage").hidden = !!awayCut;
  $("clearCopy").textContent = awayCut ? "カットを取り消す" : "コピーを解除";
  renewRow(book);
  if (rest && rest.book !== book) renewRow(rest.book);
  setGroup();
  clear(preview);
  clearColumn();
  dropRest();
  showBars();
  paperSizes = new WeakMap();
  book = null;
  page = null;
  writer.close();
  writer = null;
  history = [];
  redo = [];
  visited = new Map();
  dropSharp();
  paths = new WeakMap();
  version++;
  pageRender?.cancel();
  ready = false;
  frame++;
  releaseImages();
  stopAhead();
  closeDoc(doc);
  doc = null;
  library(true);
};
$("name").onclick = async () => {
  const a = await ask("ノートの名前を変える", [], book.title, null, false, "変える");
  if (a) {
    $("name").textContent = book.title = a[0];
    showBars();
    save();
  }
};
let pdfBounds,
  W,
  H,
  scale,
  x,
  y,
  zoom = 1,
  history = [],
  redo = [],
  bitmap,
  ready = false;
function updatePageMenu(n) {
  // 同じノートを反対側でも開いている時は、ページの並びが変わっても見ているページのままにする。
  if (rest && rest.book === book && book.pages[rest.index] !== rest.page) {
    const at = book.pages.indexOf(rest.page);
    rest.index = at < 0 ? Math.min(rest.index, book.pages.length - 1) : at;
    if (at < 0) {
      rest.page = book.pages[rest.index];
      rest.history = [];
      rest.redo = [];
      rest.ready = false;
    }
    planVisit();
  }
  if (rest) showBars();
  if (visiting) return;
  $("pages").replaceChildren(
    ...book.pages.map(
      (_, i) => new Option(i + 1 + " / " + book.pages.length, i),
    ),
  );
  $("pages").value = n;
  showNext();
}
// 取り消しの履歴を、開いている間だけページごとに残す（最近の6ページ）。
// 離れている間にそのページの中身が替わっていたら使わない。ほかのページやノートも戻す操作は、
// 離れた後の変更を巻き込むので残さず、それより新しい分だけを残す。
let visited = new Map();
function leavePage() {
  const own = (list) => list.slice(list.findLastIndex((e) => e.other || e.transfer) + 1);
  visited.delete(page);
  if (page && (history.length || redo.length))
    visited.set(page, { items: page.items, count: page.items.length, history: own(history), redo: own(redo) });
  if (visited.size > 6) visited.delete(visited.keys().next().value);
}
function returnPage() {
  const kept = visited.get(page);
  const same = kept && kept.items === page.items && kept.count === page.items.length;
  history = same ? kept.history : [];
  redo = same ? kept.redo : [];
}
let pageRender = null;
// PDFのページの絵を数枚だけ手元に残し、手が空いた時に前後のページを先に用意する。送った時にすぐ出すため。
// 1枚は約11MB。1画面で4枚、2画面で6枚まで。書いている間と触れている間は用意しない。
const pictures = [];
let aheadTimer = 0, ahead = null, heading = 1;
function sourceSize(p, sheet) {
  const { width, height, size } = pageSize(p, sheet);
  const viewport = p.getViewport({ scale: Math.min(width * (sheet.margin ? 0.55 : 1) / size.width, height / size.height) });
  return { viewport, w: Math.ceil(viewport.width), h: Math.ceil(viewport.height) };
}
function pictureOf(d, num, w, h) {
  const at = pictures.findIndex((v) => v.doc === d && v.num === num && (!w || (v.canvas.width === w && v.canvas.height === h)));
  if (at < 0) return null;
  // 最近使ったものを前に置く。
  pictures.unshift(...pictures.splice(at, 1));
  return pictures[0].canvas;
}
function keepPicture(d, num, canvas) {
  dropPictures((v) => v.doc === d && v.num === num);
  pictures.unshift({ doc: d, num, canvas });
  while (pictures.length > (rest ? 6 : 4)) pictures.pop().canvas.width = 0;
}
function dropPictures(match = () => true) {
  for (let i = pictures.length - 1; i >= 0; i--)
    if (match(pictures[i])) pictures.splice(i, 1)[0].canvas.width = 0;
}
// ページ一覧に出すPDFの小さな絵。PDFの中身は変わらないので使い回す。線と画像は毎回上から描く。
// 1枚は約0.2MB。160枚で約25MBまで。
const smalls = [];
const smallScale = (p, sheet) => {
  const { width, height, size } = pageSize(p, sheet);
  return Math.min(360 / width, 236 / height) * Math.min(width * (sheet.margin ? 0.55 : 1) / size.width, height / size.height);
};
function smallOf(d, num, w, h) {
  const at = smalls.findIndex((v) => v.doc === d && v.num === num && (!w || (v.canvas.width === w && v.canvas.height === h)));
  if (at < 0) return null;
  smalls.unshift(...smalls.splice(at, 1));
  return smalls[0].canvas;
}
function keepSmall(d, num, from, w, h) {
  dropSmalls((v) => v.doc === d && v.num === num);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(from, 0, 0, w, h);
  smalls.unshift({ doc: d, num, canvas });
  while (smalls.length > 160) smalls.pop().canvas.width = 0;
}
function dropSmalls(match = () => true) {
  for (let i = smalls.length - 1; i >= 0; i--)
    if (match(smalls[i])) smalls.splice(i, 1)[0].canvas.width = 0;
}
function closeDoc(d) {
  if (!d) return;
  if (ahead?.doc === d) stopAhead();
  dropPictures((v) => v.doc === d);
  dropSmalls((v) => v.doc === d);
  d.destroy();
}
function stopAhead() {
  clearTimeout(aheadTimer);
  aheadTimer = 0;
  if (!ahead) return;
  ahead.stopped = true;
  ahead.task?.cancel();
  ahead = null;
}
function planAhead(wait = 300) {
  clearTimeout(aheadTimer);
  aheadTimer = doc && !ahead ? setTimeout(prepareAhead, wait) : 0;
}
const missed = new WeakSet();
function smallSize(p, sheet) {
  const viewport = p.getViewport({ scale: smallScale(p, sheet) });
  return { viewport, w: Math.ceil(viewport.width), h: Math.ceil(viewport.height) };
}
async function prepareAhead() {
  aheadTimer = 0;
  if (!doc || !book || !page || !ready || ahead || document.hidden) return;
  if (active !== null || fingers.size || glide || visiting || sharpTimer || sharpTask || performance.now() - lifted < 800) return planAhead(500);
  const d = doc, shown = [...neighbors.keys()].map((s) => book.pages.indexOf(s)).concat(index);
  // 縦に並べている時は、見えているページの次から用意する。
  const next = heading > 0 ? Math.max(...shown) + 1 : Math.min(...shown) - 1;
  const other = heading > 0 ? Math.min(...shown) - 1 : Math.max(...shown) + 1;
  let sheet = [next, other].map((n) => book.pages[n]).find((s) => s?.num && !pictures.some((v) => v.doc === d && v.num === s.num)), small = false;
  // 前後がそろったら、近い順に前後12ページまで、一覧の小さな絵を用意する。
  for (let n = 0; !sheet && n <= 12; n++)
    sheet = [book.pages[index + n], book.pages[index - n]].find((s) => s?.num && !missed.has(s) && !smalls.some((v) => v.doc === d && v.num === s.num)), small = !!sheet;
  if (!sheet) return;
  const job = ahead = { doc: d, num: sheet.num };
  let p, canvas, done = false;
  try {
    p = await d.getPage(sheet.num);
    if (job.stopped) return;
    const { viewport, w, h } = small ? smallSize(p, sheet) : sourceSize(p, sheet);
    canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    job.task = p.render({ canvasContext: canvas.getContext("2d"), viewport });
    await job.task.promise;
    done = !job.stopped;
  } catch {
    // 用意できない時は、開いた時に描く。何度もやり直さない。
    if (small && !job.stopped) missed.add(sheet);
  } finally {
    p?.cleanup();
    if (done && small) {
      keepSmall(d, sheet.num, canvas, canvas.width, canvas.height);
      canvas.width = 0;
    } else if (done) keepPicture(d, sheet.num, canvas);
    else if (canvas) canvas.width = 0;
    if (ahead === job) ahead = null;
  }
  if (done) planAhead(60);
}
async function show(n, tile = null) {
  if (n < 0 || n >= book.pages.length) return;
  // 打っている間にページが替わる時は、欄だけを閉じる。打ちかけの控えは残り、そのページに戻ると続きが出る。
  if (writing) closeText();
  if (!tile) clearColumn();
  leaving = tile ? holdPage() : null;
  if (n !== index) heading = n > index ? 1 : -1;
  stopAhead();
  dropSwipe();
  frame++;
  region = null;
  const v = ++version;
  pageRender?.cancel();
  finish();
  ready = false;
  pendingZoom = { scale:1, x:0, y:0 };
  if (!tile) fingers.clear();
  setGroup();
  clear(preview);
  dropSharp();
  ink.hidden = true;
  leavePage();
  index = n;
  page = book.pages[n];
  keepPlace();
  returnPage();
  paths = new WeakMap();
  releaseImages();
  showMark();
  paper.hidden = true;
  if (tile) {
    if (!visiting) $("pages").value = n;
    if (rest) showBars();
  } else updatePageMenu(n);
  try {
    const p = tile ? tile.source : page.num ? await doc.getPage(page.num) : null;
    if (v !== version) return;
    const { width, height, size } = pageSize(p, page);
    W = width;
    H = height;
    paperSizes.set(page,{width,height});
    for (const c of [base]) {
      c.width = W;
      c.height = H;
    }
    paper.style.width = W + "px";
    paper.style.height = H + "px";
    if (!visiting) $("paperSettings").hidden = !!p && !page.margin;
    pdfBounds = null;
    fillPaper();
    if (tile) {
      // 隣のPDFは手元の背景を先に使う。原寸の描き直しで筆記を待たせない。
      x = tile.rect.left;
      y = tile.rect.top;
      if (p) {
        pdfScale = Math.min(W*(page.margin ? .55 : 1)/size.width,H/size.height);
        const w = Math.ceil(size.width*pdfScale), h = Math.ceil(size.height*pdfScale);
        pdfBounds = [0,(H-h)/2,w,h];
        const under = tile.under || pictureOf(doc, page.num, w, h);
        if (under) bg.drawImage(under,...pdfBounds);
      }
      pendingZoom = null;
      paper.hidden = false;
      ready = true;
      layout();
      if (leaving) leaving.canvas.width = 0;
      leaving = null;
    }
    if (p) {
      const { viewport, w, h } = sourceSize(p, page), owner = doc, num = page.num;
      const kept = pictureOf(owner, num, w, h), temp = kept || document.createElement("canvas");
      let task, drawn = !!kept;
      try {
        if (!kept) {
          temp.width = w;
          temp.height = h;
          pageRender = task = p.render({ canvasContext: temp.getContext("2d"), viewport });
          await task.promise;
          drawn = true;
        }
        if (v !== version) return;
        pdfBounds = [0, (H - temp.height) / 2, temp.width, temp.height];
        pdfScale = viewport.scale;
        bg.drawImage(temp, 0, pdfBounds[1]);
        if (tile) planSharp();
      } finally {
        // 素早く戻ったとき、新しく始めた描画を古い処理から解除しない。
        if (task && pageRender === task) pageRender = null;
        // 閉じたノートの絵は残さない。
        if (drawn && (owner === doc || owner === rest?.doc)) { if (!kept) keepPicture(owner, num, temp); }
        else if (!kept) temp.width = 0;
        if (!kept) p.cleanup();
      }
    }
    if (tile) return planAhead();
    fit();
    if (pendingZoom && pendingZoom.scale !== 1) {
      zoom = pendingZoom.scale;
      x = x*zoom + pendingZoom.x;
      y = y*zoom + pendingZoom.y;
      layout();
    }
    pendingZoom = null;
    paper.hidden = false;
    ready = true;
    // 画面の画素数は draw の初めに決まる。それから細かく描き直すかを決める。
    const drawn = draw();
    placeColumn();
    planSharp();
    planAhead();
    await drawn;
    if (v === version && drafts.length && !visiting) resumeText();
  } catch (e) {
    if (v === version) alert("このページを表示できません。");
  }
}
// 拡大して止まったら、PDFの見えている所だけを画面の細かさで描き直し、用紙の絵の上に重ねる。
// 用紙の子に置くので、動かしている間も用紙に付いていく。ペンや指が触れたら描くのをやめ、書く方を優先する。
// 元の絵は残すので、描き直せない時は今までどおりの見え方になる。
let lifted = -1000, sharp = null, sharpTimer = 0, sharpTask = null, sharpJob = 0, pdfScale = 1;
function stopSharp() {
  clearTimeout(sharpTimer);
  sharpTimer = 0;
  sharpJob++;
  sharpTask?.cancel();
  sharpTask = null;
}
function dropSharp() {
  stopSharp();
  if (!sharp) return;
  sharp.canvas.remove();
  sharp.canvas.width = 0;
  sharp = null;
}
function planSharp(wait = 250) {
  stopSharp();
  if (!ready || !page?.num || !pdfBounds) return;
  // 用紙の絵で足りる倍率では重ねない。
  if (scale * pixelX < 1.15) return dropSharp();
  sharpTimer = setTimeout(makeSharp, wait);
}
// 触れた時に、描いている途中なら止めて、手が離れてからやり直す。
function yieldSharp() {
  if (sharpTask) planSharp(800);
  // 前後のページの用意も、触れたらやめて後でやり直す。
  if (ahead) {
    stopAhead();
    planAhead(1200);
  }
}
async function makeSharp() {
  if (active !== null || fingers.size) return planSharp(400);
  // 続けて書いている間の、短いペンの浮きでは始めない。
  const wait = 800 - (performance.now() - lifted);
  if (wait > 0) return planSharp(wait);
  const job = ++sharpJob, dense = scale * pixelX, [bx, by, bw, bh] = pdfBounds;
  // 画面の画素にそろえ、PDFの外へははみ出さない。
  const left = Math.max(0, Math.ceil((x + bx * scale) * pixelX - 0.01));
  const top = Math.max(0, Math.ceil((y + by * scale) * pixelY - 0.01));
  const right = Math.min(ink.width, Math.floor((x + (bx + bw) * scale) * pixelX + 0.01));
  const bottom = Math.min(ink.height, Math.floor((y + (by + bh) * scale) * pixelY + 0.01));
  if (right <= left || bottom <= top) return;
  const u = (left / pixelX - x) / scale, v = (top / pixelY - y) / scale;
  const w = (right - left) / dense, h = (bottom - top) / (scale * pixelY);
  if (sharp && sharp.dense === dense && sharp.u <= u + 1e-6 && sharp.v <= v + 1e-6 &&
      sharp.u + sharp.w >= u + w - 1e-6 && sharp.v + sharp.h >= v + h - 1e-6) return;
  const canvas = document.createElement("canvas");
  let done = false, p, task;
  try {
    p = await doc.getPage(page.num);
    if (job !== sharpJob) return;
    if (active !== null || fingers.size) return planSharp(800);
    canvas.width = right - left;
    canvas.height = bottom - top;
    sharpTask = task = p.render({
      canvasContext: canvas.getContext("2d"),
      viewport: p.getViewport({ scale: pdfScale * dense, offsetX: (bx - u) * dense, offsetY: (by - v) * dense }),
    });
    await task.promise;
    if (job !== sharpJob) return;
    done = true;
  } catch {
    // 中止した時と描けない時は、元の絵のまま。
  } finally {
    if (sharpTask === task) sharpTask = null;
    if (!done) canvas.width = 0;
    p?.cleanup();
  }
  if (!done) return;
  canvas.className = "sharp";
  canvas.style.cssText = "left:" + u + "px;top:" + v + "px;width:" + w + "px;height:" + h + "px";
  base.after(canvas);
  if (sharp) {
    sharp.canvas.remove();
    sharp.canvas.width = 0;
  }
  sharp = { canvas, dense, u, v, w, h };
}
// 原本の範囲を除き、表示倍率・筆跡・画像をそのままにして余白を塗り直す。
function fillPaper() {
  bg.fillStyle = paperColors[paperTone(page)];
  bg.beginPath();
  bg.rect(0, 0, W, H);
  if (pdfBounds) bg.rect(...pdfBounds);
  bg.fill("evenodd");
}

// 一覧の描画は編集用のcanvas、画像、筆跡のキャッシュを使わない。
async function thumbnail(sheet, job, dots, wide = 360, high = 236) {
  const source = sheet.num ? await (job.doc ?? doc).getPage(sheet.num) : null;
  if (job.stopped) return;
  const { width, height, size } = pageSize(source, sheet);
  const scale = Math.min(wide / width, high / height);
  const canvas = document.createElement("canvas");
  // 縦に並べる絵は、画面の1pxの端数が出ない大きさにする。端数があると、絵全体がわずかに伸びてにじむ。
  const whole = (v) => Math.ceil(job.ratio ? Math.ceil(v / job.ratio - 0.01) * job.ratio : v);
  canvas.width = whole(width * scale);
  canvas.height = whole(height * scale);
  const c = canvas.getContext("2d");
  c.fillStyle = paperColors[paperTone(sheet)];
  c.fillRect(0, 0, canvas.width, canvas.height);
  if (sheet.dots && !dots) {
    c.save();
    c.scale(scale, scale);
    dotField(c, 23, 16, width, height);
    c.restore();
  } else if (sheet.dots) {
    // 一覧を開いている間だけ、同じ寸法のドットを使い回す。
    if (dots.width !== canvas.width || dots.height !== canvas.height) {
      dots.width = canvas.width;
      dots.height = canvas.height;
      const pattern = dots.getContext("2d");
      pattern.scale(scale, scale);
      pattern.fillStyle = "#a2b1c3";
      for (let x = 23; x < width; x += dotStep)
        for (let y = 16; y < height; y += dotStep)
          pattern.fillRect(x - 4, y - 4, 8, 8);
    }
    c.drawImage(dots, 0, 0);
  }
  c.scale(scale, scale);
  if (source) {
    const viewport = source.getViewport({
      scale: scale * Math.min(width * (sheet.margin ? 0.55 : 1) / size.width,
        height / size.height),
    });
    // PDF.jsが余白のドットを塗りつぶさないよう別の用紙に描く。
    const from = job.doc ?? doc, list = !!dots && !job.doc && wide === 360 && high === 236;
    const full = sourceSize(source, sheet), size0 = list && smallSize(source, sheet);
    const kept = list && smallOf(from, sheet.num, size0.w, size0.h) || pictureOf(from, sheet.num, full.w, full.h);
    const temp = document.createElement("canvas");
    // 手元の絵で足りる細かさなら、PDFから描き直さない。
    const enough = kept && viewport.width <= kept.width * 1.02;
    temp.width = Math.ceil(viewport.width);
    temp.height = Math.ceil(viewport.height);
    try {
      if (enough) {
        const t = temp.getContext("2d");
        t.imageSmoothingQuality = "high";
        t.drawImage(kept, 0, 0, temp.width, temp.height);
      } else {
        job.pdf = source.render({ canvasContext: temp.getContext("2d"), viewport });
        await job.pdf.promise;
      }
      if (job.stopped) return;
      if (list && !smallOf(from, sheet.num, temp.width, temp.height)) keepSmall(from, sheet.num, temp, temp.width, temp.height);
      if (job.rect) {
        job.under = document.createElement("canvas");
        job.under.width = temp.width;
        job.under.height = temp.height;
        job.under.getContext("2d").drawImage(temp,0,0);
      }
      c.drawImage(temp, 0, (height - temp.height / scale) / 2,
        temp.width / scale, temp.height / scale);
    } finally {
      job.pdf = null;
      temp.width = 0;
      source.cleanup();
    }
  }
  const hidden = (s) => sheet === cutPage && clip?.members.has(s);
  for (const s of sheet.items) {
    if (!s.id || hidden(s)) continue;
    const blob = await db("files", s.id);
    if (job.stopped) return;
    // 対応端末では縮小してから描き、スクロール後も元画像を抱えない。
    let img;
    // 切り抜いた画像は、見える所が粗くならないよう、全体を大きめに読む。
    const part = cropOf(s), more = part ? Math.min(4, 1 / Math.min(part.w, part.h)) : 1;
    if (typeof createImageBitmap === "function" && /^image\/(png|jpeg|webp)$/.test(blob.type)) {
      img = await createImageBitmap(blob, {
        resizeWidth: Math.max(1, Math.min(wide * more, Math.ceil(s.w * scale))),
        resizeHeight: Math.max(1, Math.min(high * more, Math.ceil(s.h * scale))),
      }).catch(() => null);
    }
    try {
      if (!img && !job.stopped) img = await loadImage(blob);
      if (job.stopped) return;
      drawPhoto(c, img, s);
    } finally {
      img?.close?.();
    }
  }
  let start = performance.now();
  for (const s of sheet.items) {
    if (!s.pts || hidden(s)) continue;
    render(c, s, strokePaths(s));
    if (performance.now() - start > 6) {
      await new Promise(requestAnimationFrame);
      if (job.stopped) return;
      start = performance.now();
    }
  }
  if (job.rect) paintMarks(c, sheet, job.rect.k);
  return canvas;
}

// 見えている所の縮小画像だけを順に描き、離れたら手放す。sheetOf はボタンのページ、first は先に描くボタンを返す。
function previews(root, sheetOf, first) {
  const pending = new Set();
  const dots = document.createElement("canvas");
  dots.width = 0;
  let nextFrame = 0, running, closed = false;
  function cancel(job) {
    if (!job) return;
    job.stopped = true;
    job.pdf?.cancel();
  }
  function release(button) {
    pending.delete(button);
    if (running?.button === button) cancel(running);
    const canvas = button.querySelector("canvas");
    if (canvas) canvas.width = 0;
    if (canvas || button.firstChild.textContent !== "…")
      button.firstChild.textContent = "…";
  }
  async function drawNext() {
    if (closed || running || nextFrame) return;
    // 現在地を先に表示。軽いページはまとめ、重い処理の後は操作に時間を譲る。
    const deadline = performance.now() + 5;
    for (let n = 0; n < 6 && pending.size; n++) {
      const button = pending.has(first?.()) ? first() : pending.values().next().value;
      pending.delete(button);
      const job = running = { button };
      try {
        const canvas = await thumbnail(sheetOf(button), job, dots);
        if (!job.stopped) button.firstChild.replaceChildren(canvas);
      } catch {
        if (!job.stopped) button.firstChild.textContent = "プレビューなし";
      } finally {
        running = null;
      }
      if (closed || performance.now() >= deadline) break;
    }
    if (!closed && pending.size)
      nextFrame = requestAnimationFrame(() => {
        nextFrame = 0;
        drawNext();
      });
  }
  const observer = new IntersectionObserver((entries) => {
    if (closed) return;
    for (const entry of entries) {
      if (entry.isIntersecting) pending.add(entry.target);
      else release(entry.target);
    }
    drawNext();
  }, { root, rootMargin: "90px 0px" });
  return {
    observe: (button) => observer.observe(button),
    drop(button) {
      observer.unobserve(button);
      release(button);
    },
    close() {
      closed = true;
      observer.disconnect();
      cancelAnimationFrame(nextFrame);
      cancel(running);
      pending.clear();
      dots.width = 0;
    },
  };
}

// ゴミ箱。消したページは、同じノートの trash に中身のまま残す。before は手前にあったページの識別子（近い順）で、
// 並べ替えた後でも元の場所の近くへ戻すために使う。at はどれも残っていない時の番号。
function placeOf(list, { before, at }) {
  for (const id of before) {
    const i = list.findIndex((p) => p.pageId === id);
    if (i >= 0) return i + 1;
  }
  return before.length ? Math.min(at, list.length) : 0;
}
// 今のページに、ゴミ箱のページを元の場所で混ぜた並び。先に消したページの前後を、後から消すページにも残す。
function withTrash(pages) {
  const list = [...pages];
  for (const entry of book.trash || []) list.splice(placeOf(list, entry), 0, entry.page);
  return list;
}

// ページの識別子を補う。同じ識別子が重なる時は新しく付ける。returned はゴミ箱から戻すページ。
function pageNames(pages, returned = new Set()) {
  const ids = new Map(), used = new Set((book.trash || []).map((entry) => entry.page.pageId));
  for (const original of pages) {
    if (ids.has(original)) continue;
    let id = original.pageId;
    if (typeof id !== "string" || !id || (used.has(id) && !returned.has(original))) id = uid();
    used.add(id);
    ids.set(original, id);
  }
  return ids;
}
// 消すページを、ゴミ箱に残す形にする。
function toTrash(gone, ids) {
  const all = withTrash(book.pages).map((original) => ids.get(original) || original.pageId), time = Date.now();
  return gone.map(({ original, at }) => {
    const n = all.indexOf(ids.get(original));
    return { page: original, at, before: all.slice(Math.max(0, n - 30), n).reverse(), time };
  });
}

// ゴミ箱の中を見る。戻すのも完全に消すのも、選んだページだけ。
function trashView(restore, purge) {
  const dialog = $("trashDialog"), tiles = $("trashGrid"), message = $("trashMessage");
  const back = $("restorePages"), erase = $("purgePages"), all = $("trashAll");
  let entries, chosen, view, busy = false, closed = false;
  function mark() {
    for (const b of tiles.children) b.setAttribute("aria-pressed", String(chosen.has(entries[+b.value])));
    back.disabled = erase.disabled = !chosen.size;
    all.textContent = chosen.size === entries.length ? "選ぶのをやめる" : "すべて選ぶ";
  }
  function clean() {
    view?.close();
    for (const canvas of tiles.querySelectorAll("canvas")) canvas.width = 0;
    tiles.replaceChildren();
  }
  function fill() {
    clean();
    // 新しく消したものから並べる。
    entries = [...(book.trash || [])].reverse();
    chosen = new Set();
    view = previews(tiles, (b) => entries[+b.value].page);
    tiles.append(...entries.map((entry, i) => {
      const b = document.createElement("button"), preview = document.createElement("span");
      const date = entry.time ? new Date(entry.time).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }) + " ・ " : "";
      b.value = i;
      preview.textContent = "…";
      b.append(preview, date + "元 " + (entry.at + 1) + "ページ目");
      return b;
    }));
    for (const b of tiles.children) view.observe(b);
    mark();
    weigh(entries);
  }
  async function weigh(list) {
    const label = $("trashSize"), ids = new Set();
    label.textContent = list.length + "ページ";
    let size = 0;
    for (const { page: sheet } of list) {
      size += JSON.stringify(sheet).length;
      for (const s of sheet.items) if (s.id) ids.add(s.id);
    }
    for (const id of ids) {
      size += (await readFile(id).catch(() => null))?.size || 0;
      if (closed || list !== entries) return;
    }
    label.textContent = list.length + "ページ ・ 写真を含めて約 " + imageCapacity(size);
  }
  function close() {
    if (closed || busy) return;
    closed = true;
    clean();
    tiles.onclick = dialog.oncancel = back.onclick = erase.onclick = all.onclick = $("closeTrash").onclick = null;
    dialog.close();
  }
  async function run(work) {
    if (busy || !chosen.size) return;
    busy = dialog.inert = true;
    message.textContent = "";
    try {
      return await work(book.trash.filter((entry) => chosen.has(entry)));
    } catch {
      message.textContent = "保存できません。空き容量を確認してください。ゴミ箱は変わっていません。";
    } finally {
      busy = dialog.inert = false;
    }
  }
  tiles.onclick = (event) => {
    const b = event.target.closest("button");
    if (!b || busy) return;
    const entry = entries[+b.value];
    if (!chosen.delete(entry)) chosen.add(entry);
    message.textContent = "";
    mark();
  };
  all.onclick = () => {
    chosen = new Set(chosen.size === entries.length ? [] : entries);
    mark();
  };
  back.onclick = () => run(async (list) => {
    // 写真が見つからないページを戻すと、ノートのZIPが作れなくなる。戻す前に確かめる。
    const lost = new Set();
    for (const { page: sheet } of list)
      for (const s of sheet.items) if (s.id && !(await readFile(s.id))?.size) lost.add(s.id);
    if (lost.size) {
      if (!confirm("写真" + lost.size + "点が見つかりません。その写真を除いて戻しますか？")) return;
      for (const { page: sheet } of list) sheet.items = sheet.items.filter((s) => !lost.has(s.id));
    }
    busy = false;
    close();
    await restore(list);
  });
  erase.onclick = () => run(async (list) => {
    if (!confirm(list.length + "ページを完全に削除します。元に戻せません。このノートの「前の状態」も消えます。続けますか？\n写真のデータは、ほかのページで使うことがあるので端末に残ります。")) return;
    if (!(await purge(list))) {
      message.textContent = "保存できないため中止しました。一覧を閉じて「未保存・再試行」を押してください。";
      return;
    }
    if (!book.trash) {
      busy = false;
      return close();
    }
    fill();
    message.textContent = list.length + "ページを完全に削除しました。";
  });
  dialog.oncancel = (event) => {
    event.preventDefault();
    close();
  };
  $("closeTrash").onclick = close;
  message.textContent = "";
  present(dialog);
  fill();
}

const overview = $("overviewDialog"), grid = $("pageGrid");
// ページ一覧を開いて選んでいる間だけ、なぞって選ぶ相手が入る。
let pageSweep = null;
sweepable(grid, grid, () => pageSweep?.items() || null, (el) => pageSweep.chosen(el), (el, on) => pageSweep.change(el, on), () => pageSweep.done());
$("overview").onclick = () => {
  if (inserting || overview.open || !letGo()) return;
  hideEdit();
  // chosen は選んでいるページ。順番どおりに並べる。
  let current = index, chosen = [];
  const openTrash = $("openTrash"), drop = $("deletePages");
  const asPDF = $("pagesPDF"), asImages = $("pagesImages");
  const tools = $("pageTools"), organize = $("organize"), position = $("position");
  const duplicate = $("duplicatePage"), message = $("overviewMessage");
  const undoMove = $("undoMove");
  // 知らせを替えると「元に戻す」も消える。戻せるのは直前の1回だけ。
  let back = null;
  function note(text, undo = null) {
    message.textContent = text;
    back = undo;
    undoMove.hidden = !undo;
  }
  let closed = false, switching = false;
  const observer = previews(grid, (button) => book.pages[+button.value], () => buttons[current]);
  function pageButton(n) {
    const button = document.createElement("button");
    button.value = n;
    button.setAttribute("aria-label", (n + 1) + "ページ");
    if (n === current) button.setAttribute("aria-current", "page");
    const preview = document.createElement("span");
    preview.textContent = "…";
    button.append(preview, String(n + 1));
    return button;
  }
  const buttons = book.pages.map((_, n) => pageButton(n));
  // しおりの付いたページだけを出す。並びの番号はそのまま。選ぶのと並べ替えは全部を出してから行う。
  const marks = $("onlyMarks");
  let onlyMarks = false;
  function showMarks() {
    let n = 0;
    buttons.forEach((button, i) => {
      const marked = !!book.pages[i].mark;
      if (marked) n++;
      button.classList.toggle("marked", marked);
      button.setAttribute("aria-label", (i + 1) + "ページ" + (marked ? "・しおり" : ""));
      button.hidden = onlyMarks && !marked;
    });
    marks.textContent = "しおり" + (n ? " " + n : "");
    marks.hidden = !n;
    marks.disabled = !tools.hidden;
    marks.setAttribute("aria-pressed", String(onlyMarks));
  }
  marks.onclick = () => {
    if (switching || lift) return;
    onlyMarks = !onlyMarks;
    showMarks();
    if (!onlyMarks) buttons[current].scrollIntoView({ block: "center" });
  };
  function select(list) {
    chosen = [...list].sort((a, b) => a - b);
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(chosen.includes(i))));
    $("selectedPage").textContent = chosen.length ? chosen.length + "枚を選択中" : "ページを選んでください";
    $("allPages").textContent = chosen.length === buttons.length ? "選択を解除" : "すべて選ぶ";
    position.value = "";
    position.disabled = duplicate.disabled = drop.disabled = asPDF.disabled = asImages.disabled = !chosen.length;
    note("");
  }
  const fillPositions = () => {
    position.replaceChildren(new Option("移動…", ""), ...buttons.map((_, i) => new Option((i + 1) + "ページ目へ", i)));
    position.options[0].disabled = true;
  };
  // list のページを順番のまま、start 番目からひと続きに置いた時の並び。
  function planMove(list, start) {
    const others = buttons.map((_, i) => i).filter((i) => !list.includes(i));
    return [...others.slice(0, start), ...list, ...others.slice(start)];
  }
  const unchanged = (plan) => plan.length === buttons.length && plan.every((old, i) => old === i);
  function toggleTools() {
    if (switching) return;
    if (cutPage || awayCut) {
      note("貼り付けるかカットを取り消してから選んでください。");
      return;
    }
    tools.hidden = !tools.hidden;
    grid.classList.toggle("choosing", !tools.hidden);
    onlyMarks = false;
    showMarks();
    organize.textContent = tools.hidden ? "選択" : "選択を終える";
    organize.setAttribute("aria-pressed", String(!tools.hidden));
    if (tools.hidden) {
      for (const button of buttons) button.removeAttribute("aria-pressed");
      note("");
    } else {
      fillPositions();
      select([]);
    }
  }
  {
    let next = new Set();
    pageSweep = {
      items() {
        if (tools.hidden || switching) return null;
        next = new Set(chosen);
        return [...buttons];
      },
      chosen: (el) => next.has(+el.value),
      change(el, on) { if (on) next.add(+el.value); else next.delete(+el.value); },
      done() { select([...next]); },
    };
  }
  // plan は新しい並び。数字は今の番号、{ copy } はそのページの複製、{ back } はゴミ箱から戻すページ。
  // moved は選んだままにするページの、新しい番号。plan に無いページはゴミ箱へ入れる。
  async function arrange(plan, moved, text, undoing = false) {
    if (switching || cutPage || awayCut || !moved.length || unchanged(plan)) return false;
    switching = true;
    overview.inert = true;
    note("保存中…");
    let committed = false;
    try {
      if (!(await writer.flush()) || writer.dirty) {
        note("保存できないため、中止しました。一覧を閉じて「未保存・再試行」を押してください。");
        return false;
      }
      // 表示順を一度だけ組み立て、保存が済むまで元の配列と履歴に触れない。
      const order = plan.map((old, i) => typeof old === "number"
        ? { original: book.pages[old], button: buttons[old] }
        : { original: old.back?.page || { ...structuredClone(book.pages[old.copy]), pageId: uid(), mark: undefined }, button: pageButton(i), fresh: true });
      const kept = new Set(order.map(({ original }) => original));
      const gone = book.pages.map((original, at) => ({ original, at })).filter(({ original }) => !kept.has(original));
      // 旧ページの識別子は整理の保存時に補う。元PDFの番号とは独立。
      const ids = pageNames([...book.pages, ...kept], new Set(plan.flatMap((old) => old.back ? [old.back.page] : [])));
      for (const { original } of order) if (original.mark === undefined) delete original.mark;
      const named = (original) => ({ ...original, pageId: ids.get(original) || original.pageId });
      let trash = (book.trash || []).filter((entry) => !kept.has(entry.page));
      if (gone.length) trash = trash.concat(toTrash(gone, ids));
      const record = { ...book, pages: order.map(({ original }) => named(original)),
        trash: trash.map((entry) => ({ ...entry, page: named(entry.page) })) };
      // 空のゴミ箱は残さない。使わないノートの保存の形は今までどおり。
      if (!trash.length) delete record.trash;
      const { meta, conflict } = await commitBook(await steadyLink(), record);
      committed = true;
      // 開いているページを同じオブジェクトのまま保ち、筆記の取り消しを継続する。
      Object.assign(book, meta);
      for (const [original, id] of ids) original.pageId = id;
      book.pages = order.map(({ original }) => original);
      if (trash.length) book.trash = trash;
      else delete book.trash;
      const at = book.pages.indexOf(page);
      if (at < 0) {
        // 開いていたページを消したら、その場所に来たページを出す。
        const n = Math.min(gone.find(({ original }) => original === page).at - gone.filter((g) => g.at < index).length, book.pages.length - 1);
        show(Math.max(0, n));
      } else index = at;
      current = index;
      keepPlace();
      for (const { at: old } of gone) observer.drop(buttons[old]);
      buttons.length = order.length;
      order.forEach(({ button }, i) => {
        buttons[i] = button;
        button.value = i;
        button.lastChild.textContent = String(i + 1);
        button.setAttribute("aria-label", (i + 1) + "ページ");
        if (i === current) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      });
      const added = order.filter(({ fresh }) => fresh);
      for (const { button } of added) observer.observe(button);
      fillPositions();
      showTrash();
      updatePageMenu(index);
      $("pageCount").textContent = (index + 1) + " / " + buttons.length;
      const scrolled = grid.scrollTop;
      unshift();
      grid.classList.remove("sorting");
      grid.replaceChildren(...buttons);
      showMarks();
      grid.scrollTop = scrolled;
      // 消した後と戻した後は、続けて別のページを消さないよう、何も選ばない。
      if (!tools.hidden) select(gone.length || plan.some((old) => old.back) ? [] : moved);
      buttons[moved[0]].scrollIntoView({ block: "nearest" });
      // 元の並びへは、今の番号を元の順に並べれば戻る。
      const undo = [];
      if (!undoing && !added.length && !gone.length) plan.forEach((old, i) => { undo[old] = i; });
      const places = moved.map((i) => plan[i]), dropped = trash.slice(trash.length - gone.length);
      note(text, undo.length ? () => arrange(undo, places, "元の順に戻しました。", true)
        : gone.length ? () => restorePages(dropped) : null);
      if (conflict) savedState("conflict");
      return true;
    } catch {
      if (committed) {
        alert("変更は保存済みです。表示を更新できないため、ノートを開き直してください。");
        return true;
      }
      note("変更を保存できません。空き容量を確認してください。");
      return false;
    } finally {
      switching = false;
      overview.inert = false;
    }
  }
  const pageSpan = (list) => (list.length > 1 ? list.length + "枚を" + (list[0] + 1) + "〜" : "") + (list.at(-1) + 1) + "ページ目に";
  function moveTo(list, start) {
    start = Math.max(0, Math.min(buttons.length - list.length, start));
    const moved = list.map((_, i) => start + i);
    return arrange(planMove(list, start), moved, pageSpan(moved) + "移動しました。");
  }
  function copyPages() {
    const at = chosen.at(-1) + 1, plan = buttons.map((_, i) => i), moved = chosen.map((_, i) => at + i);
    plan.splice(at, 0, ...chosen.map((copy) => ({ copy })));
    return arrange(plan, moved, pageSpan(moved) + "複製しました。");
  }
  undoMove.onclick = () => back?.();
  // ゴミ箱へ入れる。1ページは必ず残す。戻せるので確認は出さず、直後の「元に戻す」とゴミ箱で戻す。
  function dropPages() {
    if (chosen.length >= buttons.length) return note("ノートには1ページ以上を残してください。");
    const plan = buttons.map((_, i) => i).filter((i) => !chosen.includes(i));
    const near = Math.min(chosen[0], plan.length - 1);
    return arrange(plan, [near], (chosen.length > 1 ? chosen.length + "枚" : chosen[0] + 1 + "ページ目") + "をゴミ箱に入れました。");
  }
  function restorePages(entries) {
    const list = [...book.pages], back = new Map(entries.map((entry) => [entry.page, entry]));
    for (const entry of book.trash || []) if (back.has(entry.page)) list.splice(placeOf(list, entry), 0, entry.page);
    const plan = list.map((p) => back.has(p) ? { back: back.get(p) } : book.pages.indexOf(p));
    const moved = plan.flatMap((old, i) => old.back ? [i] : []);
    return arrange(plan, moved, moved.length > 1 ? moved.length + "枚をゴミ箱から戻しました。" : (moved[0] + 1) + "ページ目に戻しました。", true);
  }
  function showTrash() {
    const n = book.trash?.length || 0;
    openTrash.textContent = "ゴミ箱 " + n;
    openTrash.hidden = !n;
  }
  openTrash.onclick = () => {
    if (switching || lift) return;
    if (cutPage || awayCut) return note("貼り付けるかカットを取り消してから動かしてください。");
    trashView(restorePages, purge);
  };
  // 完全に削除する。ページの中身だけを消し、写真のファイルはほかの場所で使うことがあるので残す。
  async function purge(entries) {
    if (!(await writer.flush()) || writer.dirty) return false;
    const trash = book.trash.filter((entry) => !entries.includes(entry)), record = { ...book, trash };
    if (!trash.length) delete record.trash;
    const { meta, conflict } = await commitBook(await steadyLink(), record);
    Object.assign(book, meta);
    if (trash.length) book.trash = trash;
    else delete book.trash;
    // 完全に消したページが、前の状態に残らないようにする。
    await forgetHistory([book.id]).catch(clearHistory);
    // 打ちかけの文字の控えも残さない。
    dropDrafts([book.id], entries.map((entry) => entry.page.pageId));
    for (const { page: gone } of entries) visited.delete(gone);
    note("");
    showTrash();
    if (conflict) savedState("conflict");
    return true;
  }
  // 長押しで持ち上げ、指に付けて動かす。短く触れればページを開き、先に指が動けば普通のスクロール。
  // 動かす間は見た目だけをずらし、順番は離して保存が済んだ時に替える。
  let hold = null, lift = null, swallow = false;
  function dropHold() {
    if (hold) clearTimeout(hold.timer);
    hold = null;
  }
  function unshift() {
    for (const button of buttons) if (button.style.transform) button.style.transform = "";
  }
  function raise() {
    const { id, button, x, y } = hold;
    hold = null;
    if (closed || switching || onlyMarks) return;
    // 離した時のクリックでページを開かない。
    swallow = true;
    if (cutPage || awayCut) {
      note("貼り付けるかカットを取り消してから動かしてください。");
      return;
    }
    const slots = buttons.map((b) => [b.offsetLeft, b.offsetTop]);
    const next = slots.findIndex((slot) => slot[1] !== slots[0][1]);
    const cols = next < 0 ? slots.length : next, from = +button.value;
    // 選んだ中の1枚を持ち上げたら、選んだ全部を連れていく。
    const group = !tools.hidden && chosen.includes(from) ? chosen : [from];
    if (group.length > 1) {
      button.dataset.count = group.length + "枚";
      for (const i of group) if (i !== from) buttons[i].classList.add("along");
    }
    lift = { id, button, from, group, start: null, place: buttons.map((_, i) => i), x, y, startX: x, startY: y, moved: false,
      scroll: grid.scrollTop, max: grid.scrollHeight - grid.clientHeight, slots, cols,
      stepX: cols > 1 ? slots[1][0] - slots[0][0] : 1,
      stepY: next < 0 ? 1 : slots[next][1] - slots[0][1], time: performance.now() };
    try { grid.setPointerCapture(id); } catch {}
    grid.classList.add("sorting");
    button.classList.add("lifted");
    follow();
    lift.frame = requestAnimationFrame(edge);
  }
  function follow() {
    const { button, from, slots, cols, stepX, stepY } = lift, [left, top] = slots[from];
    const limit = (v, min, max) => Math.max(min, Math.min(max, v));
    // 並びの外へは出さない。出すとスクロールできる範囲まで伸びてしまう。
    const u = limit(left + lift.x - lift.startX, slots[0][0], slots[cols - 1][0]);
    const v = limit(top + lift.y - lift.startY + grid.scrollTop - lift.scroll, slots[0][1], slots.at(-1)[1]);
    button.style.transform = "translate(" + (u - left) + "px," + (v - top) + "px) scale(1.05)";
    const to = Math.min(slots.length - 1,
      Math.round((v - slots[0][1]) / stepY) * cols + Math.round((u - slots[0][0]) / stepX));
    if (!lift.moved) return;
    const { group, place } = lift;
    const at = Math.max(0, Math.min(slots.length - group.length, to - group.indexOf(from)));
    if (at === lift.start) return;
    lift.start = at;
    planMove(group, at).forEach((old, n) => {
      if (place[old] === n) return;
      place[old] = n;
      if (old === from) return;
      buttons[old].style.transform = n === old ? ""
        : "translate(" + (slots[n][0] - slots[old][0]) + "px," + (slots[n][1] - slots[old][1]) + "px)";
    });
  }
  // 上下の端に近づけると送る。先頭と最後で止まる。
  function edge(now) {
    if (!lift) return;
    const passed = Math.min(50, Math.max(0, now - lift.time)), box = boxOf(grid), zone = 60;
    lift.time = now;
    const pull = lift.y < box.top + zone ? (lift.y - box.top - zone) / zone
      : lift.y > box.bottom - zone ? (lift.y - box.bottom + zone) / zone : 0;
    if (pull && lift.moved) {
      const by = Math.max(-1, Math.min(1, pull)) * passed;
      const at = Math.max(0, Math.min(lift.max, grid.scrollTop + Math.sign(by) * Math.ceil(Math.abs(by))));
      if (at !== grid.scrollTop) {
        grid.scrollTop = at;
        follow();
      }
    }
    lift.frame = requestAnimationFrame(edge);
  }
  async function lower(keep) {
    dropHold();
    if (!lift) return;
    const { button, from, group, start, place, slots, frame } = lift;
    lift = null;
    cancelAnimationFrame(frame);
    button.classList.remove("lifted");
    delete button.dataset.count;
    for (const other of buttons) other.classList.remove("along");
    if (keep && start !== null) {
      const to = place[from];
      button.style.transform = "translate(" + (slots[to][0] - slots[from][0]) + "px," + (slots[to][1] - slots[from][1]) + "px)";
      await moveTo(group, start);
    }
    // 保存できない時と、途中でやめた時は、元の場所へ戻る。
    unshift();
    setTimeout(() => { if (!lift && !switching) grid.classList.remove("sorting"); }, 200);
  }
  grid.onpointerdown = (e) => {
    if (lift) return;
    swallow = false;
    dropHold();
    const button = e.target.closest("button");
    if (!button || switching || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    hold = { id: e.pointerId, button, x: e.clientX / unit, y: e.clientY / unit, timer: setTimeout(raise, 400) };
  };
  grid.onpointermove = (e) => {
    const u = e.clientX / unit, v = e.clientY / unit;
    if (hold?.id === e.pointerId && Math.hypot(u - hold.x, v - hold.y) > 8) dropHold();
    if (lift?.id !== e.pointerId) return;
    lift.x = u;
    lift.y = v;
    if (Math.hypot(u - lift.startX, v - lift.startY) > 8) lift.moved = true;
    follow();
  };
  grid.onpointerup = (e) => {
    dropHold();
    if (lift?.id === e.pointerId) lower(true);
  };
  grid.onpointercancel = (e) => {
    dropHold();
    if (lift?.id === e.pointerId) lower(false);
  };
  grid.oncontextmenu = (e) => e.preventDefault();
  // 持ち上げている間だけ、Safariのスクロールを止める。
  const holdScroll = (e) => { if (lift && e.cancelable) e.preventDefault(); };
  grid.addEventListener("touchmove", holdScroll, { passive: false });
  // 持ち上げている間に画面の向きや大きさが変わったら、位置が合わなくなるのでやめる。
  const turned = () => lower(false);
  addEventListener("resize", turned);
  organize.onclick = toggleTools;
  // 行き先を選んだら、すぐ動かす。「元に戻す」で戻せる。
  position.onchange = async () => {
    const to = position.value;
    position.value = "";
    if (to && chosen.length && !(await moveTo(chosen, +to)) && !message.textContent) note("もうそこにあります。");
  };
  $("allPages").onclick = () => { if (!switching) select(chosen.length === buttons.length ? [] : buttons.map((_, i) => i)); };
  duplicate.onclick = copyPages;
  drop.onclick = () => { if (chosen.length) dropPages(); };
  asPDF.onclick = () => { if (chosen.length && !switching) exportPages(chosen, false); };
  asImages.onclick = () => { if (chosen.length && !switching) exportPages(chosen, true); };
  function close() {
    if (closed || overview.inert) return;
    lower(false);
    if (!tools.hidden) toggleTools();
    grid.removeEventListener("touchmove", holdScroll);
    removeEventListener("resize", turned);
    grid.classList.remove("sorting");
    grid.onpointerdown = grid.onpointermove = grid.onpointerup = grid.onpointercancel = grid.oncontextmenu = null;
    undoMove.onclick = null;
    organize.onclick = position.onchange = duplicate.onclick = marks.onclick = null;
    pageSweep = null;
    $("allPages").onclick = asPDF.onclick = asImages.onclick = drop.onclick = openTrash.onclick = null;
    position.replaceChildren();
    closed = true;
    observer.close();
    for (const canvas of grid.querySelectorAll("canvas")) canvas.width = 0;
    grid.replaceChildren();
    grid.onclick = overview.oncancel = $("closeOverview").onclick = null;
    overview.close();
  }
  overview.oncancel = (event) => {
    event.preventDefault();
    if (lift) lower(false);
    else close();
  };
  $("closeOverview").onclick = close;
  grid.onclick = async (event) => {
    const button = event.target.closest("button");
    if (!button || switching || lift) return;
    if (swallow && event.detail) {
      swallow = false;
      return;
    }
    const n = +button.value;
    if (!tools.hidden)
      return select(chosen.includes(n) ? chosen.filter((i) => i !== n) : [...chosen, n]);
    if (n === current && ready) return close();
    switching = true;
    const ok = await writer.flush();
    if (closed) return;
    switching = false;
    if (!ok || writer.dirty) {
      note("保存できないため移動を中止しました。一覧を閉じて「未保存・再試行」を押してください。");
      return;
    }
    close();
    show(n);
  };
  note("");
  showTrash();
  $("pageCount").textContent = (current + 1) + " / " + buttons.length;
  grid.replaceChildren(...buttons);
  showMarks();
  const put = putPages().map((p) => book.pages.indexOf(p));
  if (put.length && put.length < buttons.length) note("さっき入れたPDFは" + put.length + "ページです。", () => {
    const plan = buttons.map((_, i) => i).filter((i) => !put.includes(i));
    return arrange(plan, [Math.min(put[0], plan.length - 1)], "入れたPDFの" + put.length + "ページをゴミ箱に入れました。");
  });
  present(overview);
  buttons[current].scrollIntoView({ block: "center" });
  for (const button of buttons) observer.observe(button);
};

$("prev").onclick = () => show(index - 1);
// 最後のページでは「次」が「続き」になり、同じ台紙の白いページを1回で足す。
// 続けて押しても、まだ何も書いていない最後のページの後ろには増やさない。送ってきた勢いで押した分も数えない。
let lastTurn = -Infinity;
const canContinue = () => index === book.pages.length - 1 && page.items.length > 0;
$("next").onclick = () => {
  if (index < book.pages.length - 1) {
    lastTurn = performance.now();
    return show(index + 1);
  }
  if (!ready || inserting || $("editor").inert || !letGo() || !canContinue() || performance.now() - lastTurn < 700) return;
  finish();
  const { dots, tone } = paperSettings();
  addPage({ dots, ...(page.portrait === true && !page.num ? { portrait: true } : {}), ...(tone !== "white" ? { tone } : {}) });
  show(index + 1);
};
// 書いた直後にも呼ばれるので、変わった時だけクラスと名前を差し替える。
function showNext() {
  if (visiting || !book || !page) return;
  const more = canContinue(), b = $("next");
  if (b.classList.contains("more") === more) return;
  b.classList.toggle("more", more);
  b.title = more ? "続きのページを足す" : "次";
}
// しおりはページの記録に mark として残す。外すと項目ごと消える。ZIPにも入り、並べ替えても付いていく。
function showMark() {
  if (visiting) return;
  showNext();
  $("mark").setAttribute("aria-pressed", String(!!page.mark));
  $("mark").title = page.mark ? "しおりを外す" : "しおりを付ける";
  $("mark").setAttribute("aria-label", "しおり");
}
$("mark").onclick = () => {
  if (!ready || inserting || $("editor").inert) return;
  if (page.mark) delete page.mark;
  else page.mark = true;
  showMark();
  savePage();
};
$("pages").onchange = (e) => show(+e.target.value);
// 1本指でページを送る。横は1ページずつ、縦は勢いに応じて何ページか流れる。向きはノートごとに、この端末の設定にだけ残す。選んでいないノートは縦スクロール。
// 指書きがオフで、送る向きに用紙が収まっている時だけ働く。拡大して収まらない時は、今までどおり用紙が動く。
const swipeKey = "sora.swipe.v1", firstWay = "y";
const swipeWay = document.createElement("select");
swipeWay.id = "swipeWay";
swipeWay.title = "1本指でページを送る向き";
swipeWay.setAttribute("aria-label", swipeWay.title);
for (const [text, value] of [["送り 切", ""], ["横スワイプ", "x"], ["縦スクロール", "y"]])
  swipeWay.add(new Option(text, value));
$("swipeRow").append(swipeWay);
let swipe = null, strip = null, cropping = null;
function readSwipes() {
  try {
    const kept = JSON.parse(localStorage.getItem(swipeKey));
    return Array.isArray(kept) ? kept.filter(Array.isArray) : [];
  } catch { return []; }
}
function showSwipeWay() {
  const way = readSwipes().find((p) => p[0] === book.id)?.[1];
  swipeWay.value = way === "x" || way === "" ? way : firstWay;
}
swipeWay.onchange = () => {
  dropSwipe();
  clearColumn();
  if (ready) layout();
  if (rest?.book === book) Object.assign(rest, { way: swipeWay.value, stale: true });
  planVisit();
  const kept = readSwipes().filter((p) => p[0] !== book.id);
  kept.unshift([book.id, swipeWay.value]);
  try { localStorage.setItem(swipeKey, JSON.stringify(kept.slice(0, 200))); } catch {}
  $("moreMenu").close();
};
// 動かす間だけ、今のページの写しと隣のページを並べた帯を上に重ねる。用紙と筆記の面は動かさない。
// 隣のページは動かし始めてから描く。書いている間に先回りして描くことはしない。
// at は並びの基準のページ、off はそこから送った長さ（px）。
const stripGap = 14;
function openStrip() {
  const el = document.createElement("div"), snap = document.createElement("canvas");
  el.id = "strip";
  // 今のページは、見えているとおりに写す。拡大していても、位置と細かさが変わらない。
  snap.width = ink.width;
  snap.height = ink.height;
  const c = snap.getContext("2d");
  c.setTransform(pixelX, 0, 0, pixelY, 0, 0);
  c.drawImage(base, x, y, W * scale, H * scale);
  if (sharp) {
    const r = boxOf(sharp.canvas), d = boxOf(desk);
    c.drawImage(sharp.canvas, r.left - d.left, r.top - d.top, r.right - r.left, r.bottom - r.top);
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(ink, 0, 0);
  el.append(snap);
  desk.append(el);
  strip = { el, at: index, off: 0, tiles: new Map([[page, { el: snap, done: true }]]),
    sizes: new Map([[page, [W, H]]]), job: null, frame: 0 };
}
function closeStrip(s = strip) {
  if (!s) return;
  cancelAnimationFrame(s.frame);
  if (s.job) {
    s.job.stopped = true;
    s.job.pdf?.cancel();
  }
  for (const t of s.tiles.values()) for (const c of [t.el, ...t.el.querySelectorAll("canvas")]) if (c.width) c.width = 0;
  s.el.remove();
  s.closed = true;
  if (strip === s) strip = null;
}
// 画面に出る大きさ。PDFの大きさは描く時に分かるので、それまでは今のページと同じと見なす。
function shownSize(s, sheet) {
  const [w, h] = s.sizes.get(sheet) || (sheet.num ? [W, H] : (({ width, height }) => [width, height])(pageSize(null, sheet)));
  const k = Math.min((desk.clientWidth - 26) / w, (desk.clientHeight - 24) / h);
  return [w * k, h * k];
}
// 横送りの間だけ、画面の幅ごとに隣のページを置く。
function restOf(s, n) {
  return (n - s.at) * (desk.clientWidth + stripGap);
}
function placeStrip(s) {
  const span = desk.clientWidth, seen = new Set();
  const put = (n) => {
    const sheet = book.pages[n], away = restOf(s, n) - s.off, [w, h] = shownSize(s, sheet);
    if (Math.abs(away) > span) return Math.abs(away) < span * 2;
    seen.add(sheet);
    let tile = s.tiles.get(sheet);
    if (!tile) {
      tile = { el: document.createElement("div") };
      tile.el.style.background = paperColors[paperTone(sheet)];
      s.tiles.set(sheet, tile);
      s.el.append(tile.el);
    }
    if (tile.el.tagName === "DIV") {
      Object.assign(tile.el.style, { width: w + "px", height: h + "px",
        left: (desk.clientWidth - w) / 2 + "px", top: (desk.clientHeight - h) / 2 + "px" });
    }
    tile.el.style.transform = "translate(" + away + "px,0)";
    return true;
  };
  for (let n = s.at; n < book.pages.length && put(n); n++);
  for (let n = s.at - 1; n >= 0 && put(n); n--);
  // 見えなくなったページの絵は手放す。
  for (const [sheet, tile] of s.tiles) if (!seen.has(sheet)) {
    if (s.job?.sheet === sheet) { s.job.stopped = true; s.job.pdf?.cancel(); }
    for (const c of [tile.el, ...tile.el.querySelectorAll("canvas")]) if (c.width) c.width = 0;
    tile.el.remove();
    s.tiles.delete(sheet);
  }
  fillStrip(s);
}
async function fillStrip(s) {
  if (s.job || s.closed) return;
  const next = [...s.tiles].find(([, t]) => !t.done);
  if (!next) return;
  const [sheet, tile] = next, job = s.job = { sheet };
  tile.done = true;
  try {
    if (sheet.num && !s.sizes.has(sheet)) {
      const { width, height } = pageSize(await doc.getPage(sheet.num), sheet);
      s.sizes.set(sheet, [width, height]);
    }
    if (!job.stopped) {
      const [w, h] = shownSize(s, sheet);
      const ratio = Math.min(pixelX, pixelY, Math.sqrt(3000000 / (w * h)), 4095 / Math.max(w, h));
      const canvas = await thumbnail(sheet, job, null, w * ratio, h * ratio);
      if (canvas && !job.stopped && !s.closed) tile.el.replaceChildren(canvas);
    }
  } catch {}
  s.job = null;
  if (!s.closed) placeStrip(s);
}
function dropSwipe() {
  swipe = null;
  closeStrip();
}
// held は、流れている帯を指で止めた時。止めた場所から続けて動かせる。
function startSwipe(e, held = false) {
  if (held) cancelAnimationFrame(strip.frame);
  else {
    // 横は手のひらが残りやすいので、書いた直後の1秒は始めない。
    if (swipeWay.value !== "x" || finger || performance.now() - lifted < 1000 || W * scale > desk.clientWidth) return;
  }
  swipe = { id: e.pointerId, from: pos(e), time: e.timeStamp, going: held, base: held ? strip.off : 0, trail: [] };
}
const alongSwipe = (e) => {
  const [u, v] = pos(e), dx = u - swipe.from[0], dy = v - swipe.from[1];
  return [dx, dy];
};
// 送る動きとして扱った時に true。向きが違えば、今までの用紙の移動に任せる。
function moveSwipe(e) {
  const [d, off] = alongSwipe(e);
  if (!swipe.going) {
    if (Math.hypot(d, off) < 12) return true;
    if (Math.abs(d) < 1.5 * Math.abs(off)) {
      swipe = null;
      return false;
    }
    swipe.going = true;
    openStrip();
  }
  swipe.trail.push([e.timeStamp, d]);
  while (swipe.trail.length > 2 && e.timeStamp - swipe.trail[0][0] > 80) swipe.trail.shift();
  // 先頭と末尾の先では少しだけ動かし、離すと戻す。ページは足さない。
  const s = strip, want = swipe.base - d, reach = 1;
  const low = restOf(s, Math.max(0, s.at - reach)), high = restOf(s, Math.min(book.pages.length - 1, s.at + reach));
  s.off = want < low ? low + (want - low) / 5 : want > high ? high + (want - high) / 5 : want;
  placeStrip(s);
  return true;
}
function endSwipe(e) {
  const { going, time, trail } = swipe, [d] = alongSwipe(e), s = strip;
  swipe = null;
  if (!going || !s) return;
  let to = s.at;
  if (e.type === "pointerup" && !$("editor").inert) {
    const [t0, d0] = trail[0] || [0, 0], [t1, d1] = trail.at(-1) || [0, 0];
    // 止めてから離した時は、勢いを数えない。
    const speed = t1 > t0 && e.timeStamp - t1 < 60 ? Math.max(-4, Math.min(4, (d0 - d1) / (t1 - t0))) : 0;
    // 横で引き返しながら離した時は、反対の隣へは送らず元に戻す。
    const goal = speed * d > 0 ? 0 : s.off + speed * 250, way = Math.sign(goal), last = 1;
    while (way && Math.abs(to - s.at) < last && book.pages[to + way] &&
        Math.abs(restOf(s, to + way) - goal) < Math.abs(restOf(s, to) - goal)) to += way;
    // 半分まで動いていなくても、十分な長さか、短く払った時は隣へ送る。
    const far = Math.min(180, (desk.clientWidth) / 4), side = Math.sign(-d);
    if (to === s.at && side && speed * side > -0.1 && book.pages[to + side] &&
        (Math.abs(d) >= far || (Math.abs(d) >= 40 && e.timeStamp - time < 300))) to += side;
  }
  // 行き先のページは流れている間に開き始める。着いた時にはすぐ書け、途中でペンが着いても帯を外すだけで済む。
  let opened = ready;
  if (to !== index) {
    opened = false;
    strip = null;
    show(to).finally(() => { opened = true; });
    strip = s;
  }
  s.off -= restOf(s, to);
  s.at = to;
  const from = s.off, began = performance.now(), took = Math.min(620, 220 + Math.abs(from) / 5);
  (function step() {
    if (s.closed) return;
    const t = Math.min(1, (performance.now() - began) / took);
    s.off = from * (1 - t) ** 3;
    if (t === 1 && (opened || performance.now() - began > 4000)) return closeStrip(s);
    if (t < 1 || s.off) placeStrip(s);
    s.frame = requestAnimationFrame(step);
  })();
}
// 「ページ追加」の窓から、PDFのページも入れられるようにする。
const pdfPages = document.createElement("button");
pdfPages.type = "button";
pdfPages.id = "pdfPages";
pdfPages.innerHTML = '<i data-lucide="file-up"></i>PDFのページを入れる';
pdfPages.hidden = true;
$("cancel").parentNode.before(pdfPages);
pdfPages.onclick = () => {
  // ファイルの窓は、押した時の処理の中で開く。次の窓は、この窓が閉じ終わってから出す。
  const closed = new Promise((resolve) => $("modal").addEventListener("close", resolve, { once: true }));
  pick("application/pdf", async (f) => {
    await closed;
    await addPDF(f);
  }, true);
  $("modal").close("");
};
$("add").onclick = async () => {
  if (!ready || inserting || !letGo()) return;
  const original = page;
  pdfPages.hidden = false;
  const choice = await ask("次のページを足す", [], undefined, original, false, "足す");
  pdfPages.hidden = true;
  if (!choice || page !== original) return;
  addPage(choice[1]);
  show(index + 1);
};
function addPage(settings) {
  const sheet = { ...settings, pageId: uid(), items: [] };
  book.pages.splice(index + 1, 0, sheet);
  writer.insert(sheet, index + 1);
}
function paperSettings() {
  return { dots: !!page.dots, tone: paperTone(page) };
}
function applyPaper(settings) {
  Object.assign(page, settings);
  fillPaper();
  draw();
  savePage();
}
$("paperSettings").onclick = async () => {
  if (!ready || inserting || !letGo() || (page.num && !page.margin)) return;
  const original = page;
  const choice = await ask(page.num ? "PDFの余白" : "このページの用紙", [], undefined, page, true, "変える");
  if (!choice || page !== original) return;
  const previous = paperSettings(), next = choice[1];
  if (previous.dots === next.dots && previous.tone === next.tone) return;
  history.push({ paper: previous, pending: cutPage ? clip : null });
  if (history.length > 40) history.shift();
  redo = [];
  showSteps();
  applyPaper(next);
};
// 縦は編集中の用紙の左上を基準に前後を並べる。隣を選んだ時も画面上の位置を保つ。
let neighbors = new Map();
let paperSizes = new WeakMap(), glide = 0, columnDrag = null, columnRest = 0;
// 隣の絵と書く用紙を同じ画素の位置に置く。止まって差し替えた時に、線の濃さが変わらないようにする。
const snapX = (v) => Math.round(v * pixelX) / pixelX, snapY = (v) => Math.round(v * pixelY) / pixelY;
const continuous = () => swipeWay.value === "y";
function stopColumn() {
  if (glide && page) $("pages").value = index;
  cancelAnimationFrame(glide);
  glide = 0;
  columnRest = 0;
  columnDrag = null;
}
function freeNeighbor(tile) {
  tile.stopped = true;
  tile.pdf?.cancel();
  tile.el.remove();
  if (tile.canvas) tile.canvas.width = 0;
  if (tile.held) tile.held.width = 0;
  if (tile.under) tile.under.width = 0;
  neighbors.delete(tile.sheet);
}
function clearColumn() {
  stopColumn();
  for (const t of neighbors.values()) freeNeighbor(t);
}
function pageRect(n) {
  const sheet = book.pages[n], dw = desk.clientWidth, dh = desk.clientHeight;
  const {width, height} = paperSizes.get(sheet) || (sheet.num && !sheet.margin ? {width:W,height:H} : pageSize(null,sheet));
  const k = Math.min((dw-26)/width,(dh-24)/height)*zoom;
  const w = width*k, h = height*k;
  const left = snapX(w <= dw ? (dw-w)/2 : Math.min(10,Math.max(dw-w-10,dw/2-(dw/2-x)*w/(W*scale))));
  return {sheet,n,w,h,left,k};
}
// 一度に画面の周辺だけをたどる。異なる用紙サイズをそれぞれの倍率で扱う。
function columnRects() {
  const rows = [{sheet:page,n:index,w:W*scale,h:H*scale,left:x,top:y,k:scale}];
  for (const dir of [1,-1]) {
    let edge = dir>0 ? y+H*scale : y;
    for (let n=index+dir; book.pages[n] && rows.length<17; n+=dir) {
      if (dir>0 ? edge>desk.clientHeight : edge<0) break;
      const rect = pageRect(n);
      rect.top = snapY(dir>0 ? edge+stripGap : edge-stripGap-rect.h);
      rows.push(rect);
      edge = dir>0 ? rect.top+rect.h : rect.top;
    }
  }
  return rows;
}
// 書く用紙を隣へ移す時、離れるページの見えている所を写しておく。隣の絵ができるまで白紙にしない。
let leaving = null;
function holdPage() {
  const l = Math.max(0,x), t = Math.max(0,y), r = Math.min(desk.clientWidth,x+W*scale), b = Math.min(desk.clientHeight,y+H*scale);
  if (!ready || r-l<1 || b-t<1) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(Math.ceil(r-l)*pixelX);
  canvas.height = Math.ceil(Math.ceil(b-t)*pixelY);
  canvas.style.cssText = "left:"+(l-x)+"px;top:"+(t-y)+"px;width:"+canvas.width/pixelX+"px;height:"+canvas.height/pixelY+"px";
  const c = canvas.getContext("2d");
  c.setTransform(pixelX,0,0,pixelY,-l*pixelX,-t*pixelY);
  c.drawImage(base,x,y,W*scale,H*scale);
  if (sharp) {
    const q = boxOf(sharp.canvas), d = boxOf(desk);
    c.drawImage(sharp.canvas,q.left-d.left,q.top-d.top,q.right-q.left,q.bottom-q.top);
  }
  c.setTransform(1,0,0,1,0,0);
  c.drawImage(ink,-l*pixelX,-t*pixelY);
  return {sheet:page,canvas};
}
function visibleArea(r) {
  return Math.max(0,Math.min(desk.clientHeight,r.top+r.h)-Math.max(0,r.top)) *
    Math.max(0,Math.min(desk.clientWidth,r.left+r.w)-Math.max(0,r.left));
}
function widest(rows) {
  return rows.reduce((best,r)=>visibleArea(r)>visibleArea(best) ? r : best);
}
// 用紙の、いま画面に見えている部分の中央（用紙の座標）。貼る場所を決める時に使う。
function seenMiddle(size, offset, view, over = 0) {
  // over は、板などで上から隠れている高さ。
  const to = Math.min(size, (view - offset) / scale), from = Math.min(to, Math.max(0, (over - offset) / scale));
  return Math.max(0, Math.min(size, (from + to) / 2));
}
// 縦の並びの端。最初のページは上から始め、最後のページは画面の中ほどまで上げられる。
// スタンプの板を開いている間は、板に隠れた所が見えるまで、最初のページを下げられる。
function limitColumn() {
  const dh = desk.clientHeight, rows = columnRects(), first = rows.find(r => r.n===0), last = rows.find(r => r.n===book.pages.length-1);
  let move = 0;
  if (last) move += Math.max(0,Math.min(dh-10,(dh+last.h)/2)-last.top-last.h);
  if (first) move -= Math.max(0,first.top+move-12-(stampPanel.hidden ? 0 : stampPanel.offsetHeight+5));
  y += move;
}
async function loadNeighbor(tile) {
  const {sheet} = tile;
  try {
    if (sheet.num) {
      tile.source = await doc.getPage(sheet.num);
      if (tile.stopped) return;
      paperSizes.set(sheet,pageSize(tile.source,sheet));
      placeColumn();
    }
    if (tile.stopped) return;
    const {w,h} = tile.rect;
    const ratio = Math.min(pixelX,pixelY,Math.sqrt(2000000/(w*h)),4095/Math.max(w,h));
    tile.ratio = ratio;
    const canvas = await thumbnail(sheet,tile,null,w*ratio,h*ratio);
    if (tile.stopped || !canvas) return;
    tile.loadedWidth = w;
    tile.canvas = canvas;
    // 端数を引き伸ばすと全体がにじむので、描いた画素のままの大きさで置く。
    canvas.style.width = canvas.width/ratio+"px";
    canvas.style.height = canvas.height/ratio+"px";
    tile.el.replaceChildren(canvas);
    if (tile.held) tile.held.width = 0;
    tile.held = null;
  } catch {
    if (!tile.stopped) tile.el.textContent = "隣のページを表示できません";
  }
}
function placeColumn() {
  if (!continuous() || !ready) return;
  const rows = columnRects(), visible = rows.filter(r=>r.n!==index && visibleArea(r)>0).slice(0,6);
  for (const t of neighbors.values()) {
    if (!visible.some(r=>r.sheet===t.sheet) || t.items!==t.sheet.items || t.count!==t.sheet.items.length) freeNeighbor(t);
  }
  for (const rect of visible) {
    const {sheet,w,h,left,top} = rect;
    let tile = neighbors.get(sheet);
    const fresh = !tile;
    if (!tile) {
      const el = document.createElement("div");
      el.className = "neighbor";
      el.style.background = paperColors[paperTone(sheet)];
      desk.prepend(el);
      tile = {sheet,el,items:sheet.items,count:sheet.items.length};
      neighbors.set(sheet,tile);
      if (leaving?.sheet === sheet) {
        el.append(tile.held = leaving.canvas);
        leaving = null;
      }
    }
    tile.rect = rect;
    Object.assign(tile.el.style,{width:w+"px",height:h+"px",transform:"translate("+left+"px,"+top+"px)"});
    if (fresh) loadNeighbor(tile);
    else if (tile.canvas && Math.abs(w/tile.loadedWidth-1)>.2 && !fingers.size && !glide) {
      freeNeighbor(tile);
      requestAnimationFrame(placeColumn);
    }
  }
  if (columnDrag || glide) $("pages").value = widest(rows).n;
}
function focusRow(rect) {
  if (!rect || rect.n===index || active!==null || cropping || inserting) return;
  const tile = neighbors.get(rect.sheet);
  if (!tile || (rect.sheet.num && !tile.source)) return;
  show(rect.n,tile);
}
function focusVisible() {
  if (!continuous() || !ready || active!==null || $("editor").inert) return;
  focusRow(widest(columnRects()));
  $("pages").value = index;
}
// 止まった時に書く用紙へ替える。画像のあるページは先に読み、画像が一瞬消えないようにする。
// 待つ間にペンが着いた時は、これまでどおりその場で替わる。
async function settleColumn() {
  if (!continuous() || !ready || active!==null || $("editor").inert) return;
  const {sheet,n} = widest(columnRects()), v = version;
  const missing = n===index ? [] : sheet.items.filter(s=>s.id && !recentImages.get(s.id)?.deref());
  if (missing.length && typeof WeakRef==="function") {
    const kept = await Promise.all(missing.map(s=>db("files",s.id).then(loadImage).catch(()=>null)));
    if (v!==version || glide || columnDrag) return;
    kept.forEach((img,i)=>{ if (img) recentImages.set(missing[i].id,new WeakRef(img)); });
    focusVisible();
    kept.length = 0;
    return;
  }
  focusVisible();
}
function scrollColumn(dx,dy) {
  // PDFの寸法がまだ無い時は、読めた範囲の外まで流して真っ白にしない。
  const edge = book.pages[index + (dy<0 ? 1 : -1)];
  if (edge?.num && !neighbors.get(edge)?.source) {
    if (dy<0) dy = Math.max(dy,Math.min(0,40-y-H*scale));
    else dy = Math.min(dy,Math.max(0,desk.clientHeight-y-40));
  }
  const goal = y + dy + columnRest;
  x += dx;
  y = goal;
  layout();
  // 画素に合わせた端数は次に回す。ゆっくり動かしても遅れない。
  columnRest = Math.abs(goal-y) <= .51/pixelY ? goal-y : 0;
  // 長く払った場合も、基準を近くに保って計算量を一定にする。
  if (y+H*scale<0 || y>desk.clientHeight) focusVisible();
}
function endColumn(e) {
  const drag = columnDrag;
  columnDrag = null;
  const [first,last] = [drag.trail[0],drag.trail.at(-1)];
  if (!first || e.type!=="pointerup" || e.timeStamp-last[0]>75 || last[0]<=first[0]) return settleColumn();
  let speed = Math.max(-4,Math.min(4,(last[1]-first[1])/(last[0]-first[0])));
  let time = performance.now();
  function coast(now) {
    if (!ready || active!==null || fingers.size || !continuous() || $("editor").inert || Math.abs(speed)<.04) {
      glide = 0;
      return settleColumn();
    }
    const dt = Math.min(50,Math.max(0,now-time)), decay = Math.exp(-dt/235);
    time = now;
    const old = y+columnRest, before = index;
    scrollColumn(0,speed*235*(1-decay));
    speed *= decay;
    if (dt && index===before && Math.abs(y+columnRest-old)<.01) speed = 0;
    glide = requestAnimationFrame(coast);
  }
  glide = requestAnimationFrame(coast);
}

function layout() {
  if (contact) contact.rect = null;
  hideEdit();
  scale =
    Math.min((desk.clientWidth - 26) / W, (desk.clientHeight - 24) / H) * zoom;
  const limit = (offset, size, total) =>
    size <= total
      ? (total - size) / 2
      : Math.min(10, Math.max(total - size - 10, offset));
  x = limit(x, W * scale, desk.clientWidth);
  if (continuous() && !cropping) {
    limitColumn();
    x = snapX(x);
    y = snapY(y);
  } else y = limit(y, H * scale, desk.clientHeight);
  paper.style.transform =
    "translate(" + x + "px," + y + "px) scale(" + scale + ")";
  placeCrop();
  if (ready) {
    placeColumn();
    draw();
    planSharp();
  }
  if (!visiting) $("fit").textContent = Math.round(zoom * 100) + "%";
  placeText();
}
let fittedWidth, fittedHeight;
function fit() {
  fittedWidth=desk.clientWidth;
  fittedHeight=desk.clientHeight;
  zoom = 1;
  x = y = 0;
  if (continuous()) {
    stopColumn();
    y = (desk.clientHeight - H*Math.min((desk.clientWidth-26)/W,(desk.clientHeight-24)/H))/2;
  }
  layout();
}
$("fit").onclick = fit;
const deskSize = new ResizeObserver(() => {
  if (rest && (rest.fittedWidth !== rest.desk.clientWidth || rest.fittedHeight !== rest.desk.clientHeight)) {
    rest.stale = true;
    planVisit(0);
  }
  // ページを開いた直後の同寸の初回通知で画像待ちの描画をやり直さない。
  if (ready && (fittedWidth!==desk.clientWidth || fittedHeight!==desk.clientHeight)) {
    dropSwipe();
    fit();
  }
});
deskSize.observe(desk);
let tool = "pen",
  color,
  width,
  finger = false;
function button(bar, icon, label, fn) {
  const el = document.createElement("button");
  el.title = label;
  el.setAttribute("aria-label", label);
  el.innerHTML = '<i data-lucide="' + icon + '"></i>';
  el.onclick = fn;
  $(bar).append(el);
  return el;
}
const buttons = {};
// 色と太さは、ペンと蛍光ペンで別々に覚える。この端末の設定に残し、一括保存のZIPで持ち運ぶ。
const kitKey = "sora.pens.v1", inkColors = ["#192c44", "#2563d7", "#df454a", "#219276", "#ffcf23"], inkWidths = [2, 4, 7, 12];
const kits = { pen: { color: "#192c44", width: 4 }, marker: { color: "#ffcf23", width: 4 } };
roam(kitKey, () => {
  try {
    const kept = JSON.parse(localStorage.getItem(kitKey));
    for (const k in kits) {
      if (inkColors.includes(kept?.[k]?.color)) kits[k].color = kept[k].color;
      if (inkWidths.includes(kept?.[k]?.width)) kits[k].width = kept[k].width;
    }
  } catch {}
});
// 消しゴムや投げ縄の間は、最後に使ったほうの色と太さを出しておく。
let kit = "pen", showKit = () => {};
function changeKit(change) {
  Object.assign(kits[kit], change);
  try { localStorage.setItem(kitKey, JSON.stringify(kits)); } catch {}
  showKit();
}
// 消しゴムを使い終えたら前の道具に戻すか。初めは戻さない。
const returnKey = "sora.eraser.v1";
let autoReturn = false, beforeErase = "pen";
roam(returnKey, () => {
  try { autoReturn = localStorage.getItem(returnKey) === "return"; } catch {}
});
// 消しゴムで、触れた所だけを消すか。初めは今までどおり一画ごと。
const partKey = "sora.eraseMode.v1";
let erasePart = false;
roam(partKey, () => {
  try { erasePart = localStorage.getItem(partKey) === "part"; } catch {}
});
function choose(t) {
  if (ready) finish();
  if (group || tool === "lasso") clear(preview);
  if (t === "erase" && tool !== "erase") beforeErase = tool;
  // 前の道具の説明を、替えた後まで残さない。
  if (ready && toolSaid && t !== tool) say("");
  tool = t;
  // 図形の色と太さは、ペンと同じものを使う。
  if (kits[t]) kit = t;
  else if (t === "shape") kit = "pen";
  showKit();
  setGroup();
  for (const k in buttons) buttons[k].classList.toggle("active", k === t);
  // 投げ縄の設定は投げ縄の間だけ出し、並びを画面の幅に収める。
  settings.hidden = t !== "lasso";
  if (ready) draw();
}
for (const [t, i, l] of [
  ["pen", "pen-tool", "ペン"],
  ["marker", "highlighter", "蛍光ペン"],
  ["shape", "shapes", "図形"],
  ["erase", "eraser", "線を消す"],
  ["lasso", "lasso-select", "投げ縄"],
])
  buttons[t] = button("tools", i, l, () => {
    // スタンプの板を開いている時は、板を閉じて、その道具に戻るだけにする。
    const shut = !stampPanel.hidden;
    shutStamps();
    if (shut && tool === t && !group) return;
    // 使っているペンや蛍光ペンをもう一度押すと、登録したペンの列を出し入れする。
    if (kits[t] && tool === t && !group) togglePenBar();
    else choose(t);
    tellTool(t);
  });
// 道具を初めて選んだ時だけ、名前と使い方を1行で出す。覚えるのは、開いている間だけ。
let toolSaid = false;
const toolNotes = {
  marker: "蛍光ペン：もう一度押すと、登録したペンが出ます。",
  shape: "図形：描いて、ペンを止めると、きれいな形になります。",
  erase: "消しゴム：なぞった線を消します。",
  lasso: "投げ縄：囲むと、動かす・大きさを変える・コピーができます。",
  text: "文字：入れたい所を押すと、打てます。",
  touch: "指書き：指でも書けます。もう一度押すと、指は用紙を動かします。",
};
function tellTool(t) {
  const text = toolNotes[t];
  if (!text || !ready) return;
  delete toolNotes[t];
  say(text);
  toolSaid = true;
}
const menu = $("lassoMenu"),
  pickInk = $("pickInk"),
  pickImages = $("pickImages"),
  rectangle = $("rectangle");
const prefKey = "sora.lasso.v1";
roam(prefKey, () => {
  try {
    const prefs = JSON.parse(localStorage.getItem(prefKey));
    if (prefs && (prefs.ink === true || prefs.images === true)) {
      pickInk.checked = !!prefs.ink;
      pickImages.checked = !!prefs.images;
      if (prefs.rectangle || prefs.rectangle === false) rectangle.checked = prefs.rectangle === true;
    }
  } catch {}
});
const settings = button("tools", "chevron-down", "投げ縄の設定", () => {
  choose("lasso");
  const box = boxOf(settings);
  menu.style.left = Math.max(8, Math.min(innerWidth / unit - 300, box.left)) + "px";
  menu.style.top =
    Math.max(8, Math.min(innerHeight / unit - 450, box.bottom + 6)) + "px";
  present(menu);
});
settings.setAttribute("aria-haspopup", "dialog");
$("lassoDone").onclick = () => menu.close();
// 窓の外に触れたら閉じる。
function closeOutside(el) {
  el.onclick = (e) => {
    const r = boxOf(el), u = e.clientX / unit, v = e.clientY / unit;
    if (e.target === el && (u < r.left || u > r.right || v < r.top || v > r.bottom)) el.close();
  };
}
closeOutside(menu);
menu.onchange = (e) => {
  if (!pickInk.checked && !pickImages.checked)
    (e.target === pickInk ? pickImages : pickInk).checked = true;
  try {
    localStorage.setItem(
      prefKey,
      JSON.stringify({
        ink: pickInk.checked,
        images: pickImages.checked,
        rectangle: rectangle.checked,
      }),
    );
  } catch {}
};
let group = null,
  clip = null,
  loop = null,
  delta = null,
  anchor = null;
const layers = $("layers");
let unlockTarget = null,
  pastePoint = null,
  cutPage = null,
  awayCut = null,
  holdTimer = 0;
function stopHold() {
  if (holdTimer) clearTimeout(holdTimer);
  holdTimer = 0;
}
function hideEdit() {
  unlockTarget = null;
  stopHold();
  if (!layers.hidden) layers.hidden = true;
  pastePoint = null;
}
function cutting(s) {
  return cutPage === page && clip?.members.has(s) || !!s && s === writing?.old;
}
// 最後のカットはペーストまたは次のカットまで保留する。
function clearCut() {
  if (!cutPage && !awayCut) return;
  awayCut = null;
  cutPage = null;
  clip = null;
  $("cancelCut").hidden = true;
  syncGroup();
  showSteps();
}
function cancelCut() {
  const repaint = page === cutPage;
  if (rest && rest.page === cutPage) rest.stale = true;
  clearCut();
  planVisit();
  hideEdit();
  if (repaint) repaintInk();
}
$("cancelCut").onclick = () => {
  if (canUseClipboard()) cancelCut();
};
const cutInk = button("quickEdit", "scissors", "カット", () => {
  if (!canUseClipboard() || !group) return;
  if (awayCut) clearCut();
  if (cutPage && !book.pages.includes(cutPage)) cancelCut();
  if (cutPage) {
    // 次のカットで前の分だけを確定。別ページでも今の履歴から戻せる。
    const source = cutPage;
    const remaining = source.items.filter((s) => !clip.members.has(s));
    if (source.items.length - remaining.length !== clip.lines.length) {
      cancelCut();
      return alert("元のページが変わったためカットを中止しました。");
    }
    clearCut();
    checkpoint(source === page ? null : source);
    if (source === page) page.items = remaining;
    else changeOther(history.at(-1), remaining);
    savePage(source);
  }
  clip = group;
  cutPage = page;
  $("cancelCut").hidden = false;
  showSteps();
  setGroup();
  clear(preview);
  repaintInk();
});
const copyInk = button("quickEdit", "copy", "コピー", () => {
  if (!canUseClipboard() || !group) return;
  if (cutPage || awayCut) cancelCut();
  // 確定済みの線と配置は編集時に置き換える。冊子・画像本体は保持しない。
  clip = { ...group, origin: book.id };
  syncGroup();
  showEdit();
});
$("clearCopy").onclick = () => {
  if (!$("editor").hidden || cutPage) return;
  clearCut();
  clip = null;
  $("copyNotice").hidden = true;
  syncGroup();
};
function canUseClipboard() {
  return (
    ready &&
    active === null &&
    !fingers.size &&
    !inserting &&
    !$("editor").inert
  );
}
const pasteInk = button(
  "quickEdit",
  "clipboard-paste",
  "ペースト",
  pasteSelection,
);
const deleteInk = button("quickEdit", "trash-2", "削除", () => {
  if (!canUseClipboard() || !group) return;
  const remaining = page.items.filter((s) => !group.members.has(s));
  if (page.items.length - remaining.length !== group.lines.length) return;
  // 選択外の保留中のカットやコピー、共有している添付には触れない。
  checkpoint(null, true);
  page.items = remaining;
  setGroup();
  clear(preview);
  repaintInk();
  savePage();
});
deleteInk.id = "deleteInk";
$("pasteHere").onclick = pasteSelection;
// カットした線が反対側のノートにある時は、両方を保存してから、2冊を同じ取引で書き換える。
async function cutFromRest() {
  const from = cutPage, home = rest?.book;
  const v = version;
  $("editor").inert = true;
  const ok = home?.pages.includes(from) && (await settled(rest.writer));
  $("editor").inert = false;
  if (!ok || v !== version || cutPage !== from) return false;
  const slots = [];
  from.items.forEach((s, i) => { if (clip.members.has(s)) slots.push(i); });
  if (slots.length !== clip.lines.length) return false;
  const { id, time, revision } = home;
  awayCut = { id, time, revision, index: home.pages.indexOf(from), slots, lines: slots.map((i) => from.items[i]) };
  cutPage = null;
  return true;
}
async function pasteSelection() {
  if (!canUseClipboard()) return;
  if (cutPage && !book.pages.includes(cutPage) && !(await cutFromRest())) {
    cancelCut();
    return alert("移動元を保存できないためカットを中止しました。");
  }
  if (!clip) return;
  const w = clip.r - clip.l,
    h = clip.b - clip.t;
  const across = !cutPage && (!!awayCut || clip.origin !== book.id);
  const k = clip.images || across ? Math.min(1, W / w, H / h) : 1;
  if (w * k > W + 1e-6 || h * k > H + 1e-6)
    return alert("このページに入りません。");
  if (across && !awayCut && clip.images) {
    // files は追記専用。添付を複製せず、参照先が全て揃ってから一括で貼る。
    const copied = clip, v = version, at = pastePoint;
    const ids = new Set(clip.lines.filter((s) => s.id).map((s) => s.id));
    $("editor").inert = true;
    try {
      for (const id of ids)
        if (!(await readFile(id))?.size) throw Error();
    } catch {
      return alert("コピーした画像を確認できないため、貼り付けませんでした。");
    } finally {
      $("editor").inert = false;
    }
    if (v !== version || copied !== clip || at !== pastePoint || !canUseClipboard())
      return;
  }
  const place = (c, size, limit) =>
    Math.max(0, Math.min(limit - size, c - size / 2));
  const [px, py] = pastePoint ?? [
    seenMiddle(W, x, desk.clientWidth),
    seenMiddle(H, y, desk.clientHeight),
  ];
  let a = place(px, w * k, W);
  let b = place(py, h * k, H);
  if (clip.images && !pastePoint && !cutPage && !awayCut) {
    const first = clip.lines.find((s) => s.id);
    const ox = (first.x - clip.l) * k,
      oy = (first.y - clip.t) * k;
    const copies = page.items.filter((s) => s.id === first.id);
    const step = 24 / scale,
      dx = a > (W - w * k) / 2 ? -step : step,
      dy = b > (H - h * k) / 2 ? -step : step;
    while (
      copies.some(
        (s) => Math.abs(s.x - a - ox) < 1 && Math.abs(s.y - b - oy) < 1,
      )
    ) {
      const nx = Math.max(0, Math.min(W - w * k, a + dx)),
        ny = Math.max(0, Math.min(H - h * k, b + dy));
      if (nx === a && ny === b) break;
      a = nx;
      b = ny;
    }
  }
  return placeInk(clip, [a - clip.l * k, b - clip.t * k, k], true);
}
const snapKey = "sora.snap.v1";
let snapEnabled = false,
  snapping = null;
roam(snapKey, () => {
  try {
    snapEnabled = window.localStorage.getItem(snapKey) === "1";
  } catch {}
});
function toggleSnap() {
  if (!group || !canUseClipboard()) return;
  snapEnabled = !snapEnabled;
  syncGroup();
  try {
    window.localStorage.setItem(snapKey, snapEnabled ? "1" : "0");
  } catch {}
}
const magnet = button("tools", "magnet", "スナップ", (e) => {
  // キーボード・支援技術とマウスは通常のクリックを使う。
  if (!e.detail || !directTap) toggleSnap();
  directTap = null;
});
magnet.id = "magnet";
let directTap = null;
magnet.onpointerdown = (e) => {
  if (!e.isPrimary) return;
  directTap =
    e.pointerType === "touch" || e.pointerType === "pen"
      ? { id: e.pointerId, group }
      : null;
};
magnet.onpointercancel = () => {
  directTap = null;
};
magnet.onpointerup = (e) => {
  if (directTap?.id !== e.pointerId || directTap.group !== group) return;
  if (magnet.contains(document.elementFromPoint(e.clientX, e.clientY)))
    toggleSnap();
};

// 旧版にも残る点列だけで判別する。整形済みの折れ線は各頂点に同じ点を3つ置いている。
const sameXY = (a,b) => a[0]===b[0] && a[1]===b[1];
function controls(s) {
  if (!s?.fixed || s.marker || s.inkMode || !s.pts) return;
  const pts = s.pts, n = pts.length-1;
  if (n===1) return {nodes:pts};
  if (n<5 || n>10000) return;
  if (sameXY(pts[0],pts[1])) {
    const nodes = [];
    for (let i=0;i<=n-2;i++) {
      if (sameXY(pts[i],pts[i+1]) && sameXY(pts[i],pts[i+2])) {
        nodes.push(pts[i]);
        i+=2;
      }
    }
    if (nodes.length<3 || nodes.length>8 || !sameXY(nodes.at(-1),pts[n])) return;
    const closed = sameXY(nodes[0],nodes.at(-1));
    if (closed) nodes.pop();
    // 同じ頂点を複数回通る矢印には自由変形を出さない。
    if (nodes.some((v,i)=>nodes.slice(0,i).some(p=>sameXY(p,v)))) return;
    return {nodes,closed};
  }
  if (n<24 || !sameXY(pts[0],pts[n])) return;
  // 楕円の中心と直交する2軸を復元。自由な手描きを楕円に置き換えない。
  const center = [0,1].map(j=>pts.slice(0,n).reduce((sum,p)=>sum+p[j],0)/n);
  const theta = 2*Math.PI/n;
  const axes = [0,1].map(i=>center.map((c,j)=>i
    ? (pts[1][j]-c-(pts[0][j]-c)*Math.cos(theta))/Math.sin(theta)
    : pts[0][j]-c));
  const ellipse = (t,ab) => center.map((c,j)=>c+ab[0][j]*Math.cos(t)+ab[1][j]*Math.sin(t));
  if (!pts.every(([a,b],i)=>{
    const [u,v] = ellipse(i*theta,axes);
    return Math.hypot(a-u,b-v)<.001;
  })) return;
  return {nodes:[0,1,2,3].map(i=>ellipse(i*Math.PI/2,axes)),axes,center,ellipse};
}
function reshape(model,i,p) {
  const {nodes,closed,axes,center,ellipse} = model;
  if (axes) {
    const axis = axes[i%2], len = Math.hypot(...axis);
    if (len<.01) return;
    const along = ((p[0]-center[0])*axis[0]+(p[1]-center[1])*axis[1])*(i<2?1:-1)/len;
    const next = axes.slice();
    next[i%2] = axis.map(v=>v*Math.max(2,along)/len);
    const count = Math.max(24,Math.ceil(2*Math.PI*Math.max(...next.map(a=>Math.hypot(...a)))/3.9));
    return Array.from({length:count+1},(_,k)=>[...ellipse((k%count)*2*Math.PI/count,next),1]);
  }
  const next = nodes.slice();
  next[i] = [p[0],p[1],1];
  if (next.some((q,j)=>i!==j && Math.hypot(q[0]-p[0],q[1]-p[1])<2)) return;
  return next.length===2 ? next : denseLine(closed ? [...next,next[0]] : next);
}
// 偶然交差しただけの線は結合しない。順・引いた方向を問わず、端が近い3組だけ。
function triangleOf(lines) {
  if (lines.length!==3 || lines.some(s=>s.pts?.length!==2 || !s.fixed || s.marker || s.inkMode ||
      s.c!==lines[0].c || s.w!==lines[0].w)) return;
  const [a,b] = lines[0].pts;
  const distance = (p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
  const tolerance = Math.min(16/scale,...lines.map(s=>distance(...s.pts)*.2));
  const midpoint = (p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2,1];
  for (const j of [1,2]) for (const k of [0,1]) for (const l of [0,1]) {
    const c = lines[j].pts[k], d = lines[j].pts[1-k];
    const e = lines[3-j].pts[l], f = lines[3-j].pts[1-l];
    if (Math.max(distance(b,c),distance(d,e),distance(f,a))>tolerance) continue;
    const u = midpoint(a,f), v = midpoint(b,c), w = midpoint(d,e);
    const area = Math.abs((v[0]-u[0])*(w[1]-u[1])-(v[1]-u[1])*(w[0]-u[0]));
    if (area>Math.max(distance(u,v),distance(v,w),distance(w,u))*6/scale)
      return denseLine([u,v,w,u]);
  }
}
let nodesMode = null, nodeDrag = null;
function nodeAt(a,b) {
  let best = 18/scale, found = -1;
  nodesMode?.nodes.forEach(([u,v],i)=>{
    const distance = Math.hypot(u-a,v-b);
    if (distance<best) { best = distance; found = i; }
  });
  return found;
}
function replaceShape(pts) {
  if (!canUseClipboard() || !group || !pts || group.lines.some(s=>cutting(s) || !page.items.includes(s))) return;
  const first = group.lines[0], shape = {...first,pts};
  checkpoint(null,true);
  page.items = page.items.filter(s=>!group.members.has(s) || s===first).map(s=>s===first ? shape : s);
  setGroup();
  clear(preview);
  repaintInk();
  savePage();
}
const editNodes = document.createElement("button");
editNodes.id = "editNodes";
$("quickEdit").append(editNodes);
editNodes.onclick = () => {
  if (!group || !canUseClipboard()) return;
  if (group.lines.length===3) return replaceShape(triangleOf(group.lines));
  nodesMode = controls(group.lines[0]);
  hideEdit();
  outline();
};
function movedNodes(p) {
  const original = nodesMode.nodes[nodeDrag.i];
  const to = [W,H].map((limit,j)=>Math.max(0,Math.min(limit,original[j]+p[j]-start[j])));
  return reshape(nodesMode,nodeDrag.i,to);
}

// 選んだ線の色だけを変える。形・太さ・順番と、一緒に選んだ画像はそのまま。
const colorInk = button("quickEdit", "palette", "色", () => showEdit(null, "color"));
colorInk.id = "colorInk";
const colorMenu = document.createElement("div");
colorMenu.id = "colorMenu";
colorMenu.hidden = true;
layers.append(colorMenu);
button("colorMenu", "chevron-left", "戻る", () => showEdit());
const paints = inkColors.map((c, i) => {
  const b = document.createElement("button"), dot = document.createElement("span");
  b.title = ["黒", "青", "赤", "緑", "黄"][i] + "にする";
  b.setAttribute("aria-label", b.title);
  dot.style.background = c;
  b.append(dot);
  b.onclick = () => recolor(c);
  colorMenu.append(b);
  return b;
});
function recolor(c) {
  if (layers.hidden || !canUseClipboard() || !group?.lines.some((s) => s.pts && s.c !== c)) return;
  const next = new Map(group.lines.map((s) => [s, s.pts && s.c !== c ? { ...s, c } : s]));
  if (group.lines.some((s) => cutting(s) || !page.items.includes(s))) return;
  checkpoint(null, true);
  page.items = page.items.map((s) => next.get(s) ?? s);
  // 形は同じなので、描くための計算は使い回す。
  for (const [from, to] of next) if (from !== to && paths.has(from)) paths.set(to, paths.get(from));
  setGroup([...next.values()], group.path);
  showEdit(null, "color");
  repaintInk();
  savePage();
}
// 線を選択の中心で回す。「回転」を押している間だけ回転のつまみを出し、拡大のつまみは隠す。
// 大きさを変えるつもりで回ることも、回すつもりで大きさが変わることも無いようにする。
const turnInk = button("quickEdit", "rotate-cw", "回転", () => showEdit(null, "turn"));
turnInk.id = "turnInk";
const turnMenu = document.createElement("div");
turnMenu.id = "turnMenu";
turnMenu.hidden = true;
layers.append(turnMenu);
button("turnMenu", "chevron-left", "戻る", () => showEdit());
const turnAngle = document.createElement("input");
turnAngle.id = "turnAngle";
turnAngle.type = "number";
turnAngle.step = "any";
turnAngle.title = "角度（右回り）";
turnAngle.setAttribute("aria-label", turnAngle.title);
turnAngle.onchange = () => turnTo(turnAngle.value === "" ? NaN : +turnAngle.value);
turnAngle.onkeydown = (e) => { if (e.key === "Enter") turnAngle.blur(); };
for (const [angle, label, title] of [[-90, "↺90°", "左に90度"], [-1, "↺1°", "左に1度"], [0], [1, "↻1°", "右に1度"], [90, "↻90°", "右に90度"]]) {
  if (!angle) {
    const field = document.createElement("label");
    field.append(turnAngle, "°");
    turnMenu.append(field);
    continue;
  }
  const b = document.createElement("button");
  b.textContent = label;
  b.title = title;
  b.setAttribute("aria-label", title);
  b.onclick = () => turnTo(holdTurn().angle + angle);
  turnMenu.append(b);
}
// 続けて回す間は、最初の線と中心を使う。囲む枠の中心は回すたびに動くので、元の角度に戻してもずれてしまう。
let turning = null, spin = null;
function holdTurn() {
  if (turning?.group !== group) turning = { group, from: group.lines, path: group.path, angle: 0, shift: [0, 0], u: (group.l + group.r) / 2, v: (group.t + group.b) / 2 };
  return turning;
}
const turnMode = () => !!group && !turnMenu.hidden;
// -180度より大きく180度まで、0.1度きざみ。
const tidyAngle = (n) => {
  const d = Math.round((n % 360) * 10) / 10;
  return d > 180 ? Math.round((d - 360) * 10) / 10 : d <= -180 ? Math.round((d + 360) * 10) / 10 : d || 0;
};
function turnBy(angle) {
  const { from, u, v } = turning;
  // 0度と90度では、点がちょうどの位置に来るようにする。
  const cos = Math.round(Math.cos(angle * Math.PI / 180) * 1e12) / 1e12, sin = Math.round(Math.sin(angle * Math.PI / 180) * 1e12) / 1e12;
  if (!angle) return { cos, sin, shift: [0, 0] };
  let l = Infinity, t = Infinity, right = -Infinity, bottom = -Infinity;
  for (const s of from) {
    const pad = s.w / 2;
    for (const [a, b] of s.pts) {
      const c = u + (a - u) * cos - (b - v) * sin, d = v + (a - u) * sin + (b - v) * cos;
      l = Math.min(l, c - pad); right = Math.max(right, c + pad);
      t = Math.min(t, d - pad); bottom = Math.max(bottom, d + pad);
    }
  }
  // 用紙の外へ出る分だけ、中へ戻す。用紙より大きい時は中央に置く。
  const inside = (low, high, size) => high - low > size ? (size - low - high) / 2 : low < 0 ? -low : high > size ? size - high : 0;
  return { cos, sin, shift: [inside(l, right, W), inside(t, bottom, H)] };
}
function turnTo(value) {
  if (!canUseClipboard() || !turnMode() || group.images) return;
  const g = group;
  if (g.lines.some((s) => cutting(s) || !page.items.includes(s))) return;
  const { from, path, u, v, angle: before } = holdTurn();
  const angle = Number.isFinite(value) ? tidyAngle(value) : before;
  if (angle === before) {
    showEdit(null, "turn");
    return repaintInk();
  }
  // 毎回、回す前の線から計算する。0度で元の点に戻り、誤差がたまらない。
  const { cos, sin, shift } = turnBy(angle), [dx, dy] = shift;
  const lines = from.map((s) => ({ ...s, pts: angle ? s.pts.map(([a, b, ...rest]) => [u + (a - u) * cos - (b - v) * sin + dx, v + (a - u) * sin + (b - v) * cos + dy, ...rest]) : s.pts }));
  const edits = new Map(g.lines.map((s, i) => [s, lines[i]])), shape = new Path2D();
  shape.addPath(path, new DOMMatrix().translate(dx, dy).translate(u, v).rotate(angle).translate(-u, -v));
  checkpoint(null, true);
  page.items = page.items.map((s) => edits.get(s) ?? s);
  setGroup(lines, shape);
  turning = { group, from, path, angle, shift, u, v };
  showEdit(null, "turn");
  repaintInk();
  savePage();
}
// つまみは選択の下。編集の欄が下に出る時は右か左。画面に収まらなければ、端に寄せて必ず見せる。
function turnKnob() {
  const g = group, gap = 66 / scale, u = (g.l + g.r) / 2, v = (g.t + g.b) / 2;
  const l = (24 - x) / scale, r = (desk.clientWidth - 24 - x) / scale, t = (24 - y) / scale, b = (desk.clientHeight - 24 - y) / scale;
  const sides = [[g.r + gap, v], [g.l - gap, v]];
  if (y + g.t * scale >= 80) sides.unshift([u, g.b + gap]);
  const [p, q] = sides.find(([c, d]) => c >= l && c <= r && d >= t && d <= b) ?? sides[0];
  return [Math.max(l, Math.min(r, p)), Math.max(t, Math.min(b, q))];
}
function onKnob(a, b) {
  if (!turnMode()) return false;
  const [p, q] = turnKnob();
  return Math.hypot(a - p, b - q) * scale <= 24;
}
function startSpin(a, b) {
  const { angle, shift, u, v } = holdTurn(), [p, q] = turnKnob();
  const c = u + shift[0], d = v + shift[1];
  spin = { c, d, base: angle, angle, shift, last: Math.atan2(b - d, a - c), sum: 0, reach: Math.hypot(p - c, q - d), dir: Math.atan2(q - d, p - c) };
}
function spinTo([a, b]) {
  const now = Math.atan2(b - spin.d, a - spin.c);
  // 一回りしても続きとして数える。
  spin.sum += Math.atan2(Math.sin(now - spin.last), Math.cos(now - spin.last));
  spin.last = now;
  let angle = spin.base + spin.sum * 180 / Math.PI;
  // 磁石が入っている時だけ、45度ごとの角度に1度以内で軽くそろえる。
  const near = Math.round(angle / 45) * 45;
  if (snapEnabled && Math.abs(angle - near) <= 1) angle = near;
  spin.angle = tidyAngle(angle);
  spin.shift = turnBy(spin.angle).shift;
}
function drawKnob() {
  begin(preview);
  preview.lineWidth = 2 / scale;
  preview.strokeStyle = "#1560cf";
  let [p, q] = turnKnob(), c = (group.l + group.r) / 2, d = (group.t + group.b) / 2;
  if (spin) {
    const way = spin.dir + (spin.angle - spin.base) * Math.PI / 180;
    c = turning.u + spin.shift[0];
    d = turning.v + spin.shift[1];
    p = c + spin.reach * Math.cos(way);
    q = d + spin.reach * Math.sin(way);
  }
  // 選択から軸を伸ばし、書いた線からつまみを離す。
  preview.beginPath();
  if (spin) preview.moveTo(c, d);
  else preview.moveTo(Math.max(group.l, Math.min(group.r, p)), Math.max(group.t, Math.min(group.b, q)));
  preview.lineTo(p, q);
  preview.stroke();
  preview.beginPath();
  preview.arc(p, q, 13 / scale, 0, 2 * Math.PI);
  preview.fillStyle = spin ? "#1560cf" : "white";
  preview.fill();
  preview.stroke();
  // 回す矢印の印。
  const k = 6 / scale;
  preview.strokeStyle = spin ? "white" : "#1560cf";
  preview.beginPath();
  preview.arc(p, q, k, -0.2 * Math.PI, 1.4 * Math.PI);
  preview.stroke();
  preview.beginPath();
  preview.moveTo(p + k * 1.35, q - k * 1.25);
  preview.lineTo(p + k * 0.95, q - k * 0.45);
  preview.lineTo(p + k * 0.1, q - k * 0.75);
  preview.stroke();
  if (spin) {
    // 今の角度は、手で隠れにくい中心の上に出す。
    const label = spin.angle + "°", h = 30 / scale;
    preview.font = "700 " + 17 / scale + "px system-ui";
    preview.textAlign = "center";
    preview.textBaseline = "middle";
    const w = preview.measureText(label).width + 20 / scale, top = Math.max((8 - y) / scale, d - 56 / scale);
    preview.fillStyle = spin.angle % 45 ? "#23405f" : "#1560cf";
    preview.beginPath();
    preview.roundRect(c - w / 2, top, w, h, 8 / scale);
    preview.fill();
    preview.fillStyle = "white";
    preview.fillText(label, c, top + h / 2);
  }
  preview.restore();
}
// スタンプは「スタンプ」という普通のノートに、1ページに1個ためる。全冊ZIPの控えに入り、
// 並べ替え・削除・ゴミ箱もそのまま使える。目印は book.stamps だけで、名前を変えてもよい。グループ1つがノート1冊。
// 置き場はいつも「スタンプ」フォルダ（storage.js の stampShelf）。
const stampPanel = document.createElement("div");
stampPanel.id = "stampPanel";
stampPanel.hidden = true;
stampPanel.setAttribute("role", "group");
stampPanel.setAttribute("aria-label", "スタンプ");
stampPanel.innerHTML = '<div class="line"><div id="stampGroups" role="group" aria-label="スタンプのグループ"></div><button id="closeStamps">閉じる</button></div><div class="line"><div id="stampNote" role="status"></div><button id="stampBack" hidden>元に戻す</button></div><div id="stampList"></div>';
$("editor").append(stampPanel);
let stampView = null, stampSheets = [], stampBooks = [], stampGroup = null, movingStamp = null;
// 使った時刻は、この端末の設定にだけ残す。グループを選んでいない時の並びに使う。
const stampKey = "sora.stampUsed.v1";
function stampTimes() {
  try {
    const kept = JSON.parse(localStorage.getItem(stampKey));
    return kept && typeof kept === "object" && !Array.isArray(kept) ? kept : {};
  } catch { return {}; }
}
function usedStamp(id) {
  if (!id) return;
  const kept = Object.entries({ ...stampTimes(), [id]: Date.now() }).sort((a, b) => b[1] - a[1]).slice(0, 300);
  try { localStorage.setItem(stampKey, JSON.stringify(Object.fromEntries(kept))); } catch {}
}
function closeStamps() {
  stampView?.close();
  stampView = null;
  $("carriedStamp")?.remove();
  stampSheets = [];
  stampBooks = [];
  movingStamp = null;
  $("stampList").replaceChildren();
  stampPanel.hidden = true;
  stampButton.classList.remove("active");
  stampButton.setAttribute("aria-expanded", "false");
}
// 閉じた時、板の分だけ下げてあった最初のページを上へ戻す。貼った物を選んだままなら、操作の列も出し直す。
function putAwayStamps() {
  closeStamps();
  if (group && active === null) showEdit();
  if (!ready || active !== null || !continuous() || !(columnRects().find((r) => r.n === 0)?.top > 12.5)) return;
  stopColumn();
  layout();
  if (group) showEdit();
}
$("closeStamps").onclick = putAwayStamps;
// ほかの道具を選んだら、スタンプの板はしまう。2つの道具が同時に選ばれて見えたり、紙が隠れたままになったりしない。
const shutStamps = () => { if (!stampPanel.hidden) putAwayStamps(); };
// 囲む枠を求め、紙の中央か、小さな見本に収まる位置へ写す。元の線は変えない。
function extent(items) {
  let l = Infinity, t = Infinity, right = -Infinity, bottom = -Infinity;
  for (const s of items) {
    const f = s.id ? imageFrame(s) : null, pad = s.w / 2;
    for (const [a, b] of f ? [[f.x, f.y], [f.x + f.w, f.y + f.h]] : s.pts) {
      const p = f ? 0 : pad;
      l = Math.min(l, a - p); right = Math.max(right, a + p);
      t = Math.min(t, b - p); bottom = Math.max(bottom, b + p);
    }
  }
  return { l, t, r: right, b: bottom };
}
const shiftInk = (items, dx, dy, k) => items.map((s) => s.id
  ? { ...s, x: s.x * k + dx, y: s.y * k + dy, w: s.w * k, h: s.h * k }
  : { ...s, w: s.w * k, ...(s.grid ? { grid: s.grid * k } : {}), pts: s.pts.map(([a, b, ...rest]) => [a * k + dx, b * k + dy, ...rest]) });
function centered(items, width, height, most) {
  const { l, t, r, b } = extent(items);
  const k = Math.min(most, width / Math.max(1, r - l), height / Math.max(1, b - t));
  return shiftInk(items, width / 2 - (l + r) / 2 * k, height / 2 - (t + b) / 2 * k, k);
}
async function openStamps() {
  closeStamps();
  const v = version;
  let books;
  try {
    const { rows } = await listBooks(steadyLink);
    books = await Promise.all(rows.filter((row) => row.stamps && row.folder !== bin).map((row) => db("books", row.id)));
  } catch {
    return alert("スタンプを読み取れません。");
  }
  if (v !== version || $("editor").hidden) return;
  closeStamps();
  stampBooks = books.filter(Boolean).sort((a, b) => a.title.localeCompare(b.title, "ja", { numeric: true }));
  stampPanel.hidden = false;
  stampPanel.style.top = desk.offsetTop + 5 + "px";
  stampButton.classList.add("active");
  stampButton.setAttribute("aria-expanded", "true");
  showStamps();
}
// グループを選んでいない時は全部を、最近使った順に出す。登録した時も、使ったことにする。
function showStamps(text, back = null) {
  stampView?.close();
  movingStamp = null;
  $("stampGroups").classList.remove("dropping");
  if (!stampBooks.some((b) => b.id === stampGroup)) stampGroup = null;
  const each = stampBooks.map((b) => ({ b, pages: b.pages.filter((p) => p.items.length) })), times = stampTimes();
  stampSheets = each.filter(({ b }) => !stampGroup || b.id === stampGroup).flatMap(({ b, pages }) => pages.map((sheet) => ({ sheet, from: b.id })));
  if (!stampGroup) stampSheets.sort((a, b) => (times[b.sheet.pageId] || 0) - (times[a.sheet.pageId] || 0));
  const chip = (label, id, count) => {
    const b = document.createElement("button");
    b.textContent = label + " " + count;
    if (id && id !== book.id) b.dataset.group = id;
    b.setAttribute("aria-pressed", String(stampGroup === id));
    b.onclick = () => {
      if (movingStamp) return id ? void sendStamp(id) : showStamps();
      // 選んでいるグループをもう一度押すと、選んでいない状態に戻る。
      stampGroup = stampGroup === id ? null : id;
      showStamps();
      $("stampList").scrollTop = 0;
    };
    return b;
  };
  const add = document.createElement("button");
  add.id = "newStampGroup";
  add.dataset.group = "+";
  add.textContent = "＋ グループ";
  add.onclick = () => newStampGroup();
  $("stampGroups").replaceChildren(chip("すべて", null, each.reduce((n, v) => n + v.pages.length, 0)), ...each.map(({ b, pages }) => chip(b.title, b.id, pages.length)), add);
  $("stampBack").hidden = !back;
  $("stampBack").onclick = back;
  $("stampNote").textContent = text || (stampSheets.length ? "押すと貼れます。長押しして動かすと、別のグループへ移せます。" : "投げ縄で選び、出てくる帯の判子の絵（スタンプに登録）を押すと、ここに並びます。");
  $("stampList").replaceChildren();
  stampView = previews($("stampList"), (b) => ({ items: centered(stampSheets[+b.value].sheet.items, 1980, 1400, 6) }));
  stampSheets.forEach(({ sheet }, i) => {
    const b = document.createElement("button");
    b.value = i;
    b.innerHTML = "<span>…</span>";
    b.setAttribute("aria-label", "スタンプ" + (i + 1));
    b.onclick = () => movingStamp ? showStamps() : placeStamp(sheet);
    $("stampList").append(b);
    stampView.observe(b);
  });
  if (group && active === null) showEdit();
}
async function newStampGroup(moving = movingStamp) {
  $("title").placeholder = "グループの名前";
  const answer = await ask("スタンプのグループを作る", [], "", null, false, "作る"), name = $("title").value.trim();
  $("title").placeholder = "ノート名";
  if (!answer || stampPanel.hidden) return;
  if (!name) return showStamps("名前が無いため、グループは作っていません。");
  if (stampBooks.some((b) => b.title === name)) return showStamps("同じ名前のグループがあります。");
  const v = version, id = uid();
  try {
    await keepStamp(await steadyLink(), null, { ...blank(), items: [] }, id, name);
  } catch {
    return alert("グループを作れませんでした。");
  }
  if (v !== version) return;
  stampGroup = id;
  if (moving) return sendStamp(id, moving);
  await openStamps();
  if (!stampPanel.hidden) $("stampNote").textContent = "「" + name + "」を作りました。投げ縄で選び、出てくる帯の判子の絵（スタンプに登録）を押すと、ここに入ります。";
}
async function sendStamp(to, moving = movingStamp, undoing = false) {
  if (moving.from === to) return showStamps("もうそのグループに入っています。");
  if ([moving.from, to].includes(book.id)) return showStamps("開いているノートのスタンプは移せません。");
  const v = version;
  try {
    await moveStamp(await steadyLink(), moving.from, moving.sheet.pageId, to, uid());
  } catch {
    return alert("移せませんでした。スタンプは元のグループにあります。");
  }
  if (v !== version || stampPanel.hidden) return;
  await openStamps();
  if (stampPanel.hidden) return;
  showStamps("「" + stampBooks.find((b) => b.id === to)?.title + "」に" + (undoing ? "戻しました。" : "移しました。"),
    undoing ? null : () => sendStamp(moving.from, { ...moving, from: to }, true));
  // どこへ入ったかを、少しの間だけ目立たせる。
  const into = [...$("stampGroups").children].find((b) => b.dataset.group === to);
  into?.scrollIntoView({ block: "nearest", inline: "nearest" });
  into?.classList.add("got");
  setTimeout(() => into?.classList.remove("got"), 1600);
}
// 長押しで持ち上げると、絵が指に付いて動く。グループの上で離すと、そこへ移る。
// 動かさずに離した時は、その後にグループを押しても移る。
{
  const list = $("stampList"), groups = $("stampGroups"), ghost = document.createElement("div");
  ghost.id = "carriedStamp";
  let hold = null, lift = null, swallow = false, since = 0, slide = 0;
  const drop = () => { clearTimeout(hold?.timer); hold = null; };
  const holds = (b, x, y) => {
    const r = boxOf(b);
    return x >= r.left && x <= r.right && y >= r.top - 8 && y <= r.bottom + 8;
  };
  const spots = () => [...groups.querySelectorAll("[data-group]")].filter((b) => b.dataset.group !== movingStamp?.from);
  const targetAt = (x, y) => holds(groups, x, y) ? spots().find((b) => holds(b, x, y)) : undefined;
  function raise() {
    const { id, el, x, y } = hold;
    hold = null;
    if (!el.isConnected) return;
    swallow = true;
    movingStamp = stampSheets[+el.value];
    for (const b of list.children) b.classList.toggle("along", b !== el);
    const old = el.querySelector("canvas"), copy = document.createElement("canvas");
    if (old) {
      copy.width = old.width;
      copy.height = old.height;
      copy.getContext("2d").drawImage(old, 0, 0);
    }
    ghost.replaceChildren(copy);
    $("editor").append(ghost);
    groups.classList.add("dropping");
    for (const b of spots()) b.classList.add("into");
    lift = { id, startX: x, startY: y, moved: false };
    try { list.setPointerCapture(id); } catch {}
    follow(x, y);
  }
  function follow(x, y) {
    Object.assign(lift, { x, y });
    if (Math.hypot(x - lift.startX, y - lift.startY) > 8) lift.moved = true;
    ghost.style.transform = "translate(" + (x - 42) + "px," + (y - 26) + "px) translateY(-100%)";
    const over = targetAt(x, y), group = stampBooks.find((b) => b.id === over?.dataset.group);
    $("stampNote").textContent = group ? "離すと「" + group.title + "」に入ります。" : over ? "離すと、新しいグループを作って入れます。" : "上のグループまで動かして離すと、移ります。";
    for (const b of groups.children) b.classList.toggle("over", b === over);
    slide ||= requestAnimationFrame(roll);
  }
  // グループが多い時は、左右の端に近づけると送る。
  function roll() {
    slide = 0;
    if (!lift) return;
    const r = boxOf(groups), { x, y } = lift, was = groups.scrollLeft;
    if (y > r.bottom + 8 || y < r.top - 8) return;
    groups.scrollLeft += x < r.left + 40 ? -7 : x > r.right - 40 ? 7 : 0;
    if (groups.scrollLeft !== was) follow(x, y);
  }
  function lower(over, keep = true) {
    drop();
    if (!lift) return;
    const { moved } = lift;
    lift = null;
    ghost.remove();
    for (const b of groups.children) b.classList.remove("over");
    if (over) return void (over.dataset.group === "+" ? newStampGroup() : sendStamp(over.dataset.group));
    if (moved || !keep) return showStamps();
    $("stampNote").textContent = "移す先のグループを押してください。スタンプを押すとやめます。";
  }
  list.addEventListener("pointerdown", (e) => {
    if (lift) return;
    swallow = false;
    since = e.timeStamp;
    drop();
    const el = e.target.closest("button");
    if (!el || !e.isPrimary || movingStamp) return;
    hold = { id: e.pointerId, el, x: e.clientX / unit, y: e.clientY / unit, timer: setTimeout(raise, 450) };
  });
  list.addEventListener("pointermove", (e) => {
    const x = e.clientX / unit, y = e.clientY / unit;
    if (hold && Math.hypot(x - hold.x, y - hold.y) > 8) drop();
    if (lift?.id === e.pointerId) follow(x, y);
  });
  list.addEventListener("pointerup", (e) => {
    drop();
    if (lift?.id === e.pointerId) lower(targetAt(e.clientX / unit, e.clientY / unit));
  });
  list.addEventListener("pointercancel", (e) => {
    drop();
    if (lift?.id === e.pointerId) lower(undefined, false);
  });
  list.addEventListener("touchmove", (e) => { if (lift && e.cancelable) e.preventDefault(); }, { passive: false });
  list.addEventListener("contextmenu", (e) => e.preventDefault());
  list.addEventListener("click", (e) => {
    // すき間を長く押した時も、Safariは近くの見本を押したことにする。長押しでは貼らない。
    if (e.detail && (swallow || e.timeStamp - since > 450)) e.stopPropagation();
    swallow = false;
  }, true);
}
async function placeStamp({ items, pageId }) {
  if (!canUseClipboard()) return;
  const v = version;
  $("editor").inert = true;
  try {
    for (const id of new Set(items.filter((s) => s.id).map((s) => s.id)))
      if (!(await readFile(id))?.size) throw Error();
  } catch {
    return alert("スタンプの画像を確認できないため、貼り付けませんでした。");
  } finally {
    $("editor").inert = false;
  }
  if (v !== version || !canUseClipboard()) return;
  if (cutPage || awayCut) cancelCut();
  // 登録した時の大きさのまま、板の下の見えている所の中央に貼る。用紙より大きい時だけ縮める。
  const { l, t, r, b } = extent(items), k = Math.min(1, W / (r - l), H / (b - t)), w = (r - l) * k, h = (b - t) * k;
  let u = Math.max(0, Math.min(W - w, seenMiddle(W, x, desk.clientWidth) - w / 2)), z = Math.max(0, Math.min(H - h, seenMiddle(H, y, desk.clientHeight, stampPanel.hidden ? 0 : stampPanel.offsetTop + stampPanel.offsetHeight - desk.offsetTop) - h / 2));
  // 続けて貼った時は、前のものと重ならないようにずらす。
  const first = items[0], [fx, fy] = first.id ? [first.x, first.y] : first.pts[0];
  const taken = () => page.items.some((s) => !s.id === !first.id && Math.hypot((s.id ? s.x : s.pts[0][0]) - (fx - l) * k - u, (s.id ? s.y : s.pts[0][1]) - (fy - t) * k - z) < 1);
  while (taken()) {
    const a = Math.min(W - w, u + 28 / scale), c = Math.min(H - h, z + 28 / scale);
    if (a === u && c === z) break;
    u = a;
    z = c;
  }
  const path = new Path2D();
  path.rect(l, t, r - l, b - t);
  // 貼ってすぐ動かせるように、投げ縄に替える。
  choose("lasso");
  placeInk({ lines: items, path, images: items.some((s) => s.id), members: new Set() }, [u - l * k, z - t * k, k], true);
  usedStamp(pageId);
}
async function registerStamp() {
  if (!canUseClipboard() || !group || book.stamps) return;
  if (group.lines.some((s) => cutting(s) || !page.items.includes(s))) return;
  let into;
  const v = version, tall = H > W, lines = group.lines.map(({ locked, link, ...s }) => s);
  const sheet = { ...blank(), ...(tall ? { portrait: true } : {}), items: centered(lines, tall ? 1400 : 1980, tall ? 1980 : 1400, 1) };
  $("editor").inert = true;
  try {
    const { rows } = await listBooks(steadyLink), groups = rows.filter((row) => row.stamps && row.folder !== bin);
    // 選んでいるグループへ。選んでいなければ、最後に変えたグループへ入れる。
    into = groups.find((row) => row.id === stampGroup) || groups[0];
    await keepStamp(await steadyLink(), into?.id, sheet, uid());
    usedStamp(sheet.pageId);
  } catch {
    return alert("スタンプに登録できませんでした。ノートは変わっていません。");
  } finally {
    $("editor").inert = false;
  }
  if (v !== version) return;
  await openStamps();
  $("stampNote").textContent = "「" + (into?.title || "スタンプ") + "」に登録しました。押すと貼れます。";
  if (stampGroup) $("stampList").lastChild?.scrollIntoView({ block: "nearest" });
}
const stampInk = button("quickEdit", "stamp", "スタンプに登録", registerStamp);
stampInk.id = "stampInk";
// 囲んだ範囲を写し取り、別のページやノートに貼る。写した側と元の側の両方に印が付き、行き来できる（参照リンク）。
// 写しは画像の配置に任意の項目 link、元のページに任意の項目 refs を足すだけ。旧版では普通の画像として見える。
let region = null, carry = null, cameFrom = null, flashTimer = 0;
const linkBar = document.createElement("div");
linkBar.id = "linkBar";
linkBar.hidden = true;
linkBar.innerHTML = '<div id="carryBar" hidden><img alt="写した範囲"><span>貼るページを開いて</span><button class="primary" id="dropCarry">ここに貼る</button><button class="primary" id="dropAcross" hidden>反対側に貼る</button><button id="endCarry">やめる</button></div>' +
  '<div id="returnBar" hidden><button id="goBack"><i data-lucide="chevron-left"></i>前のページに戻る</button><button id="endReturn" aria-label="戻るボタンを消す">×</button></div>';
$("editor").append(linkBar);
function showLinkBar() {
  $("carryBar").hidden = !carry;
  $("dropAcross").hidden = !rest;
  $("returnBar").hidden = !cameFrom || !!carry;
  linkBar.hidden = !carry && !cameFrom;
}
function dropCarry() {
  if (carry) URL.revokeObjectURL(carry.url);
  carry = null;
  $("carryBar").querySelector("img").removeAttribute("src");
  showLinkBar();
}
$("endCarry").onclick = dropCarry;
$("endReturn").onclick = () => { cameFrom = null; showLinkBar(); };
$("goBack").onclick = () => { if (cameFrom) follow(cameFrom, true); };
// 画面と同じ重なりで、範囲だけを細かく描く。from は描く元（今のページか、並べた欄のページ）。
async function captureBox([l, t, w, h], { sheet, source, bounds, zoom, image }) {
  const k = Math.min(3, 2600 / Math.max(w, h)), canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const c = canvas.getContext("2d");
  c.fillStyle = paperColors[paperTone(sheet)];
  c.fillRect(0, 0, canvas.width, canvas.height);
  if (sheet.dots) {
    c.save();
    c.setTransform(k, 0, 0, k, -l * k, -t * k);
    c.fillStyle = "#adb9c8";
    c.beginPath();
    for (let i = 23 + Math.max(0, Math.floor((l - 23) / dotStep)) * dotStep; i < l + w + 2; i += dotStep)
      for (let j = 16 + Math.max(0, Math.floor((t - 16) / dotStep)) * dotStep; j < t + h + 2; j += dotStep) {
        c.moveTo(i + 1.6, j);
        c.arc(i, j, 1.6, 0, 2 * Math.PI);
      }
    c.fill();
    c.restore();
  }
  if (sheet.num && bounds) {
    const p = await source.getPage(sheet.num), [bx, by, bw, bh] = bounds, temp = document.createElement("canvas");
    const u = Math.max(l, bx), v = Math.max(t, by), right = Math.min(l + w, bx + bw), bottom = Math.min(t + h, by + bh);
    if (right > u && bottom > v) {
      temp.width = Math.ceil((right - u) * k);
      temp.height = Math.ceil((bottom - v) * k);
      try {
        await p.render({ canvasContext: temp.getContext("2d"), viewport: p.getViewport({ scale: zoom * k, offsetX: (bx - u) * k, offsetY: (by - v) * k }) }).promise;
        c.drawImage(temp, (u - l) * k, (v - t) * k);
      } finally {
        temp.width = 0;
      }
    }
  }
  c.setTransform(k, 0, 0, k, -l * k, -t * k);
  for (const s of sheet.items) {
    if (!s.id || cutting(s)) continue;
    const img = await image(s.id);
    if (!img) throw Error();
    drawPhoto(c, img, s);
  }
  for (const s of sheet.items) if (s.pts && !cutting(s)) render(c, s, strokePaths(s));
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  canvas.width = 0;
  if (!blob?.size) throw Error();
  return blob;
}
async function takeRegion() {
  const box = region ?? (group && [group.l, group.t, group.r - group.l, group.b - group.t]);
  if (!canUseClipboard() || !box) return;
  const v = version;
  $("editor").inert = true;
  let blob;
  try {
    const l = Math.max(0, box[0]), t = Math.max(0, box[1]);
    const kept = [l, t, Math.min(W, box[0] + box[2]) - l, Math.min(H, box[1] + box[3]) - t];
    const cache = bitmap;
    blob = await captureBox(kept, { sheet: page, source: doc, bounds: pdfBounds, zoom: pdfScale, image: (id) => cache?.get(id) });
    if (v !== version) return;
    if (!page.pageId) {
      page.pageId = uid();
      save();
    }
    dropCarry();
    carry = { blob, box: kept, url: URL.createObjectURL(blob), book: book.id, page: page.pageId };
  } catch {
    return alert("この範囲を写し取れませんでした。");
  } finally {
    $("editor").inert = false;
  }
  $("carryBar").querySelector("img").src = carry.url;
  region = null;
  setGroup();
  clear(preview);
  showLinkBar();
}
$("dropAcross").onclick = async () => {
  if (!carry || !canUseClipboard() || !swapPane()) return;
  visiting = false;
  for (let i = 0; i < 200 && !ready; i++) await new Promise((resolve) => setTimeout(resolve, 20));
  showPane();
  await $("dropCarry").onclick();
};
$("dropCarry").onclick = async () => {
  if (!carry || !canUseClipboard()) return;
  const taken = carry, v = version, id = uid(), key = uid(), [, , bw, bh] = taken.box;
  const k = Math.min(1, W * 0.92 / bw, H * 0.92 / bh), w = bw * k, h = bh * k;
  const middle = (size, offset, view, span) => Math.max(0, Math.min(size - span, seenMiddle(size, offset, view) - span / 2));
  $("editor").inert = inserting = true;
  try {
    if (!(await writer.flush()) || writer.dirty || v !== version) throw Error();
    if (!page.pageId) page.pageId = uid();
    const item = { id, x: middle(W, x, desk.clientWidth, w), y: middle(H, y, desk.clientHeight, h), w, h,
      link: { book: taken.book, page: taken.page, box: taken.box, key } };
    const ref = { book: book.id, page: page.pageId, box: taken.box, key };
    const near = taken.book === book.id ? book.pages.findIndex((p) => p.pageId === taken.page) : -1;
    const pages = book.pages.slice();
    pages[index] = { ...page, items: [...page.items, item] };
    if (near >= 0) pages[near] = { ...pages[near], refs: [...(pages[near].refs || []), ref] };
    savedState("saving");
    const { meta, conflict } = await commitBook(await steadyLink(), { ...book, pages }, { id, blob: taken.blob });
    Object.assign(book, meta);
    checkpoint();
    page.items = pages[index].items;
    if (near >= 0) book.pages[near].refs = pages[near].refs;
    else if (rest?.book.id === taken.book) {
      // 反対側で開いているノートは、開いている方に印を足して、いつもの保存に任せる。
      const sheet = rest.book.pages.find((p) => p.pageId === taken.page);
      if (sheet) {
        sheet.refs = [...(sheet.refs || []), ref];
        rest.writer.edit();
      }
    } else await addRef(await steadyLink(), taken.book, taken.page, ref).catch(() => {});
    const img = await loadImage(taken.blob);
    (bitmap ||= new Map()).set(id, img);
    dropCarry();
    choose("lasso");
    setGroup([item]);
    showEdit();
    outline();
    savedState(conflict ? "conflict" : "saved");
  } catch {
    alert("貼り付けを保存できませんでした。写した範囲は残っています。");
    if (!writer.dirty) savedState("saved");
  } finally {
    $("editor").inert = inserting = false;
  }
};
// 印の場所。写しは画像の左、元のページは写した範囲の左。場所が無ければ用紙の中へ寄せ、重なる時は下へずらす。
const linkKey = "sora.links.v1", showLinks = document.createElement("input");
showLinks.type = "checkbox";
showLinks.id = "showLinks";
showLinks.checked = true;
showLinks.setAttribute("role", "switch");
roam(linkKey, () => {
  try { showLinks.checked = localStorage.getItem(linkKey) !== "hide"; } catch {}
});
const linkField = document.createElement("fieldset"), linkLabel = document.createElement("label");
linkField.innerHTML = "<legend>表示</legend>";
linkLabel.append("リンクの印", showLinks);
linkField.append(linkLabel);
$("lassoDone").before(linkField);
showLinks.onchange = () => {
  try { localStorage.setItem(linkKey, showLinks.checked ? "show" : "hide"); } catch {}
  if (ready) {
    clearColumn();
    placeColumn();
    repaintInk();
  }
};
function linkMarks(sheet=page, scaleAt=scale, height=H) {
  const marks = [], r = 13 / scaleAt;
  if (!showLinks.checked) return marks;
  const put = (l, t, link) => {
    const a = Math.max(r + 2 / scaleAt, l - r - 4 / scaleAt);
    let b = Math.min(height - r - 2 / scaleAt, Math.max(r + 2 / scaleAt, t + r));
    while (marks.some((m) => Math.hypot(m.a - a, m.b - b) < 2 * r)) b += 2 * r + 3 / scaleAt;
    marks.push({ a, b, link });
  };
  for (const s of sheet.items) {
    if (!s.id || !s.link || cutting(s) || delta && group?.members.has(s)) continue;
    const f = imageFrame(s);
    put(f.x, f.y, s.link);
  }
  if (Array.isArray(sheet.refs)) for (const ref of sheet.refs) if (goodBox(ref?.box)) put(ref.box[0], ref.box[1], { ...ref, back: true });
  return marks;
}
const markAt = ([a, b]) => linkMarks().find((m) => Math.hypot(m.a - a, m.b - b) * scale <= 22);
function paintMarks(c,sheet=page,k=scale) {
  for (const { a, b, link } of linkMarks(sheet,k,paperSizes.get(sheet)?.height || H)) {
    c.globalAlpha = 1;
    c.setLineDash([]);
    c.beginPath();
    c.arc(a, b, 11 / k, 0, 2 * Math.PI);
    c.fillStyle = link.back ? "#e8f0ff" : "#1560cf";
    c.fill();
    c.lineWidth = 1.5 / k;
    c.strokeStyle = "#1560cf";
    c.stroke();
    // 鎖の印。2つの輪を斜めに並べる。
    c.save();
    c.translate(a, b);
    c.rotate(-Math.PI / 4);
    c.strokeStyle = link.back ? "#1560cf" : "white";
    c.lineCap = "round";
    for (const side of [-1, 1]) {
      c.beginPath();
      c.roundRect((side < 0 ? -7.2 : -0.8) / k, -2.7 / k, 8 / k, 5.4 / k, 2.7 / k);
      c.stroke();
    }
    c.restore();
  }
}
const goodBox = (box) => Array.isArray(box) && box.length === 4 && box.every(Number.isFinite);
// 着いた先で、写した範囲を少しの間だけ囲む。書き始めたら消える。
function flash(box) {
  clearTimeout(flashTimer);
  if (!goodBox(box) || active !== null) return;
  begin(preview);
  preview.fillStyle = "rgba(255, 207, 35, .22)";
  preview.strokeStyle = "#e0a800";
  preview.lineWidth = 3 / scale;
  preview.beginPath();
  preview.rect(...box);
  preview.fill();
  preview.stroke();
  preview.restore();
  const v = version;
  flashTimer = setTimeout(() => {
    if (v === version && active === null && !group && !loop) clear(preview);
  }, 2500);
}
function dropRef(link) {
  if (!confirm("貼った写しが見つかりません。ここに残っている印を消しますか？")) return;
  page.refs = page.refs.filter((ref) => ref?.key !== link.key);
  if (!page.refs.length) delete page.refs;
  savePage();
  repaintInk();
}
async function follow(link, returning = false) {
  if (!canUseClipboard() || !page) return;
  const origin = { book: book.id, page: page.pageId, box: null };
  let at = link.book === book.id || !link.book ? book.pages.findIndex((p) => p.pageId === link.page) : -1, target = null;
  if (at < 0) {
    $("editor").inert = true;
    try {
      // ZIPから戻したノートは番号が変わるので、無ければ同じページを持つノートを探す。
      target = await db("books", link.book);
      if (!target?.pages.some((p) => p.pageId === link.page)) {
        target = null;
        at = book.pages.findIndex((p) => p.pageId === link.page);
        if (at < 0)
          for (const row of (await listBooks(steadyLink)).rows) {
            const b = await db("books", row.id);
            if (b?.pages.some((p) => p.pageId === link.page)) { target = b; break; }
          }
      }
    } catch {
      return alert("リンク先を読み取れませんでした。");
    } finally {
      $("editor").inert = false;
    }
    if (at < 0 && !target) {
      if (link.back) return void dropRef(link);
      return alert("リンク先のページが見つかりません。ゴミ箱に入れたか、ノートを消した可能性があります。");
    }
  }
  let box = link.box;
  // 元のページから写しへ行く時は、写しが今ある場所を囲む。
  const placed = (p) => p.items.find((s) => s.id && s.link?.key === link.key);
  const pages = target ? target.pages : book.pages;
  let spot = target ? pages.findIndex((p) => p.pageId === link.page) : at;
  if (link.back) {
    // 写しを別のページへ移した時は、移した先へ行く。どこにも無ければ、残った印を消せるようにする。
    if (!placed(pages[spot])) spot = pages.findIndex(placed);
    if (spot < 0) return void dropRef(link);
    const f = imageFrame(placed(pages[spot]));
    box = [f.x, f.y, f.w, f.h];
    if (!target) at = spot;
  }
  const goal = pages[spot];
  if (rest && !returning) {
    // 2画面の時は、押した側のページを動かさず、反対側に行き先を出す。
    const id = (target || book).id;
    if (rest.book.id === id) {
      if (!swapPane()) return;
      visiting = false;
      const n = book.pages.findIndex((p) => p.pageId === goal.pageId);
      if (n !== index || !ready) await show(n);
      showPane();
    } else if (!swapPane() || !(await fillPane(id, goal.pageId))) return showPane();
    if (page.pageId === goal.pageId) flash(box);
    return;
  }
  if (target && rest) {
    if (!(await fillPane(target.id, goal.pageId))) return;
  } else if (target) {
    const from = book.id;
    await $("back").onclick();
    if (!$("editor").hidden) return;
    await openBook({ id: target.id }, false, undefined, goal.pageId);
    if ($("editor").hidden || book.id === from) return;
  } else if (at !== index) await show(at);
  cameFrom = returning ? null : origin;
  showLinkBar();
  if (page.pageId === goal.pageId) flash(box);
}
// PDFにもともとあるページへのリンクを、指で押して開く。外のサイトへのリンクは開かない。
async function followPDF([a, b]) {
  if (!page.num || !pdfBounds || !doc) return;
  const v = version, sheet = page.num;
  try {
    const { d, at: before } = await doc.part(sheet), p = await d.getPage(sheet - before), [u, w] = p.getViewport({ scale: pdfScale }).convertToPdfPoint(a - pdfBounds[0], b - pdfBounds[1]);
    const hit = (await p.getAnnotations()).find((n) => n.subtype === "Link" && n.dest &&
      u >= Math.min(n.rect[0], n.rect[2]) && u <= Math.max(n.rect[0], n.rect[2]) && w >= Math.min(n.rect[1], n.rect[3]) && w <= Math.max(n.rect[1], n.rect[3]));
    if (!hit) return;
    const dest = typeof hit.dest === "string" ? await d.getDestination(hit.dest) : hit.dest;
    const num = (typeof dest?.[0] === "number" ? dest[0] : await d.getPageIndex(dest[0])) + 1 + before;
    const at = book.pages.findIndex((q) => q.num === num);
    if (v !== version || at < 0 || at === index || !canUseClipboard()) return;
    const origin = { book: book.id, page: page.pageId, box: null };
    await show(at);
    cameFrom = origin;
    showLinkBar();
  } catch {}
}
function showRegion() {
  const [l, t, w] = region;
  begin(preview);
  preview.strokeStyle = "#1560cf";
  preview.lineWidth = 2 / scale;
  preview.setLineDash([6 / scale, 4 / scale]);
  preview.strokeRect(...region);
  preview.restore();
  showEdit([l + w / 2, t]);
  $("pasteHere").hidden = !clip;
  linkInk.hidden = false;
}
// 2画面。左右とも通常の編集画面で、どちらも正本。用紙の面は2組あるが、筆記の受け取りは1つだけ。
// 触れた側の状態を丸ごと持ち替えてから、いつもの処理に渡す。書いている間は持ち替えない。
// rest は今使っていない側の状態。front と rest.view は、どちらの場所（slot）にあるかと上の帯を持つ。
let rest = null, front = { slot: 0 }, focused = front, visiting = false, visitTimer = 0, chooser = null, borrowTimer = 0;
const splitKey = "sora.split.v1", editor = $("editor");
const saveStates = new WeakMap();
const sideButton = document.createElement("button");
sideButton.id = "sideOpen";
sideButton.title = "2画面";
sideButton.setAttribute("aria-label", sideButton.title);
sideButton.setAttribute("aria-pressed", "false");
sideButton.innerHTML = '<i data-lucide="columns-2"></i>';
$("fit").before(sideButton);
const divider = document.createElement("div");
divider.id = "divider";
divider.hidden = true;
divider.tabIndex = 0;
divider.setAttribute("role", "separator");
divider.setAttribute("aria-label", "2画面の広さ");
divider.innerHTML = "<i></i>";
editor.append(divider);
function readSplit() {
  try { return JSON.parse(localStorage.getItem(splitKey)) || {}; } catch { return {}; }
}
function writeSplit(change) {
  try { localStorage.setItem(splitKey, JSON.stringify({ ...readSplit(), ...change })); } catch {}
}
function setSplit(value) {
  const v = Math.max(30, Math.min(70, Math.round(value) || 50));
  editor.style.setProperty("--a", v + "fr");
  editor.style.setProperty("--b", 100 - v + "fr");
  divider.setAttribute("aria-valuemin", 30);
  divider.setAttribute("aria-valuemax", 70);
  divider.setAttribute("aria-valuenow", v);
  return v;
}
let gripEdge;
// 動かしている間は仕切りだけを動かし、離した時に1回だけ用紙を合わせ直す。
{
  let held = null;
  const wide = () => matchMedia("(orientation: landscape)").matches;
  // 左右（上下）の面の広さと、仕切りの中心が動ける範囲。上下の時は、間に下の面の帯が入る。
  const range = () => {
    const a = boxOf(document.querySelector('.desk[data-slot="0"], .shelf[data-slot="0"]'));
    const b = boxOf(document.querySelector('.desk[data-slot="1"], .shelf[data-slot="1"]'));
    return wide() ? [a.right - a.left, b.right - b.left] : [a.bottom - a.top, b.bottom - b.top];
  };
  // 中央の近く（片側12px）では、中央に吸い付く。
  const pull = (e) => {
    const move = (wide() ? e.clientX - held.x : e.clientY - held.y) / unit, [a, b] = held.size, middle = (b - a) / 2;
    const at = Math.max((a + b) * 0.3 - a, Math.min((a + b) * 0.7 - a, move)), snap = Math.abs(at - middle) <= 12;
    return { move: snap ? middle : at, snap, share: snap ? 50 : (a + at) / (a + b) * 100 };
  };
  const hold = (e) => {
    if (active !== null) return;
    held = { id: e.pointerId, x: e.clientX, y: e.clientY, size: range() };
    try { divider.setPointerCapture(e.pointerId); } catch {}
  };
  const release = () => {
    held = null;
    divider.style.transform = "";
    divider.classList.remove("middle");
  };
  divider.onpointerdown = (e) => {
    e.preventDefault();
    hold(e);
  };
  // 見た目は細いので、両側8pxまでは指でもつまめる。ペンは仕切りのすぐ脇から書けるように、用紙へ通す。
  // 受け取りの登録は増やさず、2画面の間だけ働く usePane から呼ぶ。つまんだ時は true。
  gripEdge = (e) => {
    if (e.pointerType === "pen" || divider.hidden || active !== null || held || fingers.size || e.target.closest("button, #divider, dialog")) return false;
    const r = divider.getBoundingClientRect(), x = wide() ? 8 * unit : 0, y = wide() ? 0 : 8 * unit;
    if (e.clientX < r.left - x || e.clientX > r.right + x || e.clientY < r.top - y || e.clientY > r.bottom + y) return false;
    e.stopPropagation();
    hold(e);
    return true;
  };
  divider.onpointermove = (e) => {
    if (held?.id !== e.pointerId) return;
    // 書き始めたら、触れていた手で仕切りを動かさない。
    if (active !== null) return release();
    const { move, snap } = pull(e);
    divider.style.transform = "translate" + (wide() ? "X(" : "Y(") + move + "px)";
    divider.classList.toggle("middle", snap);
  };
  divider.onpointerup = divider.onpointercancel = (e) => {
    if (held?.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - held.x, e.clientY - held.y) > 4 * unit;
    const { share } = pull(e), writing = active !== null;
    release();
    if (moved && !writing && e.type === "pointerup") writeSplit({ share: setSplit(share) });
  };
  divider.onkeydown = (e) => {
    const d = { ArrowLeft: -5, ArrowUp: -5, ArrowRight: 5, ArrowDown: 5 }[e.key];
    if (!d) return;
    e.preventDefault();
    writeSplit({ share: setSplit(+divider.getAttribute("aria-valuenow") + d) });
  };
}
// 帯は左右で同じ高さ。題名を押すと、その側のノートを選び直せる。
function makeBar(view) {
  const bar = document.createElement("div");
  bar.className = "paneBar";
  bar.innerHTML = '<button class="paneName" title="この側のノートを選ぶ"><b></b><i data-lucide="chevron-down"></i></button><span class="panePage"></span><button class="paneSwap" title="左右を入れ替える" aria-label="左右を入れ替える"><i data-lucide="arrow-left-right"></i></button><button class="paneClose" title="この側を閉じる" aria-label="この側を閉じる"><i data-lucide="x"></i></button>';
  bar.querySelector(".paneName").onclick = () => (chooser?.view === view ? closeChooser() : openChooser(view));
  bar.querySelector(".paneSwap").onclick = flipPanes;
  bar.querySelector(".paneClose").onclick = () => closePane(view);
  view.bar = bar;
  editor.append(bar);
  lucide.createIcons();
}
const views = () => (rest ? [front, rest.view] : chooser?.fresh ? [front, chooser.view] : [front]);
function showBars() {
  const all = views(), split = all.length === 2;
  editor.classList.toggle("split", split);
  sideButton.setAttribute("aria-pressed", String(split));
  divider.hidden = !split;
  desk.dataset.slot = split ? front.slot : 0;
  if (rest) rest.desk.dataset.slot = rest.view.slot;
  if (chooser) chooser.el.dataset.slot = split ? chooser.view.slot : 0;
  if (!split) {
    front.bar?.remove();
    front.bar = null;
    front.slot = 0;
    return;
  }
  for (const view of all) {
    if (!view.bar) makeBar(view);
    const b = view === front ? book : view === rest?.view ? rest.book : null, n = view === front ? index : rest?.index;
    view.bar.dataset.slot = view.slot;
    view.bar.classList.toggle("on", view === focused);
    view.bar.querySelector("b").textContent = b ? b.title : "並べるノートを選ぶ";
    view.bar.querySelector(".panePage").textContent = b ? n + 1 + " / " + b.pages.length : "";
    view.bar.querySelector(".paneSwap").hidden = !rest;
  }
}
// 上と下の並びを、使っている側に合わせる。
function showPane() {
  if (!book || !page || visiting) return;
  focused = front;
  planAhead(600);
  $("name").textContent = book.title;
  updatePageMenu(index);
  showMark();
  $("paperSettings").hidden = !!page.num && !page.margin;
  $("fit").textContent = Math.round(zoom * 100) + "%";
  $("cancelCut").hidden = !cutPage;
  showLinkBar();
  showBars();
  showSaved();
}
function packPane() {
  return { view: front, desk, paper, ink, base, ctx, bg, live, preview, book, page, index, doc, writer, pdfBounds, W, H, scale, x, y, zoom,
    history, redo, bitmap, ready, visited, sharp, pdfScale, neighbors, paperSizes, visibleImages, fittedWidth, fittedHeight, pixelX, pixelY,
    cameFrom, paths, way: swipeWay.value, stale: false, drawn: drawnState(page) };
}
function unpackPane(s) {
  ({ view: front, desk, paper, ink, base, ctx, bg, live, preview, book, page, index, doc, writer, pdfBounds, W, H, scale, x, y, zoom,
    history, redo, bitmap, ready, visited, sharp, pdfScale, neighbors, paperSizes, visibleImages, fittedWidth, fittedHeight, pixelX, pixelY,
    cameFrom, paths } = s);
  swipeWay.value = s.way;
}
// 番号（id）は、いつも使っている側に付ける。
function nameParts(s, on) {
  for (const [key, id] of [["desk", "desk"], ["paper", "paper"], ["ink", "ink"], ["base", "base"], ["live", "live"]])
    if (on) s[key].id = id;
    else s[key].removeAttribute("id");
}
// 使っていない側が、描いた時から変わっていないかを見る。同じページを両側で開いた時や、片側の操作がもう片側に及んだ時に描き直す。
const drawnState = (p) => p && { items: p.items, count: p.items.length, refs: p.refs, dots: p.dots, tone: paperTone(p) };
function restStale() {
  if (!rest) return false;
  const now = drawnState(rest.page), old = rest.drawn;
  return rest.stale || !rest.ready || Object.keys(now).some((key) => now[key] !== old[key]);
}
function canSwap() {
  return !!rest && !!rest.book && active === null && !inserting && !loading && !cropping && !editor.hidden && !editor.inert &&
    !writing && !document.querySelector("dialog[open]");
}
function swapPane() {
  if (!canSwap()) return false;
  forgetEntry();
  hideEdit();
  tap = null;
  dropSwipe();
  stopColumn();
  fingers.clear();
  region = null;
  if (group || loop) {
    setGroup();
    clear(preview);
  }
  // 途中の読み込みは止め、手が空いた時にこの側へ戻って続ける。書く側を待たせない。
  let stale = !ready || !!sharpTimer || !!sharpTask || !!raf || [...(bitmap?.values() || [])].some((v) => v instanceof Promise);
  for (const t of [...neighbors.values()]) if (!t.canvas) {
    freeNeighbor(t);
    stale = true;
  }
  stopSharp();
  stopAhead();
  pageRender?.cancel();
  pageRender = null;
  if (bitmap) for (const [id, v] of bitmap) if (v instanceof Promise) bitmap.delete(id);
  leaving = null;
  pendingZoom = null;
  version++;
  frame++;
  const next = rest, mine = packPane();
  mine.stale = stale;
  nameParts(mine, false);
  rest = mine;
  unpackPane(next);
  nameParts(next, true);
  // 同じページを両側で開いている時は、取り消しの履歴も1つにする。
  if (page === mine.page) {
    history = mine.history;
    redo = mine.redo;
  }
  next.again = next.stale || !next.ready || Object.entries(drawnState(page)).some(([key, v]) => next.drawn[key] !== v);
  showSteps();
  if (next.again) revive(next.ready);
  return true;
}
// 中断していた表示を続ける。書き始めを遅らせないよう、描き直しは次の順番に回す。
function revive(shown) {
  if (!shown) return void show(index);
  const v = version;
  setTimeout(() => {
    if (v !== version || !ready) return;
    if (fittedWidth !== desk.clientWidth || fittedHeight !== desk.clientHeight) {
      if (active === null) fit();
      return;
    }
    fillPaperAgain();
    placeColumn();
    draw();
    planSharp(0);
  });
}
// 台紙の色が反対側で変わった時だけ、余白を塗り直す。PDFの絵は残る。
function fillPaperAgain() {
  if (base.width) fillPaper();
}
// 触れた側に切り替える。ペンは最初の一画から、その側に書ける。
function usePane(e) {
  if (e.type === "pointerdown" && gripEdge(e)) return;
  if (!rest || !rest.desk.contains(e.target)) {
    if (desk.contains(e.target) && visiting) {
      visiting = false;
      setTimeout(showPane);
    } else if (rest && desk.contains(e.target) && focused !== front) setTimeout(showPane);
    return;
  }
  const pen = e.type === "touchstart" ? [...e.changedTouches].some((t) => t.touchType === "stylus") : e.pointerType !== "touch";
  // 書いている間と書いた直後に反対側へ触れた手は、手のひらとして扱う。
  if (!pen && (active !== null || performance.now() - lifted < 350)) return;
  if (pen && active !== null) finish();
  clearTimeout(borrowTimer);
  visiting = false;
  if (!swapPane()) return;
  // 書き始めと同じ瞬間に、ページの一覧などを作り直さない。
  borrowTimer = setTimeout(showPane, pen ? 0 : 120);
}
function hoverPane(e) {
  if (e.pointerType === "pen" && e.buttons === 1 && e.pointerId !== seenPen && active === null) usePane(e);
}
// 裏で反対側を描き直している間に道具やボタンを押したら、先に使っている側へ戻す。
function backToFocus() {
  if (!rest || !visiting) return;
  if (focused !== front) swapPane();
  visiting = false;
  showPane();
}
function pressOutside(e) {
  if (visiting && !desk.contains(e.target) && !rest?.desk.contains(e.target)) backToFocus();
}
// 2画面の間だけ受け取る。1画面の時の筆記の受け取りは変えない。返事を待たせない登録（passive）にして、抜けの原因を増やさない。
function watchPanes(on) {
  const way = { capture: true, passive: true };
  for (const [type, handler] of [["pointerdown", usePane], ["touchstart", usePane], ["pointerover", hoverPane],
    ["pointerdown", pressOutside], ["click", pressOutside], ["keydown", pressOutside]])
    on ? window.addEventListener(type, handler, way) : window.removeEventListener(type, handler, way);
}
function planVisit(wait = 250) {
  clearTimeout(visitTimer);
  if (rest && !visiting && restStale()) visitTimer = setTimeout(visitRest, wait);
}
async function visitRest() {
  if (!rest || visiting || !restStale()) return;
  if (!canSwap() || !ready || fingers.size || glide || strip || group || region || performance.now() - lifted < 600 || document.hidden) return planVisit();
  visiting = true;
  const home = front;
  swapPane();
  const began = performance.now(), v = () => visiting && front !== home;
  // 用紙・画像・隣のページがそろうまで待つ。触れたらすぐにやめる。
  await new Promise((resolve) => setTimeout(resolve, 30));
  while (v() && performance.now() - began < 6000 && (!ready || sharpTimer || sharpTask || [...(bitmap?.values() || [])].some((p) => p instanceof Promise) ||
      [...neighbors.values()].some((t) => !t.canvas && !t.el.textContent)))
    await new Promise((resolve) => setTimeout(resolve, 30));
  if (!v()) return;
  swapPane();
  // 読めないページで何度もやり直さない。
  if (rest) {
    rest.stale = false;
    if (!rest.ready) rest.drawn = drawnState(rest.page);
  }
  visiting = false;
  showBars();
}
// 新しい面。用紙の寸法は、ノートを開いた時に決まる。
function newParts() {
  const el = document.createElement("div");
  el.className = "desk";
  el.innerHTML = '<div class="paper"><canvas></canvas></div><canvas></canvas><canvas></canvas>';
  const [b, i, l] = el.querySelectorAll("canvas");
  for (const canvas of [i, l]) canvas.style.cssText = "left:0;top:0;pointer-events:none";
  desk.after(el);
  wireDesk(el);
  return { desk: el, paper: el.firstChild, base: b, ink: i, live: l, ctx: i.getContext("2d"), bg: b.getContext("2d"), preview: l.getContext("2d") };
}
// 面を片付ける。同じノートを反対側でも開いている時は、ノート・PDF・保存の係を残す。
function releasePane(s, kept) {
  for (const t of s.neighbors.values()) {
    t.stopped = true;
    t.pdf?.cancel();
    t.el.remove();
    for (const c of [t.canvas, t.held, t.under]) if (c) c.width = 0;
  }
  s.neighbors.clear();
  if (s.sharp) {
    s.sharp.canvas.remove();
    s.sharp.canvas.width = 0;
  }
  if (s.book && s.book !== kept?.book) {
    s.writer?.close();
    closeDoc(s.doc);
  }
}
function dropRest() {
  if (!rest) return;
  clearTimeout(visitTimer);
  clearTimeout(borrowTimer);
  visiting = false;
  releasePane(rest, { book });
  for (const c of [rest.ink, rest.base, rest.live]) c.width = 0;
  rest.desk.remove();
  rest.view.bar?.remove();
  rest = null;
  watchPanes(false);
}
async function settled(w) {
  return !w || ((await w.flush()) && !w.dirty);
}
// 使っている面に、ノートを開く。反対側と同じノートなら、同じ1冊を見る。
async function fillPane(id, pageId) {
  const v = version, old = book;
  let b, d = null, own;
  editor.inert = true;
  try {
    if (old && !(await settled(writer))) throw Error();
    const same = old?.id === id ? { book, doc, writer, visited } : rest?.book?.id === id ? rest : null;
    if (same) ({ book: b, doc: d, writer: own } = same);
    else {
      b = await db("books", id);
      if (!b) throw Error();
      d = await bookPDF(b, true);
    }
    if (v !== version) {
      if (!same) d?.destroy();
      return false;
    }
    if (cutPage && !b.pages.includes(cutPage) && !rest?.book?.pages.includes(cutPage)) cancelCut();
    setGroup();
    clear(preview);
    clearColumn();
    dropSharp();
    releaseImages();
    if (old && b !== old) {
      leavePage();
      if (old !== rest?.book) {
        writer.close();
        closeDoc(doc);
      }
    }
    if (b !== old) {
      page = null;
      history = [];
      redo = [];
      paperSizes = new WeakMap();
      visited = same ? same.visited : new Map();
    }
    book = b;
    doc = d;
    writer = own || makeWriter(b);
    ready = false;
    cameFrom = null;
    showSwipeWay();
  } catch {
    alert("このノートを開けません。元のノートはそのままです。");
    return false;
  } finally {
    editor.inert = false;
  }
  const at = pageId ? book.pages.findIndex((p) => p.pageId === pageId) : -1;
  await show(at >= 0 ? at : lastPlace());
  showPane();
  return true;
}
// もう半分を作って、そこにノートを開く。今のノートはそのまま残る。
async function openBeside(id, pageId) {
  if (rest) {
    if (front.slot === 0 && !swapPane()) return false;
    visiting = false;
    return fillPane(id, pageId);
  }
  if (!canUseClipboard()) return false;
  setGroup();
  dropSwipe();
  stopColumn();
  stopSharp();
  version++;
  frame++;
  const mine = packPane();
  mine.stale = true;
  nameParts(mine, false);
  rest = mine;
  front.slot = 0;
  const parts = newParts();
  unpackPane({ ...parts, view: { slot: 1 }, book: null, page: null, index: 0, doc: null, writer: null, pdfBounds: null, zoom: 1, history: [], redo: [],
    bitmap: null, ready: false, visited: new Map(), sharp: null, pdfScale: 1, neighbors: new Map(), paperSizes: new WeakMap(), visibleImages: new Set(),
    pixelX: 1, pixelY: 1, cameFrom: null, paths: new WeakMap(), way: "" });
  nameParts(parts, true);
  watchPanes(true);
  paper.hidden = true;
  deskSize.observe(desk);
  showBars();
  if (await fillPane(id, pageId)) {
    keepPair();
    planVisit(0);
    return true;
  }
  // 開けなかった時は、元の1画面に戻す。
  const lost = packPane();
  nameParts(lost, false);
  unpackPane(mine);
  nameParts(mine, true);
  rest = lost;
  dropRest();
  version++;
  showBars();
  showPane();
  revive(ready);
  return false;
}
function keepPair() {
  if (!rest || !book) return;
  const pair = [];
  for (const s of [{ view: front, book, page }, rest]) pair[s.view.slot] = [s.book.id, s.page?.pageId];
  writeSplit({ pair });
}
function flipPanes() {
  if (!rest || active !== null) return;
  [front.slot, rest.view.slot] = [rest.view.slot, front.slot];
  // 画面の読み上げとキーの順番も、見た目の順にそろえる。
  showBars();
  keepPair();
}
async function closePane(view) {
  if (chooser) {
    const own = chooser.view;
    closeChooser();
    if (own === view && !rest) return;
  }
  if (!rest || !letGo() || editor.inert) return;
  visiting = false;
  keepPair();
  if (view === front && !swapPane()) return;
  editor.inert = true;
  const ok = rest.book === book || (await settled(rest.writer));
  editor.inert = false;
  if (!ok) return alert("保存できないため閉じませんでした。「未保存・再試行」で保存してからお試しください。");
  if (cutPage && !book.pages.includes(cutPage)) cancelCut();
  dropRest();
  showPane();
}
// ノートの一覧を、選ぶ側に出す。押すとその側に開く。
async function openChooser(view) {
  if (!book || active !== null || editor.inert) return;
  closeChooser();
  backToFocus();
  const el = document.createElement("div"), fresh = !view;
  el.className = "shelf";
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", "並べるノートを選ぶ");
  chooser = { el, fresh, view: view || { slot: 1 } };
  const own = chooser;
  editor.append(el);
  if (fresh) front.slot = 0;
  setSplit(readSplit().share);
  showBars();
  let rows = [];
  try {
    ({ rows } = await listBooks(steadyLink));
  } catch {}
  if (chooser !== own) return;
  if (!rows.length) {
    el.textContent = "ノートの一覧を読み取れません。";
    return;
  }
  const find = document.createElement("input"), list = document.createElement("div"), cards = new Map();
  find.type = "search";
  find.placeholder = "題名で探す";
  find.setAttribute("aria-label", "並べるノートを題名で探す");
  list.className = "shelfList";
  const card = (title, note, run) => {
    const b = document.createElement("button");
    b.className = "shelfBook";
    b.innerHTML = '<span class="cover" aria-hidden="true"></span><strong></strong><small></small>';
    b.querySelector("strong").textContent = title;
    b.querySelector("small").textContent = note;
    b.onclick = run;
    list.append(b);
    return b;
  };
  const pick = async (id, pageId) => {
    if (editor.inert) return;
    closeChooser(true);
    if (own.fresh) return void (await openBeside(id, pageId));
    if (view !== front && !swapPane()) return showBars();
    visiting = false;
    await fillPane(id, pageId);
    keepPair();
  };
  if (fresh) {
    // 前回の組み合わせのうち、今のノートの相手。
    const pair = readSplit().pair, mate = Array.isArray(pair) && pair.length === 2 && pair.some((p) => p?.[0] === book.id) &&
      (pair[0][0] === book.id ? pair[1] : pair[0]), row = mate && rows.find((r) => r.id === mate[0] && r.folder !== bin);
    if (row) card("前回の組み合わせ", row.title, () => pick(...mate)).classList.add("last");
  }
  const here = view && view !== front ? rest.book : book;
  if (!view) card("同じノートの別ページ", here.title, () => pick(here.id, (here.pages[index + 1] || here.pages[index]).pageId)).classList.add("last");
  for (const row of rows) {
    if (row.stamps || row.id === here.id || row.folder === bin) continue;
    cards.set(card(row.title, row.count + "ページ ・ " + new Date(row.time).toLocaleDateString("ja-JP"), () => pick(row.id)), row);
  }
  find.oninput = () => {
    const words = plain(find.value).split(/\s+/).filter(Boolean);
    for (const [b, row] of cards) b.hidden = !words.every((w) => plain(row.title).includes(w));
    for (const b of list.querySelectorAll(".last")) b.hidden = !!words.length;
  };
  el.append(find, list);
  startCovers(cards, el);
}
function closeChooser(going = false) {
  if (!chooser) return;
  stopCovers();
  chooser.el.remove();
  if (chooser.fresh) chooser.view.bar?.remove();
  chooser = null;
  if (!going) showBars();
}
sideButton.onclick = () => {
  if (chooser?.fresh) return closeChooser();
  if (rest) return closePane(views().find((v) => v.slot === 1));
  if (letGo()) openChooser();
};
const linkInk = button("quickEdit", "link", "写してリンク", takeRegion);
linkInk.id = "linkInk";
linkInk.append("写してリンク");
const retype = button("quickEdit", "type", "文字を直す", () => {
  if (!layers.hidden && group?.lines.length === 1) beginText(group.lines[0]);
});
const moreEdit = button("quickEdit", "ellipsis", "詳細", () =>
  showEdit(null, true),
);
moreEdit.id = "moreEdit";
$("returnEdit").onclick = () => showEdit();
// ロックは添付ファイルではなく、このページの配置だけに付ける。
function setImageLock(item, locked) {
  if (layers.hidden || !canUseClipboard() || !item?.id) return;
  const i = page.items.indexOf(item);
  if (i < 0 || cutting(item) || !!item.locked === locked) return;
  const next = { ...item };
  if (locked) next.locked = true;
  else delete next.locked;
  checkpoint(null, true);
  page.items[i] = next;
  setGroup();
  clear(preview);
  savePage();
}
$("lockImage").onclick = () => {
  if (!$("orderMenu").hidden && group?.lines.length === 1)
    setImageLock(group.lines[0], true);
};
$("unlockImage").onclick = () => setImageLock(unlockTarget, false);
function showEdit(at = null, details = false) {
  if (!group && !at) return;
  pastePoint = at;
  const single = group?.images && group.lines.length === 1;
  const images = single ? page.items.filter((s) => s.id && !cutting(s)) : [];
  $("unlockImage").hidden = true;
  moreEdit.hidden = !single;
  retype.hidden = !!at || !single || !textOf(group.lines[0]);
  cropButton.hidden = !retype.hidden;
  $("front").hidden = $("behind").hidden = images.length < 2;
  $("quickEdit").hidden = !!details;
  $("orderMenu").hidden = details !== true;
  const lines = group?.lines.filter((s) => s.pts) ?? [];
  editNodes.hidden = !!at || !group || group.images || !(lines.length===1 ? controls(lines[0]) : triangleOf(lines));
  editNodes.textContent = lines.length===3 ? "三角に結合" : "点を編集";
  colorInk.hidden = !!at || !lines.length;
  colorMenu.hidden = details !== "color";
  turnInk.hidden = !!at || !lines.length || group.images;
  stampInk.hidden = !!at || !!book.stamps;
  linkInk.hidden = !!at;
  const turned = turnMode();
  turnMenu.hidden = details !== "turn";
  if (!turnMenu.hidden) turnAngle.value = holdTurn().angle;
  if (turned !== turnMode()) outline();
  paints.forEach((b, i) => b.setAttribute("aria-pressed", lines.every((s) => s.c === inkColors[i])));
  $("pasteHere").hidden = !at;
  for (const b of [cutInk, copyInk, pasteInk, deleteInk]) b.hidden = !!at;
  if (single) {
    $("front").disabled = group.lines[0] === images.at(-1);
    $("behind").disabled = group.lines[0] === images[0];
  }
  positionEdit(at);
}
function showUnlock(item, at) {
  unlockTarget = item;
  $("quickEdit").hidden = $("orderMenu").hidden = colorMenu.hidden = turnMenu.hidden = true;
  $("unlockImage").hidden = false;
  positionEdit(at);
}
function positionEdit(at) {
  layers.hidden = false;
  const w = layers.offsetWidth,
    h = layers.offsetHeight;
  const top = y + (at ? at[1] : group.t) * scale - h - 14;
  const bottom = y + (at ? at[1] : group.b) * scale + 14;
  const left = x + (at ? at[0] : (group.l + group.r) / 2) * scale - w / 2;
  const clamp = (v, max, min = 4) => Math.max(min, Math.min(v, max - 4));
  // スタンプの板が開いている時は、見本に重ならないように、板の下に置く。
  const free = stampPanel.hidden ? 4 : stampPanel.offsetTop + stampPanel.offsetHeight - desk.offsetTop + 6;
  layers.style.left =
    desk.offsetLeft + clamp(left, desk.clientWidth - w) + "px";
  layers.style.top =
    desk.offsetTop +
    clamp(top >= free ? top : bottom, desk.clientHeight - h, free) +
    "px";
}
function reorderImage(front) {
  if (
    layers.hidden ||
    $("orderMenu").hidden ||
    !canUseClipboard() ||
    group?.lines.length !== 1
  )
    return;
  const selected = group.lines[0];
  const images = page.items.filter((s) => s.id);
  const i = images.indexOf(selected);
  if (i < 0 || i === (front ? images.length - 1 : 0)) return;
  images.splice(i, 1);
  if (front) images.push(selected);
  else images.unshift(selected);
  checkpoint();
  // 添付を共有する別の配置と区別し、手書きの位置と順序は保つ。
  let j = 0;
  page.items = page.items.map((s) => (s.id ? images[j++] : s));
  setGroup();
  repaintInk();
  savePage();
}
// 切り抜き。見せる範囲だけを変え、元の画像と置き場所は残す。同じ画像のほかの配置には影響しない。
const cropButton = document.createElement("button");
cropButton.id = "cropButton";
cropButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg>切り抜き';
$("lockImage").after(cropButton);
cropButton.onclick = () => {
  const item = group?.lines[0], img = item && bitmap?.get(item.id);
  if (layers.hidden || !canUseClipboard() || group.lines.length !== 1 || !item.id || cutting(item)) return;
  if (img && !(img instanceof Promise)) startCrop(item, img);
};
// 切り抜きは用紙の上でそのまま行う。用紙の面とは別の層に画像と枠を置き、ペンの入力には混ぜない。
// box は画像に対する割合で [左, 上, 右, 下]。拡大しても用紙を動かしても、枠は画像に付いていく。
const fullBox = ([l, t, r, b]) => l < 1e-6 && t < 1e-6 && r > 1 - 1e-6 && b > 1 - 1e-6;
function startCrop(item, img) {
  hideEdit();
  const c = cropOf(item), canvas = $("cropImage");
  const box = c ? [c.x, c.y, c.x + c.w, c.y + c.h] : [0, 0, 1, 1];
  const wide = img.naturalWidth || img.width, high = img.naturalHeight || img.height;
  const k = Math.min(1, 1600 / Math.max(wide, high));
  canvas.width = Math.max(1, Math.round(wide * k));
  canvas.height = Math.max(1, Math.round(high * k));
  const g = canvas.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  cropping = { item, box, first: String(box), drag: null };
  clear(preview);
  $("cropLayer").hidden = false;
  placeCrop();
}
function placeCrop() {
  if (!cropping) return;
  const { item, box: [l, t, r, b] } = cropping, w = item.w * scale, h = item.h * scale;
  const left = x + item.x * scale, top = y + item.y * scale;
  $("cropLayer").style.cssText = "left:" + desk.offsetLeft + "px;top:" + desk.offsetTop + "px;width:" +
    desk.clientWidth + "px;height:" + desk.clientHeight + "px";
  $("cropArea").style.cssText = "left:" + (left - 22) + "px;top:" + (top - 22) + "px";
  $("cropStage").style.cssText = "width:" + w + "px;height:" + h + "px";
  $("cropFrame").style.cssText = "left:" + l * w + "px;top:" + t * h + "px;width:" + (r - l) * w + "px;height:" + (b - t) * h + "px";
  $("cropReset").disabled = fullBox(cropping.box);
  // ボタンは画像の上、入らなければ下。どちらにも入らなければ画面の下の端に置く。
  const bar = $("cropBar"), bw = bar.offsetWidth, bh = bar.offsetHeight;
  const above = top - bh - 26, below = top + h + 26, last = desk.clientHeight - bh - 6;
  bar.style.left = Math.max(4, Math.min(left + w / 2 - bw / 2, desk.clientWidth - bw - 4)) + "px";
  bar.style.top = (above >= 4 ? above : Math.min(below, last)) + "px";
}
function endCrop() {
  if (!cropping) return;
  cropping = null;
  $("cropLayer").hidden = true;
  $("cropImage").width = 0;
}
function cancelCrop() {
  endCrop();
  outline();
  showEdit();
}
{
  const area = $("cropArea");
  // 端の辺もつかめるよう、画像の周りの余白でも受ける。
  area.onpointerdown = (e) => {
    if (!cropping || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    const held = cropping.drag;
    // 指が2本になったら、枠を動かすのをやめて、用紙の拡大と移動に回す。枠は、動かし始めたばかりなら元へ戻す。
    if (e.pointerType === "touch" && (held?.touch || (!held && fingers.size))) {
      if (held) {
        if (Math.hypot(held.last[0] - held.at[0], held.last[1] - held.at[1]) < 24) cropping.box = held.box;
        cropping.drag = null;
        fingers.set(held.id, held.last);
      }
      fingers.set(e.pointerId, pos(e));
      return placeCrop();
    }
    // 先に手のひらが触れていても、ペンを優先する。手のひらが動かした分は戻す。
    if (held && !(held.touch && e.pointerType === "pen")) return;
    if (held) {
      cropping.box = held.box;
      cropping.drag = null;
      placeCrop();
    }
    if (e.pointerType === "pen") fingers.clear();
    const { item, box } = cropping, [u, v] = pos(e), w = item.w * scale, h = item.h * scale;
    const at = [(u - x) / w - item.x / item.w, (v - y) / h - item.y / item.h];
    // 近い辺をつかむ。角では2つの辺が同時に動く。どの辺からも遠い内側では、範囲ごと動く。
    // 小さい枠では、つかむ幅を枠の3分の1までにして、内側も持てるようにする。
    const pick = (p, a, z, size) => {
      const near = 26 / size, inner = Math.min(near, (z - a) / 3);
      if (p < a - near || p > z + near) return -1;
      return p < a + inner ? 1 : p > z - inner ? 2 : 0;
    };
    const sideX = pick(at[0], box[0], box[2], w), sideY = pick(at[1], box[1], box[3], h);
    if (sideX < 0 || sideY < 0) return;
    cropping.drag = { id: e.pointerId, touch: e.pointerType === "touch", at: [u, v], last: [u, v], box, sideX, sideY };
    try { area.setPointerCapture(e.pointerId); } catch {}
  };
  area.onpointermove = (e) => {
    const drag = cropping?.drag;
    if (drag?.id !== e.pointerId || !drag) return;
    const { item } = cropping, [u, v] = drag.last = pos(e), w = item.w * scale, h = item.h * scale;
    const dx = (u - drag.at[0]) / w, dy = (v - drag.at[1]) / h, [l, t, r, b] = drag.box;
    const limit = (value, min, max) => Math.max(min, Math.min(max, value));
    // 画面で24pxより小さくはしない。元から小さい枠は、その大きさまで。
    const leastX = Math.min(24 / w, r - l), leastY = Math.min(24 / h, b - t);
    if (!drag.sideX && !drag.sideY) {
      const mx = limit(dx, -l, 1 - r), my = limit(dy, -t, 1 - b);
      cropping.box = [l + mx, t + my, r + mx, b + my];
    } else cropping.box = [
      drag.sideX === 1 ? limit(l + dx, 0, r - leastX) : l,
      drag.sideY === 1 ? limit(t + dy, 0, b - leastY) : t,
      drag.sideX === 2 ? limit(r + dx, l + leastX, 1) : r,
      drag.sideY === 2 ? limit(b + dy, t + leastY, 1) : b,
    ];
    placeCrop();
  };
  area.onpointerup = area.onpointercancel = (e) => {
    if (cropping?.drag?.id === e.pointerId) cropping.drag = null;
  };
}
$("cropReset").onclick = () => {
  cropping.drag = null;
  cropping.box = [0, 0, 1, 1];
  placeCrop();
};
$("cropCancel").onclick = cancelCrop;
$("cropDone").onclick = () => {
  const { item, box, first } = cropping;
  if (String(box) === first) return cancelCrop();
  if (!canUseClipboard() || page.items.indexOf(item) < 0) return;
  const next = { ...item }, [l, t, r, b] = box;
  if (fullBox(box)) delete next.crop;
  else next.crop = { x: l, y: t, w: r - l, h: b - t };
  checkpoint(null, true);
  page.items = page.items.map((s) => (s === item ? next : s));
  setGroup([next]);
  showEdit();
  repaintInk();
  savePage();
};
$("front").onclick = () => reorderImage(true);
$("behind").onclick = () => reorderImage(false);

function syncGroup() {
  magnet.hidden = !group;
  magnet.classList.toggle("active", snapEnabled);
  magnet.setAttribute("aria-pressed", String(snapEnabled));
  cutInk.disabled = !group;
  deleteInk.disabled = !group;
  copyInk.disabled = !group;
  pasteInk.disabled = !clip;
  copyInk.classList.toggle("active", !!group && group.lines === clip?.lines);
}
function setGroup(lines = [], path) {
  nodesMode = nodeDrag = null;
  endCrop();
  hideEdit();
  turnMenu.hidden = true;
  directTap = null;
  group = null;
  if (lines.length) {
    let l = Infinity,
      t = Infinity,
      r = -Infinity,
      b = -Infinity,
      images = false;
    for (const s of lines) {
      if (s.id) {
        const f = imageFrame(s);
        images = true;
        l = Math.min(l, f.x);
        t = Math.min(t, f.y);
        r = Math.max(r, f.x + f.w);
        b = Math.max(b, f.y + f.h);
      } else
        for (const [a, z] of s.pts) {
          const pad = s.w / 2;
          l = Math.min(l, a - pad);
          r = Math.max(r, a + pad);
          t = Math.min(t, z - pad);
          b = Math.max(b, z + pad);
        }
    }
    if (images) {
      path = new Path2D();
      path.rect(l, t, r - l, b - t);
    }
    group = { lines, path, images, members: new Set(lines), l, t, r, b };
  }
  syncGroup();
}
function limitInk(g, dx, dy) {
  const bound = (d, min, max) => Math.max(min, Math.min(max, d));
  // 端からはみ出した線は、現在位置からさらに外側へ動かさない。
  return [
    bound(dx, Math.min(0, -g.l), Math.max(0, W - g.r)),
    bound(dy, Math.min(0, -g.t), Math.max(0, H - g.b)),
  ];
}
function placeInk(g, [dx, dy, k = 1], paste) {
  const shifted = g.lines.map((s) =>
    s.id
      ? { ...s, x: s.x * k + dx, y: s.y * k + dy, w: s.w * k, h: s.h * k }
      : {
          ...s,
          w: s.w * k,
          ...(s.grid ? { grid: s.grid * k } : {}),
          pts: s.pts.map(([a, b, ...rest]) => [
            a * k + dx,
            b * k + dy,
            ...rest,
          ]),
        },
  );
  const path = new Path2D();
  path.addPath(g.path, new DOMMatrix().translate(dx, dy).scale(k));
  if (paste && awayCut)
    return transferSelection(awayCut, page.items.concat(shifted), { shifted, path });
  const edits = paste ? null : new Map(g.lines.map((s, i) => [s, shifted[i]]));
  const source = paste ? cutPage : null;
  const remaining = source?.items.filter((s) => !g.members.has(s));
  if (source && source.items.length - remaining.length !== g.lines.length) {
    cancelCut();
    return alert("元のページが変わったためカットを中止しました。");
  }
  if (source) clearCut();
  checkpoint(source && source !== page ? source : null);
  if (source === page) page.items = remaining;
  else if (source) changeOther(history.at(-1), remaining);
  page.items = paste
    ? page.items.concat(shifted)
    : page.items.map((s) => edits.get(s) ?? s);
  setGroup(shifted, path);
  showEdit();
  if (paste && g.images) draw();
  else repaintInk();
  savePage(...(source ? [source] : []));
}
// 表示中の画像を使い、読み込み中の画像の完了通知はそのまま受け取る。
function repaintInk() {
  paintPage(page.items.filter((s) => s.id));
}
let outlineFrame = 0;
function outline() {
  if (outlineFrame) cancelAnimationFrame(outlineFrame);
  outlineFrame = 0;
  clear(preview);
  if ((!loop && !group) || cropping) return;
  begin(preview);
  if (nodesMode) {
    const shape = nodeDrag?.pts ? {...group.lines[0],pts:nodeDrag.pts} : null;
    if (shape) render(preview,shape);
    preview.lineWidth = 2/scale;
    preview.strokeStyle = "#1560cf";
    preview.fillStyle = "white";
    for (const [u,v] of (shape && controls(shape) || nodesMode).nodes) {
      preview.beginPath();
      preview.arc(u,v,6/scale,0,2*Math.PI);
      preview.fill();
      preview.stroke();
    }
    preview.restore();
    return;
  }
  const k = delta?.[2] ?? 1;
  if (spin) {
    const { from, u, v } = turning;
    preview.translate(spin.shift[0] + u, spin.shift[1] + v);
    preview.rotate(spin.angle * Math.PI / 180);
    preview.translate(-u, -v);
    for (const s of from) render(preview, s);
    preview.globalAlpha = 1;
  } else if (delta) {
    preview.translate(delta[0], delta[1]);
    preview.scale(k, k);
    if (group.images)
      for (const s of group.lines) if (s.id) paintImage(preview, s);
    for (const s of group.lines) if (s.pts) render(preview, s);
    preview.globalAlpha = 1;
  }
  preview.lineWidth = 2 / (scale * k);
  preview.strokeStyle = "#1560cf";
  preview.setLineDash([6 / (scale * k), 4 / (scale * k)]);
  if (loop) {
    // 描いている間は開いた線。離した時点でだけ閉じる。
    preview.beginPath();
    for (const [a, b] of polygon()) preview.lineTo(a, b);
    if (rectangle.checked) preview.closePath();
    preview.stroke();
  } else {
    preview.fillStyle = "rgba(57,139,255,.07)";
    const path = spin ? turning.path : group.path;
    preview.fill(path, "evenodd");
    preview.stroke(path);
    preview.setLineDash([]);
    preview.fillStyle = "white";
    for (const [a, b] of turnMode() ? [] : corners()) {
      preview.beginPath();
      preview.arc(a, b, 5 / (scale * k), 0, 2 * Math.PI);
      preview.fill();
      preview.stroke();
    }
  }
  preview.restore();
  if (delta && snapping) drawGuides();
  if (!loop && turnMode()) drawKnob();
}
function polygon() {
  if (!rectangle.checked || loop.length < 2) return loop;
  const [a, b] = loop[0],
    [c, d] = loop.at(-1);
  return [
    [a, b],
    [c, b],
    [c, d],
    [a, d],
  ];
}
function corners() {
  const { l, t, r, b } = group;
  return [
    [l, t],
    [r, t],
    [r, b],
    [l, b],
  ];
}
function handleAt(a, b) {
  if (!group || turnMode()) return null;
  const pts = corners();
  const radius = Math.min(
    15 / scale,
    Math.hypot(group.r - group.l, group.b - group.t) * 0.28,
  );
  const i = pts.findIndex(([u, v]) => Math.hypot(a - u, b - v) <= radius);
  return i < 0 ? null : pts[(i + 2) % 4];
}
function inGroup(a, b) {
  if (group?.images)
    return a >= group.l && a <= group.r && b >= group.t && b <= group.b;
  return group && preview.isPointInPath(group.path, a, b, "evenodd");
}
// ドラッグ開始時だけ他の画像を調べる。選択した配置は同じ添付の別の配置と区別する。
function snapTargets(g, resizing) {
  const targets = { x: [], y: [], size: [], lock: {}, rows: { x: [], y: [] } };
  for (const item of page.items) {
    if (!visibleImages.has(item) || g.members.has(item) || cutting(item)) continue;
    const s = imageFrame(item);
    if (resizing) {
      targets.size.push(
        { value: s.w / (g.r - g.l), s, axis: "x" },
        { value: s.h / (g.b - g.t), s, axis: "y" },
      );
      continue;
    }
    for (const [axis, a, b, c, d] of [
      ["x", g.l, g.r, s.x, s.x + s.w],
      ["y", g.t, g.b, s.y, s.y + s.h],
    ]) {
      if (g.images) {
        const low = axis === "x" ? s.y : s.x;
        const high = low + (axis === "x" ? s.h : s.w);
        targets.rows[axis].push({ start: c, end: d, low, high });
      }
      for (const edge of [c, d])
        for (const from of [a, b])
          targets[axis].push({ value: edge - from, edge });
      targets[axis].push({
        value: (c + d - a - b) / 2,
        edge: (c + d) / 2,
        center: true,
      });
    }
  }
  for (const row of Object.values(targets.rows))
    row.sort((a, b) => a.start - b.start);
  return targets;
}
// 同じ行・列で隣り合う画像だけを見る。間に入れる場合と両端に足す場合。
function equalGaps(axis, shift, cross) {
  const row = snapping.rows[axis];
  if (row.length < 2) return [];
  const [a, b, c, d] =
    axis === "x"
      ? [group.l, group.r, group.t, group.b]
      : [group.t, group.b, group.l, group.r];
  const middle = (a + b) / 2 + shift;
  let prev, left, right, next;
  for (const item of row) {
    if (item.high <= c + cross || item.low >= d + cross) continue;
    if ((item.start + item.end) / 2 < middle) {
      prev = left;
      left = item;
    } else if (!right) right = item;
    else {
      next = item;
      break;
    }
  }
  const result = [];
  function add(first, second, value, gap, start, end) {
    if (
      gap <= 0 ||
      (left && a + value < left.end - 1e-6) ||
      (right && b + value > right.start + 1e-6)
    )
      return;
    const low = Math.max(first.low, second.low, c + cross);
    const high = Math.min(first.high, second.high, d + cross);
    if (low >= high) return;
    result.push({ value, gap, start, end, mid: (low + high) / 2 });
  }
  if (prev && left) {
    const gap = left.start - prev.end;
    add(prev, left, left.end + gap - a, gap, prev.end, left.end);
  }
  if (right && next) {
    const gap = next.start - right.end;
    add(right, next, right.start - gap - b, gap, right.start - gap, right.end);
  }
  if (left && right) {
    const gap = (right.start - left.end - (b - a)) / 2;
    add(left, right, left.end + gap - a, gap, left.end, right.start - gap);
  }
  return result;
}
// 画面上で6px以内なら吸着し、10px離れるまで同じ候補を維持する。
function snapValue(axis, value, pixels, min, max, gaps = []) {
  let last = snapping.lock[axis];
  if (last?.gap) last = gaps.find((g) => g.value === last.value);
  if (last && Math.abs(last.value - value) * pixels <= 10) {
    snapping.lock[axis] = last;
    return last.value;
  }
  let best = null,
    distance = 6;
  for (const candidates of [gaps, snapping[axis]]) {
    for (const target of candidates) {
      if (target.value < min || target.value > max) continue;
      const diff = Math.abs(target.value - value) * pixels;
      if (diff <= distance) {
        best = target;
        distance = diff;
      }
    }
  }
  snapping.lock[axis] = best;
  return best?.value ?? value;
}
function drawGuides() {
  const { x: horizontal, y: vertical, size } = snapping.lock;
  if (!horizontal && !vertical && !size) return;
  begin(preview);
  preview.strokeStyle = "rgba(217, 55, 133, 0.68)";
  preview.lineWidth = 1 / scale;
  preview.beginPath();
  function line(x1, y1, x2, y2) {
    preview.moveTo(x1, y1);
    preview.lineTo(x2, y2);
  }
  function guide(target, alongX) {
    if (!target) return;
    preview.beginPath();
    const { gap, mid, start, end, edge, center } = target;
    preview.setLineDash(center ? [1 / scale, 4 / scale] : []);
    preview.lineCap = center ? "round" : "butt";
    if (gap) {
      const tick = 5 / scale;
      const mark = (a, b, c, d) =>
        alongX ? line(a, b, c, d) : line(b, a, d, c);
      for (const a of [start, end]) {
        mark(a, mid, a + gap, mid);
        for (const u of [a, a + gap]) mark(u, mid - tick, u, mid + tick);
      }
    } else if (alongX) line(edge, 0, edge, H);
    else line(0, edge, W, edge);
    preview.stroke();
  }
  guide(horizontal, true);
  guide(vertical, false);
  if (size) {
    const { s, axis, value: k } = size;
    const [dx, dy] = delta;
    const l = group.l * k + dx,
      t = group.t * k + dy;
    for (const [a, b] of [
      [s.x, s.y],
      [l, t],
    ]) {
      if (axis === "x") line(a, b, a + s.w, b);
      else line(a, b, a, b + s.h);
    }
    preview.stroke();
  }
  preview.restore();
}
let loopImages;
function startLoop(a, b) {
  if (nodesMode) {
    const i = nodeAt(a,b);
    if (i>=0) {
      nodeDrag = {i,pts:group.lines[0].pts};
      delta = [0,0];
      return repaintInk();
    }
    setGroup();
  }
  if (onKnob(a, b)) {
    startSpin(a, b);
    snapping = null;
    delta = [0, 0];
    return repaintInk();
  }
  anchor = handleAt(a, b);
  if (anchor || inGroup(a, b)) {
    snapping = snapEnabled ? snapTargets(group, !!anchor) : null;
    delta = [0, 0];
    repaintInk();
  } else {
    setGroup();
    region = null;
    loop = [start];
    // 囲んでいる間に読み終わった画像を、意図せず移動・削除しない。
    loopImages = new WeakSet(visibleImages);
    holdForPaste(start, null);
    outline();
  }
}
function transformAt([a, b]) {
  const dx = a - start[0],
    dy = b - start[1];
  if (Math.hypot(dx, dy) * scale <= 2) {
    if (snapping) snapping.lock = {};
    return [0, 0];
  }
  if (!anchor) {
    const shift = limitInk(group, dx, dy);
    if (!snapping) return shift;
    return [
      snapValue(
        "x",
        shift[0],
        scale,
        Math.min(0, -group.l),
        Math.max(0, W - group.r),
        equalGaps("x", shift[0], shift[1]),
      ),
      snapValue(
        "y",
        shift[1],
        scale,
        Math.min(0, -group.t),
        Math.max(0, H - group.b),
        equalGaps("y", shift[1], shift[0]),
      ),
    ];
  }
  const [u, v] = anchor;
  const sx = start[0] - u,
    sy = start[1] - v;
  const maxX = u === group.l ? W - u : u;
  const maxY = v === group.t ? H - v : v;
  const max = Math.max(
    1,
    Math.min(6, maxX / (group.r - group.l), maxY / (group.b - group.t)),
  );
  let k = Math.max(
    0.1,
    Math.min(max, 1 + (dx * sx + dy * sy) / (sx * sx + sy * sy)),
  );
  if (snapping) k = snapValue("size", k, scale * Math.hypot(sx, sy), 0.1, max);
  return [u * (1 - k), v * (1 - k), k];
}
// 記録点が両方とも外でも、間の線が囲みを横切れば一画を選ぶ。
// 輪郭の頂点だけに触れる場合を除くため、交点間の内外を確かめる。
function crossesLoop(from, to, polygon, path) {
  const x = from[0],
    y = from[1],
    dx = to[0] - x,
    dy = to[1] - y;
  let prev = polygon.at(-1);
  let side = dx * (prev[1] - y) - dy * (prev[0] - x);
  let cuts;
  for (const next of polygon) {
    const nextSide = dx * (next[1] - y) - dy * (next[0] - x);
    if (side > 0 !== nextSide > 0) {
      const t =
        ((prev[0] - x) * (next[1] - prev[1]) -
          (prev[1] - y) * (next[0] - prev[0])) /
        (nextSide - side);
      if (t > 0 && t < 1) (cuts ??= []).push(t);
    }
    prev = next;
    side = nextSide;
  }
  if (!cuts || cuts.length < 2) return false;
  // 凹形や交差した輪郭では、輪郭をたどる順番と筆跡をたどる順番が異なる。
  cuts.sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] - cuts[i - 1] < 1e-9) continue;
    const mid = (cuts[i - 1] + cuts[i]) / 2;
    if (preview.isPointInPath(path, x + dx * mid, y + dy * mid, "evenodd"))
      return true;
  }
  return false;
}
function endLoop(e) {
  if (nodeDrag) {
    const p = e && point(e);
    const pts = p && Math.hypot(p[0]-start[0],p[1]-start[1])*scale>2 && movedNodes(p);
    nodeDrag = delta = null;
    if (pts && canUseClipboard()) return replaceShape(pts);
    return repaintInk();
  }
  if (spin) {
    if (e) spinTo(point(e));
    const { angle } = spin;
    spin = delta = null;
    return e ? turnTo(angle) : repaintInk();
  }
  if (delta) {
    const shift = e ? transformAt(point(e)) : null;
    delta = null;
    snapping = null;
    if (shift && (shift[0] || shift[1] || (shift[2] ?? 1) !== 1))
      return placeInk(group, shift, false);
    // 選んである文字を短く触れたら、直す。長く置いた手や、動かした時は開かない。
    const picked = group?.lines.length === 1 && textOf(group.lines[0]) && !anchor && e && e.timeStamp - pressed < 400 && group.lines[0];
    if (e) showEdit();
    repaintInk();
    if (picked) {
      contact = null;
      beginText(picked);
    }
    return;
  }
  if (e && loop?.length && (rectangle.checked || loop.length >= 2)) {
    // pointerup が最後の移動点より先にある場合も、離した場所を終点にする。
    const end = point(e),
      last = loop.at(-1);
    if (end[0] !== last[0] || end[1] !== last[1]) loop.push(end);
  }
  // 投げ縄のまま、ペンで印を軽く押した時も開く。
  if (e && loop?.every(([a, b]) => Math.hypot(a - start[0], b - start[1]) * scale < 6)) {
    const mark = markAt(start);
    if (mark) {
      loop = null;
      outline();
      return follow(mark.link);
    }
  }
  if (e && loop) loop = polygon();
  if (e && loop?.length >= 3) {
    const path = new Path2D();
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (const [a, b] of loop) {
      path.lineTo(a, b);
      left = Math.min(left, a);
      right = Math.max(right, a);
      top = Math.min(top, b);
      bottom = Math.max(bottom, b);
    }
    path.closePath();
    // まず記録点を調べ、必要な線分だけ輪郭と照合する。線幅は含めない。
    function hits(s) {
      if (s.id) {
        const f = imageFrame(s);
        if (
          !loopImages.has(s) || !visibleImages.has(s) ||
          s.locked ||
          !pickImages.checked ||
          right <= f.x ||
          left >= f.x + f.w ||
          bottom <= f.y ||
          top >= f.y + f.h
        )
          return false;
        // 囲みが画像内、画像が囲み内、辺だけが交差する場合を区別する。
        if (
          loop.some(
            ([a, b]) => a > f.x && a < f.x + f.w && b > f.y && b < f.y + f.h,
          )
        )
          return true;
        const box = [
          [f.x, f.y],
          [f.x + f.w, f.y],
          [f.x + f.w, f.y + f.h],
          [f.x, f.y + f.h],
        ];
        return box.some(
          ([a, b], i) =>
            preview.isPointInPath(path, a, b, "evenodd") ||
            crossesLoop(box[i], box[(i + 1) % 4], loop, path),
        );
      }
      if (!pickInk.checked || !s.pts?.length) return false;
      let prev;
      for (const pt of s.pts) {
        const a = pt[0],
          b = pt[1];
        if (
          a >= left - 1 &&
          a <= right + 1 &&
          b >= top - 1 &&
          b <= bottom + 1 &&
          preview.isPointInPath(path, a, b, "evenodd")
        )
          return true;
        if (
          prev &&
          Math.max(prev[0], a) >= left &&
          Math.min(prev[0], a) <= right &&
          Math.max(prev[1], b) >= top &&
          Math.min(prev[1], b) <= bottom &&
          crossesLoop(prev, pt, loop, path)
        )
          return true;
        prev = pt;
      }
      return false;
    }
    if (right > left && bottom > top)
      setGroup(
        page.items.filter((s) => !cutting(s) && hits(s)),
        path,
      );
    const l = Math.max(0, left), t = Math.max(0, top), w = Math.min(W, right) - l, h = Math.min(H, bottom) - t;
    region = w * scale >= 24 && h * scale >= 24 ? [l, t, w, h] : null;
  }
  loop = null;
  outline();
  if (e && !group && region) showRegion();
  else if (e) showEdit();
}
choose(tool);
button("tools", "image-plus", "画像を挿入", () => pick("image/*", insert)).classList.add("parted");
buttons.text = button("tools", "type", "文字を入れる", () => {
  if (!letGo()) return;
  shutStamps();
  choose("text");
  tellTool("text");
});
buttons.text.id = "text";
const stampButton = button("tools", "stamp", "スタンプ", () => stampPanel.hidden ? openStamps() : putAwayStamps());
stampButton.id = "stamps";
stampButton.setAttribute("aria-expanded", "false");
const touch = button("tools", "fingerprint", "指書き", () => {
  finger = !finger;
  touch.classList.toggle("active", finger);
  if (finger) tellTool("touch");
});
touch.classList.add("parted", "last", "way");
stampButton.classList.add("way");
// 道具の並びは、どの道具を選んでも動かさない。その道具だけの設定は、並びの後ろに出す。
settings.prepend("囲み方");
$("tools").append(settings, magnet);
const penMode = document.createElement("select");
penMode.id = "penMode";
penMode.title = "ペンの線幅";
penMode.setAttribute("aria-label", penMode.title);
penMode.add(new Option("細い入り", "entry"));
penMode.add(new Option("均一", "fixed"));
penMode.add(new Option("筆圧", "pressure"));
penMode.value = "fixed";
roam("sora.penMode", () => {
  try {
    const saved = localStorage.getItem("sora.penMode");
    if (["fixed", "entry", "pressure"].includes(saved)) penMode.value = saved;
  } catch {}
});
function rememberMode() {
  try { localStorage.setItem("sora.penMode", penMode.value); } catch {}
}
penMode.onchange = () => {
  rememberMode();
  choose("pen");
  say({ entry: "細い入り：書き始めが細くなります。", fixed: "均一：ずっと同じ太さで書けます。", pressure: "筆圧：強く押すと、太くなります。" }[penMode.value]);
};
const inkMode = document.createElement("select");
inkMode.id = "inkMode";
inkMode.title = "ペンの補正（新しい線のみ）";
inkMode.setAttribute("aria-label", inkMode.title);
inkMode.add(new Option("なめらか（標準）", "flow"));
// ここから下は、前の版の書き方。書き比べのために残してある。
inkMode.add(new Option("自然", "distance"));
inkMode.add(new Option("自然（旧）", "steady"));
inkMode.add(new Option("補正なし", ""));
inkMode.add(new Option("補正・弱", "soft"));
inkMode.add(new Option("補正・強", "smooth"));
inkMode.onchange = () => choose("pen");
$("tools").append(penMode);
// ふだんは替えないので、「⋯」の中に置く。
$("modeRow").append(inkMode);
// 消しゴムの間は、線の設定の代わりに出す。
const returnTool = document.createElement("button");
returnTool.id = "returnTool";
returnTool.textContent = "消したら戻る";
returnTool.title = "消したら前の道具に戻る";
returnTool.hidden = true;
returnTool.onclick = () => {
  autoReturn = !autoReturn;
  try { localStorage.setItem(returnKey, autoReturn ? "return" : "stay"); } catch {}
  showKit();
};
$("tools").append(returnTool);
const partTool = document.createElement("button");
partTool.id = "partTool";
partTool.textContent = "部分だけ消す";
partTool.title = "触れた所だけを消す";
partTool.onclick = () => {
  if (active !== null) return;
  erasePart = !erasePart;
  try { localStorage.setItem(partKey, erasePart ? "part" : "stroke"); } catch {}
  showKit();
  showSample(partTool);
};
const eraseSize = document.createElement("select");
eraseSize.id = "eraseSize";
eraseSize.title = "消しゴムの大きさ";
eraseSize.setAttribute("aria-label", eraseSize.title);
for (const [label,value] of [["小",.5],["標準",1],["大",2]]) eraseSize.add(new Option(label,value));
eraseSize.value = "1";
roam("sora.eraseSize", () => {
  try {
    const saved = localStorage.getItem("sora.eraseSize");
    if (["0.5","1","2"].includes(saved)) eraseSize.value = saved;
  } catch {}
});
eraseSize.onchange = () => {
  try { localStorage.setItem("sora.eraseSize",eraseSize.value); } catch {}
  showSample(eraseSize);
};
// 太さや大きさを替えた時に、今の倍率での実際の見え方を、選ぶ欄の下に少しの間だけ出す。押せない飾り。
const sample = document.createElement("div"), sampleMark = document.createElement("i");
sample.id = "sample";
sample.hidden = true;
sample.setAttribute("aria-hidden", "true");
sample.append(sampleMark);
$("tools").after(sample);
let sampleTimer = 0;
// 用紙の下に短い知らせを出す。戻せる時だけ「元に戻す」を添える。用紙に触れるか、しばらくたつと消える。
const said = document.createElement("div"), saidText = document.createElement("span"), saidBack = document.createElement("button");
said.id = "said";
said.hidden = true;
saidText.setAttribute("role", "status");
saidBack.textContent = "元に戻す";
said.append(saidText, saidBack);
$("editor").append(said);
let saidTimer = 0;
function say(text, back = null) {
  clearTimeout(saidTimer);
  toolSaid = false;
  saidText.textContent = text;
  said.hidden = !text;
  saidBack.hidden = !back;
  saidBack.onclick = () => {
    say("");
    back();
  };
  if (text) saidTimer = setTimeout(() => say(""), back ? 12000 : 5000);
}
function showSample(from) {
  if (!ready) return;
  const rub = tool === "erase", thick = rub ? 2 * reachOf() : Math.max(1, width * (kit === "marker" ? 9 : 1) * scale), at = boxOf(from);
  sampleMark.className = rub ? "ring" : "";
  sampleMark.style.cssText = rub ? "width:" + thick + "px;height:" + thick + "px"
    : "width:" + (72 + thick) + "px;height:" + thick + "px;background:" + color + (kit === "marker" ? ";opacity:.35" : "");
  sample.hidden = false;
  const wide = sample.offsetWidth, most = innerWidth / unit;
  sample.style.left = Math.max(8, Math.min(most - wide - 8, (at.left + at.right - wide) / 2)) + "px";
  sample.style.top = at.bottom + 6 + "px";
  clearTimeout(sampleTimer);
  sampleTimer = setTimeout(() => { sample.hidden = true; }, 1400);
}
returnTool.before(eraseSize,partTool);
const widths = document.createElement("select");
widths.title = "太さ";
for (const w of inkWidths) widths.add(new Option("", w));
widths.onchange = () => {
  changeKit({ width: +widths.value });
  showSample(widths);
};
$("tools").append(widths);
const inkNames = ["黒", "青", "赤", "緑", "黄"];
const swatches = inkColors.map((c) => {
  const b = document.createElement("button");
  b.className = "color";
  b.title = inkNames[inkColors.indexOf(c)];
  b.setAttribute("aria-label", b.title);
  b.innerHTML = '<span style="background:' + c + '"></span>';
  b.onclick = () => {
    if (tool === "text") return keepLook({ ...textLook, color: c });
    changeKit({ color: c });
    if (tool !== kit && tool !== "shape") choose(kit);
  };
  $("tools").append(b);
  return b;
});
swatches[0].classList.add("parted");
showKit = () => {
  ({ color, width } = kits[kit]);
  widths.value = width;
  // 蛍光ペンの線は、選んだ太さの9倍で描く。表示も実際の太さにする。
  for (const o of widths.options) o.textContent = (o.value * 0.15 * (kit === "marker" ? 9 : 1)).toFixed(2) + " mm";
  swatches.forEach((b, i) => b.classList.toggle("active", inkColors[i] === (tool === "text" ? textLook.color : color)));
  penMode.hidden = tool !== "pen";
  // 消しゴムと投げ縄では使わない。並びを画面の幅に収める。
  widths.hidden = tool === "erase" || tool === "lasso" || tool === "text";
  eraseSize.hidden = returnTool.hidden = partTool.hidden = tool !== "erase";
  partTool.setAttribute("aria-pressed", String(erasePart));
  returnTool.setAttribute("aria-pressed", String(autoReturn));
};
// 種類・色・太さ・書き方の組を登録し、1回押して替える。この端末の設定に残し、一括保存のZIPで持ち運ぶ。
const penSetKey = "sora.penSet.v1", mostPens = 12;
const penBar = document.createElement("div");
penBar.id = "penBar";
penBar.hidden = true;
penBar.setAttribute("role", "group");
penBar.setAttribute("aria-label", "登録したペン");
$("tools").after(penBar);
let penSet = [], penBarOpen = false;
const samePen = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
const optionOf = (select, value) => [...select.options].some((o) => o.value === value);
roam(penSetKey, () => {
  try {
    const kept = JSON.parse(localStorage.getItem(penSetKey));
    penBarOpen = kept?.open === true;
    if (Array.isArray(kept?.pens))
      penSet = kept.pens.filter((p) => p && kits[p.tool] && inkColors.includes(p.color) && inkWidths.includes(p.width) &&
        (p.tool === "marker" || optionOf(penMode, p.mode) && optionOf(inkMode, p.ink)))
        // 「まっすぐ」の切り替えは無くした（止めると整う）。同じ組が2つになったら1つにする。
        .map(({ straight, ...p }) => p).filter((p, i, all) => all.findIndex((q) => samePen(p, q)) === i).slice(0, mostPens);
  } catch {}
});
function keepPens() {
  try { localStorage.setItem(penSetKey, JSON.stringify({ open: penBarOpen, pens: penSet })); } catch {}
}
const currentPen = () => ({ tool: kit, color: kits[kit].color, width: kits[kit].width,
  ...(kit === "marker" ? {} : { mode: penMode.value, ink: inkMode.value }) });
function togglePenBar() {
  if (ready) finish();
  penBarOpen = !penBarOpen;
  keepPens();
  showPens();
}
function usePen(p) {
  Object.assign(kits[p.tool], { color: p.color, width: p.width });
  if (p.tool === "pen") {
    penMode.value = p.mode;
    rememberMode();
    inkMode.value = p.ink;
  }
  try { localStorage.setItem(kitKey, JSON.stringify(kits)); } catch {}
  choose(p.tool);
}
function showPens() {
  penBar.hidden = !penBarOpen;
  if (!penBarOpen) return;
  const now = currentPen(), writing = !!kits[tool], at = penSet.findIndex((p) => samePen(p, now));
  penBar.replaceChildren(...penSet.map((p, i) => {
    const b = document.createElement("button"), mark = document.createElement("span");
    const size = (p.width * 0.15 * (p.tool === "marker" ? 9 : 1)).toFixed(2) + " mm";
    const name = [p.tool === "marker" ? "蛍光ペン" : "ペン", inkNames[inkColors.indexOf(p.color)], size,
      ...(p.tool === "marker" ? [] : [penMode.options[[...penMode.options].findIndex((o) => o.value === p.mode)].text,
        inkMode.options[[...inkMode.options].findIndex((o) => o.value === p.ink)].text])].join("・");
    b.title = name;
    b.setAttribute("aria-label", name);
    b.setAttribute("aria-pressed", String(writing && i === at));
    mark.style.background = p.color;
    mark.style.height = Math.max(2, Math.min(18, p.width * (p.tool === "marker" ? 1.6 : 0.9))) + "px";
    if (p.tool === "marker") mark.style.opacity = 0.5;
    b.append(mark, size);
    b.onclick = () => usePen(p);
    return b;
  }));
  const edit = document.createElement("button");
  edit.id = "keepPen";
  edit.textContent = at >= 0 ? "登録を外す" : "＋ 今のペンを登録";
  edit.disabled = !writing || at < 0 && penSet.length >= mostPens;
  edit.onclick = () => {
    if (at >= 0) penSet.splice(at, 1);
    else penSet.push(now);
    keepPens();
    showPens();
  };
  penBar.append(edit);
}
const showKitOnly = showKit;
showKit = () => {
  showKitOnly();
  showPens();
};
showKit();
function snapshotEdit(other) {
  return {
    pending: cutPage ? clip : null,
    items: page.items.slice(),
    other,
    original: other?.items,
  };
}
function checkpoint(other = null, keepCut = false, added = null) {
  if (!keepCut && page === cutPage) cancelCut();
  // 筆記は末尾への追記だけ。ページ全体を毎画40世代分コピーしない。
  history.push(added ? { added, pending: cutPage ? clip : null } : snapshotEdit(other));
  if (history.length > 40) history.shift();
  redo = [];
  // 書いている間と消している間は、離した時（finish）に直す。
  if (active === null) showSteps();
}
// 今のページと一緒に、別のページ（edit.other）も変える。変えた直後の中身を seen に覚え、
// 反対側でそのページを開いていたら、合わなくなった古い履歴は使わない。
function changeOther(edit, items) {
  edit.other.items = items;
  edit.seen = items.slice();
  if (rest?.page === edit.other) Object.assign(rest, { history: [], redo: [] });
}
// 別のページを edit の前の中身へ戻す。2画面では、その後にもそのページへ書ける。後から書いた分と消した分は残す。
function otherBefore(edit) {
  const now = edit.other.items, { seen, original } = edit;
  if (now.length === seen.length && now.every((s, i) => s === seen[i])) return original;
  const known = new Set(seen), left = new Set(now);
  return [...original.filter((s) => left.has(s) || !known.has(s)), ...now.filter((s) => !known.has(s))];
}
// 両冊の保存完了までは画面・履歴・カット待ちを変更しない。
async function transferSelection(source, items, placement, from, to) {
  if (!canUseClipboard()) return;
  const destination = book.id;
  const returning = from === history;
  $("editor").inert = true;
  let result;
  try {
    if (!(await writer.flush()) || writer.dirty || (rest && rest.book.id === source.id && !(await settled(rest.writer)))) {
      alert("移動先を保存できません。「未保存・再試行」で保存してからお試しください。");
      return;
    }
    if (book.id !== destination || (!placement && source.destination !== book.id))
      throw new DOMException("競合コピー", "VersionError");
    savedState("saving");
    result = await commitTransfer(await steadyLink(), source, book, index, items, returning);
  } catch (error) {
    if (!writer.dirty) savedState("saved");
    if (error.name === "VersionError") {
      if (placement) cancelCut();
      alert("ノートが変更されたため、移動の操作を中止しました。一覧から開き直してください。");
    } else {
      alert("両方のノートを保存できないため、移動の操作を中止しました。空き容量と添付を確認してください。");
    }
    return;
  } finally {
    $("editor").inert = false;
  }
  Object.assign(book, result.target);
  if (rest && rest.book !== book && rest.book.id === source.id) {
    // 反対側で開いているノートも、保存した内容にそろえる。古い履歴からは戻さない。
    const sheet = rest.book.pages[source.index], left = sheet.items.slice();
    if (returning) source.slots.forEach((n, i) => left.splice(n, 0, source.lines[i]));
    else for (const n of [...source.slots].reverse()) left.splice(n, 1);
    sheet.items = left;
    Object.assign(rest.book, result.source);
    rest.visited.delete(sheet);
    if (rest.page === sheet) Object.assign(rest, { history: [], redo: [] });
    planVisit();
  }
  const inverse = { ...source, ...result.source, destination };
  if (placement) {
    clearCut();
    checkpoint();
    history.at(-1).transfer = inverse;
  } else {
    from.pop();
    to.push({ ...snapshotEdit(), transfer: inverse });
  }
  page.items = items;
  setGroup(placement?.shifted, placement?.path);
  clear(preview);
  if (placement) showEdit();
  savedState("saved");
  draw();
}
function undo(from, to) {
  if ($("editor").inert) return;
  finish();
  if (!ready) return;
  if (cutPage && from.at(-1)?.pending !== clip) {
    if (from === history) cancelCut();
    return;
  }
  if (!from.length) return;
  const previous = from.at(-1);
  if (previous.paper) {
    from.pop();
    to.push({ paper: paperSettings(), pending: previous.pending });
    applyPaper(previous.paper);
    return;
  }
  if (previous.transfer)
    return transferSelection(previous.transfer, previous.items, null, from, to);
  setGroup();
  clear(preview);
  const edit = from.pop();
  if (edit.added) {
    to.push(edit);
    if (from === history) page.items.pop();
    else page.items.push(edit.added);
  } else {
    to.push(snapshotEdit(edit.other));
    page.items = edit.items;
  }
  if (edit.other) {
    changeOther(to.at(-1), otherBefore(edit));
    placeColumn();
  }
  draw();
  savePage(...(edit.other ? [edit.other] : []));
}
const steps = [button("actions", "undo-2", "取り消す", () => canTakeBack() ? takeBackPut() : undo(history, redo)), button("actions", "redo-2", "やり直す", () => undo(redo, history))];
// 戻せる物が無い時は薄くする。変わった時だけ書き替える。
function showSteps() {
  // 文字を打つ間は、打っている文字だけを戻す。
  const idle = writing ? [writing.composing || !writing.undo.length, writing.composing || !writing.redo.length] : [!history.length && !cutPage && !canTakeBack(), !redo.length || !!cutPage];
  steps.forEach((b, i) => {
    if (b.classList.contains("idle") === idle[i]) return;
    b.classList.toggle("idle", idle[i]);
    b.setAttribute("aria-disabled", String(idle[i]));
  });
}
// Keep the backing stores bounded by the viewport, independent of paper zoom.
let live = document.createElement("canvas"),
  preview = live.getContext("2d");
live.id = "live";
desk.append(live);
for (const canvas of [live, ink])
  canvas.style.cssText = "left:0;top:0;pointer-events:none";
function clear(c) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
}
let pixelX = 1, pixelY = 1;
function viewport() {
  ink.hidden = false;
  const w = desk.clientWidth,
    h = desk.clientHeight;
  const d = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4500000 / (w * h)));
  for (const canvas of [ink, live]) {
    if (canvas.width !== Math.round(w * d)) canvas.width = Math.round(w * d);
    if (canvas.height !== Math.round(h * d)) canvas.height = Math.round(h * d);
  }
  // 画面サイズの変更時に更新する。筆記ごとのレイアウト読み取りを避ける。
  pixelX = ink.width / (w || 1);
  pixelY = ink.height / (h || 1);
  clear(ctx);
}
function begin(c) {
  c.save();
  c.setTransform(scale * pixelX, 0, 0, scale * pixelY, x * pixelX, y * pixelY);
  c.beginPath();
  c.rect(0, 0, W, H);
  c.clip();
}
let paths = new WeakMap();
let liveCache = null;
function curves(s) {
  if (paths.has(s)) return paths.get(s);
  const cache=s===stroke ? liveCache : null;
  let groups = strokePaths(s, Path2D, cache);
  if (!s.fixed && !s.marker && (s.inkMode==="distance" || s.inkMode==="flow") && s.pts.length-(s.lead || 0)>128)
    groups=batchPressure(groups,Path2D,cache);
  paths.set(s, groups);
  return groups;
}
function render(c, s, groups = curves(s)) {
  c.lineJoin = c.lineCap = "round";
  c.strokeStyle = s.c;
  c.globalAlpha = s.marker ? 0.35 : 1;
  for (const g of groups) {
    c.lineWidth = g.w;
    c.stroke(g.path);
  }
}
let raf = 0;
// ペンが止まって通知が来ない間も、0.14秒たったら線を出す。
function paintStill() {
  if (performance.now() - landingSeen > landingWait) landingShow = true;
  paint();
}
// 書き始めと今の点だけを結ぶ。水平か垂直から3度以内なら、ちょうどにそろえる。
function straightened(pts) {
  if (pts.length < 2) return pts;
  const a = pts[0], b = [...pts.at(-1)], u = Math.abs(b[0] - a[0]), v = Math.abs(b[1] - a[1]);
  if (v < u * 0.0524) b[1] = a[1];
  else if (u < v * 0.0524) b[0] = a[0];
  return [a, b];
}
function paint() {
  if (raf && contact) contact.rect = null;
  raf = 0;
  clear(preview);
  if (stroke) {
    begin(preview);
    // 最初の点も線の入りと同じ太さで置く。単独の点で離した時は通常幅に確定。
    if (snapped) render(preview, snapped);
    else if (stroke.entry && stroke.pts.length === 1)
      render(preview, { ...stroke, w: entryTip(stroke) });
    else {
      // 均一のペンは、書き始めの折れか分かるまで何も描かない。分かったら折れを除いて一度に出す。
      // 折れごと出した線は、後から折れと分かっても縮めない。
      let from = landingTimes ? landingView(stroke.pts, stroke.w, 1 / scale, landingTimes) : 0;
      if (from < 0 && landingShow) from = 0;
      if (from >= 0) landingShow = true;
      if (from === 0) landingTimes = null;
      if (from > 0) {
        const shown = { ...stroke, lead: from };
        render(preview, shown, strokePaths(shown));
      } else if (!from) render(preview, stroke);
      else if (!raf) raf = requestAnimationFrame(paintStill);
    }
    preview.restore();
  }
}
async function loadImage(blob) {
  const img = new Image(),
    url = URL.createObjectURL(blob);
  img.src = url;
  try {
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function reduceImage(img, type, limit) {
  const canvas = document.createElement("canvas");
  const scale = limit / Math.max(img.width, img.height);
  try {
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const c = canvas.getContext("2d");
    c.imageSmoothingQuality = "high";
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, type, 0.9),
    );
    if (!blob?.size || blob.type !== type) throw Error();
    return blob;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

function imageCapacity(bytes) {
  if (bytes >= 1_000_000) return (bytes / 1_000_000).toFixed(2) + " MB";
  if (bytes >= 1000) return Math.round(bytes / 1000) + " KB";
  return bytes + " B";
}

function imageInfo(img, blob) {
  return img.width + " × " + img.height + " px ・ " + imageCapacity(blob.size);
}

async function readForInsert(file, v) {
  const dialog = $("imageChoice"),
    size = $("imageSize"),
    cancel = $("imageCancel");
  let timer;
  const stopped = new Promise((resolve) => {
    // Avoid flashing a dialog for small images that can be inserted directly.
    timer = setTimeout(() => {
      if (
        v !== version ||
        $("editor").inert ||
        document.querySelector("dialog[open]")
      ) {
        resolve(null);
        return;
      }
      $("imageSource").textContent = "元画像　" + imageCapacity(file.size);
      size.replaceChildren(new Option("画像を読み込んでいます…", ""));
      size.disabled = $("imageAdd").disabled = true;
      $("imageResult").textContent = "";
      dialog.oncancel = cancel.onclick = (e) => {
        e.preventDefault();
        resolve(null);
      };
      present(dialog);
    }, 150);
  });
  try {
    return await Promise.race([loadImage(file), stopped]);
  } finally {
    clearTimeout(timer);
    if (cancel.onclick) {
      dialog.oncancel = cancel.onclick = null;
      dialog.close();
    }
  }
}

function chooseImage(file, original) {
  const dialog = $("imageChoice"),
    size = $("imageSize"),
    add = $("imageAdd"),
    result = $("imageResult");
  size.replaceChildren(new Option("原寸（細かい文字を残す）", "0"));
  const longest = Math.max(original.width, original.height);
  if (["image/jpeg", "image/png"].includes(file.type))
    for (const n of [1920, 1280])
      if (n < longest)
        size.add(
          new Option(
            "縮小　長辺 " + n + " px" + (n === 1280 ? "（容量優先）" : ""),
            String(n),
          ),
        );
  if (size.length === 1) return { blob: file, img: original };
  $("imageSource").textContent = "原寸　" + imageInfo(original, file);
  result.textContent = "";
  size.disabled = add.disabled = false;
  return new Promise((resolve) => {
    let choice = { blob: file, img: original };
    function finishChoice(value) {
      dialog.close();
      dialog.oncancel =
        size.onchange =
        add.onclick =
        $("imageCancel").onclick =
          null;
      resolve(value);
    }
    dialog.oncancel = $("imageCancel").onclick = (e) => {
      e.preventDefault();
      finishChoice(null);
    };
    const accept = () => finishChoice(choice);
    // 縮小できない・容量が減らない時も行き止まりにせず、原寸に戻して追加できるようにする。
    const keepOriginal = (reason) => {
      size.value = "0";
      choice = { blob: file, img: original };
      result.textContent = reason + "原寸に戻しました。このまま追加できます。";
      add.disabled = false;
    };
    add.onclick = accept;
    size.onchange = async () => {
      if (!+size.value) {
        choice = { blob: file, img: original };
        result.textContent = "";
        add.disabled = false;
        return;
      }
      choice = null;
      add.disabled = size.disabled = true;
      result.textContent = "縮小中…";
      const current = () => dialog.open && add.onclick === accept;
      try {
        const blob = await reduceImage(original, file.type, +size.value);
        if (!current()) return;
        if (blob.size >= file.size) {
          keepOriginal("長辺 " + size.value + " px にしても容量が減らないため、");
          return;
        }
        const img = await loadImage(blob);
        if (!current()) return;
        choice = { blob, img };
        result.textContent = "縮小後　" + imageInfo(img, blob);
        add.disabled = false;
      } catch {
        if (current()) keepOriginal("縮小できなかったため、");
      } finally {
        if (current()) size.disabled = false;
      }
    };
    present(dialog);
  });
}

let inserting = false;
// 画像と、それを使う項目を一緒に保存してから、画面に出す。old があれば、その場所の項目と入れ替える。
async function placeImage(item, img, blob, old, select = true) {
  // Only expose the new reference after both stores commit.
  const pages = book.pages.slice(), at = page.items.indexOf(old);
  pages[index] = { ...page, items: at < 0 ? [...page.items, item] : page.items.with?.(at, item) ?? page.items.map((s, i) => (i === at ? item : s)) };
  savedState("saving");
  const { meta, conflict } = await commitBook(await steadyLink(), { ...book, pages }, { id: item.id, blob });
  Object.assign(book, meta);
  checkpoint();
  page.items = pages[index].items;
  (bitmap ||= new Map()).set(item.id, img);
  if (select) {
    choose("pen");
    setGroup([item]);
    showEdit();
    outline();
  }
  if (conflict) savedState("conflict");
}
// 文字。書いた文字は画像にして置き、直す時のために元の文字も項目に残す（text）。
// 前の版でも画像として見え、動かす・消す・ZIPに入れることもできる。
// 書体は、ゴシックの時は残さない（前の版が作った文字と同じ形になる）。
// 一部だけ変えた大きさと色は parts に残す。[{at, to, size?, color?}] の at から to の手前まで。使わない時は項目を作らない。
const textFonts = {
  gothic: ["ゴシック", "-apple-system, 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', sans-serif"],
  maru: ["丸ゴシック", "'Hiragino Maru Gothic ProN', 'Hiragino Maru Gothic Pro', sans-serif"],
  mincho: ["明朝", "'Hiragino Mincho ProN', 'Hiragino Mincho Pro', serif"],
};
// 選べる大きさ（ポイント）。紙の1ポイントは、A4の横842ポイントを1980に分けた長さ。
const textPoints = [8, 9, 10, 11, 12, 14, 17, 20, 24, 28, 36, 48, 72], perPoint = 1980 / 842;
const textFamily = (font) => (textFonts[font] || textFonts.gothic)[1];
const textFont = (size, font) => size + "px " + textFamily(font);
const letters = (s) => typeof Intl.Segmenter === "function"
  ? [...new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(s)].map((v) => v.segment) : [...s];
// 折り返しと1文字ずつの位置は、打つ欄と同じ書式の見えない写しから読み取る。打っている時と置いた後で、行も字間も変わらない。
const textMirror = document.createElement("div");
textMirror.id = "textMirror";
textMirror.setAttribute("aria-hidden", "true");
document.body.append(textMirror);
const textPad = (size) => Math.ceil(size * 0.2), textHigh = (size) => Math.round(size * 1.5);
// 一部だけの見た目は、扱う間だけ1文字ごとの印（marks）にする。打っても消しても、印は文字と一緒に動く。
const sameMark = (a, b) => a?.size === b?.size && a?.color === b?.color;
function newMark(size, color) {
  return size || color ? { ...(size ? { size } : {}), ...(color ? { color } : {}) } : null;
}
function marksOf(parts, length) {
  const marks = Array(length).fill(null);
  for (const { at, to, size, color } of parts || []) marks.fill(newMark(size, color), at, to);
  return marks;
}
function runsOf(marks) {
  const runs = [];
  marks.forEach((mark, i) => {
    if (i && sameMark(mark, marks[i - 1])) runs.at(-1).to = i + 1;
    else runs.push({ at: i, to: i + 1, mark });
  });
  return runs;
}
// 全体と同じ値は残さない。
const partsOf = (marks, look) => runsOf(marks.map((m) => m && newMark(m.size !== look.size && m.size, m.color !== look.color && m.color)))
  .filter((r) => r.mark).map(({ at, to, mark }) => ({ at, to, ...mark }));
// 取り込んだZIPの値がおかしい時は、その部分だけを捨てる。
function cleanParts(parts, v, look) {
  if (!Array.isArray(parts)) return [];
  const good = parts.slice(0, 4000).filter((p) => Number.isInteger(p?.at) && Number.isInteger(p.to) && p.at >= 0 && p.at < p.to && p.to <= v.length)
    .map((p) => ({ at: p.at, to: p.to, size: typeof p.size === "number" && p.size > 5 && p.size < 1000 ? p.size : 0, color: textColor(p.color) === p.color ? p.color : "" }));
  return partsOf(marksOf(good, v.length), look);
}
// 打つ欄と、折り返しを読む写しの両方を、同じ形で作る。
function fillText(box, v, marks, gap = null) {
  const nodes = [];
  const put = (text, mark) => {
    if (!text) return;
    if (!mark) return nodes.push(document.createTextNode(text));
    const span = document.createElement("span");
    if (mark.size) Object.assign(span.style, { fontSize: mark.size + "px", lineHeight: textHigh(mark.size) + "px" });
    if (mark.color) span.style.color = mark.color;
    span.mark = mark;
    span.textContent = text;
    nodes.push(span);
  };
  const putGap = () => {
    put(gapMark, gap.mark || { });
    gap.node = nodes.at(-1).firstChild;
  };
  for (const { at, to, mark } of runsOf(marks)) {
    const cut = gap && gap.at >= at && gap.at < to ? gap.at : at;
    put(v.slice(at, cut), mark);
    if (gap?.at === cut && gap.at < to && gap.at >= at) putGap();
    put(v.slice(cut, to), mark);
  }
  if (gap && gap.at === v.length) putGap();
  // 欄の最後が改行の時も、次の行にカーソルを置けるようにする。
  if (box === textField && (!v || v.endsWith("\n"))) nodes.push(lastLine);
  box.replaceChildren(...nodes);
}
// 行ごとに分け、描く文字の左端を測る。大きさが混ざった行は、いちばん大きい文字の高さになる。
// 字間の詰め方は、欄と絵でブラウザごとに違う。かなと漢字は1文字ずつ、ほかは語ごとに、測った所へ描く。
const wideLetter = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u{20000}-\u{3ffff}]/u;
function textRows({ v, size, color, font, parts }, most) {
  Object.assign(textMirror.style, { fontFamily: textFamily(font), fontSize: size + "px", lineHeight: textHigh(size) + "px", width: most + "px" });
  const marks = marksOf(parts, v.length);
  fillText(textMirror, v, marks);
  const box = textMirror.getBoundingClientRect(), k = most / box.width;
  const texts = [], walk = document.createTreeWalker(textMirror, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let node, at = 0; (node = walk.nextNode()); at += node.length) texts.push({ node, at });
  const newRow = () => ({ big: size, wide: 0, runs: [] }), rows = [newRow()];
  let at = 0, on = 0, before = null, open = null;
  for (const part of letters(v)) {
    const from = at, mark = marks[from], one = { size: mark?.size || size, color: mark?.color || color };
    at += part.length;
    while (on < texts.length - 1 && texts[on + 1].at <= from) on++;
    if (part.trim()) {
      const { node, at: start } = texts[on];
      range.setStart(node, from - start);
      range.setEnd(node, Math.min(at - start, node.length));
      const r = range.getBoundingClientRect(), left = (r.left - box.left) * k;
      // まん中が前の文字の下の端より下なら、次の行。
      if (before && r.top + r.height / 2 > before.bottom) {
        rows.push(newRow());
        open = null;
      }
      before = r;
      const row = rows.at(-1), wide = wideLetter.test(part);
      row.wide = Math.max(row.wide, left + r.width * k);
      if (open && !wide && open.size === one.size && open.color === one.color) {
        open.s += part;
        open.left = Math.min(open.left, left);
      } else row.runs.push(open = { s: part, left, ...one });
      if (wide) open = null;
    } else open = null;
    rows.at(-1).big = Math.max(rows.at(-1).big, one.size);
    if (part === "\n") {
      rows.push(newRow());
      before = null;
    }
  }
  textMirror.textContent = "";
  for (const row of rows) row.high = textHigh(row.big);
  return rows;
}
async function drawText({ v, size, color, font, parts }, most, whole = false) {
  const canvas = document.createElement("canvas"), pad = textPad(size);
  try {
    const rows = textRows({ v, size, color, font, parts }, most), ruler = canvas.getContext("2d");
    // 幅を決めた時は、余りも含めた幅で残す。直す時に同じ幅の欄で開くため。
    const wide = Math.max(size, whole ? most : 0, ...rows.map((row) => row.wide));
    const w = Math.ceil(wide) + pad * 2, h = rows.reduce((sum, row) => sum + row.high, 0) + pad * 2;
    // 大きさが混ざった行は、文字の下の線をそろえる。まん中から下の線までの長さは、大きさに比例する。
    ruler.font = textFont(1000, font);
    const low = ruler.measureText("あ").fontBoundingBoxAscent;
    ruler.textBaseline = "middle";
    const drop = (low - ruler.measureText("あ").fontBoundingBoxAscent) / 1000 || 0.38;
    // 拡大してもにじまないよう2倍で描く。大きい時は、古いiPadで描ける大きさに抑える。
    const k = Math.min(2, Math.sqrt(12e6 / (w * h)));
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    const c = canvas.getContext("2d");
    c.scale(k, k);
    c.textBaseline = "middle";
    let top = pad;
    for (const row of rows) {
      for (const run of row.runs) {
        c.font = textFont(run.size, font);
        c.fillStyle = run.color;
        c.fillText(run.s, pad + run.left, top + row.high / 2 + drop * (row.big - run.size));
      }
      top += row.high;
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob?.size) throw Error();
    return { blob, w, h };
  } finally { canvas.width = canvas.height = 0; }
}
const textSize = (v) => v > 5 && v < 1000 ? v : 40, textColor = (v) => /^#[a-f0-9]{6}$/i.test(v) ? v : inkColors[0];
const textLooks = (t) => ({ size: textSize(t?.size), color: textColor(t?.color),
  ...(t?.font !== "gothic" && typeof t?.font === "string" && Object.hasOwn(textFonts, t.font) ? { font: t.font } : {}) });
// 取り込んだZIPの値がおかしくても、直せるようにする。
function textOf(item) {
  const t = item?.text;
  if (!item?.id || typeof t?.v !== "string") return null;
  const look = textLooks(t), parts = cleanParts(t.parts, t.v, look);
  return { v: t.v, ...look, ...(parts.length ? { parts } : {}), w: t.w > 0 ? t.w : item.w };
}
// 最後に選んだ書体・大きさ・色を、次の文字にも使う。この端末の設定に残す。
const textKey = "sora.text.v1";
let textLook = textLooks();
roam(textKey, () => {
  try { textLook = textLooks(JSON.parse(localStorage.getItem(textKey))); } catch {}
});
function keepLook(look) {
  textLook = textLooks(look);
  try { localStorage.setItem(textKey, JSON.stringify(textLook)); } catch {}
  showKit();
}
// 打ちかけの文字は、確定するまでこの端末に控える。途中で画面が閉じても、そのページを開くと続きから打てる。
const draftKey = "sora.draft.v1";
let drafts = [];
try {
  const kept = JSON.parse(localStorage.getItem(draftKey));
  if (Array.isArray(kept)) drafts = kept.filter((d) => typeof d?.book === "string" && typeof d.v === "string" && Number.isFinite(d.x + d.y));
} catch {}
const pageKey = () => page.pageId || "#" + index;
function writeDrafts() {
  try {
    if (drafts.length) localStorage.setItem(draftKey, JSON.stringify(drafts));
    else localStorage.removeItem(draftKey);
  } catch {}
}
// pages を渡した時は、そのページの分だけを消す。
function dropDrafts(ids, pages = null) {
  drafts = drafts.filter((d) => !ids.includes(d.book) || pages && !pages.includes(d.page));
  writeDrafts();
}
function keepDraft(w, v = null) {
  drafts = drafts.filter((d) => d !== w.draft);
  w.draft = v === null ? null : { book: w.book, page: w.page, x: w.x, y: w.y, v, ...(w.wide ? { wide: w.wide } : {}), ...w.look, ...partsNow(w, v), ...(w.old ? { old: [w.old.id, w.old.x, w.old.y] } : {}) };
  if (w.draft) drafts = [w.draft, ...drafts].slice(0, 20);
  writeDrafts();
}
// 打つ欄は、編集画面を覆う透明な面の上に、紙の文字と同じ大きさで重ねる。
// 覆っている間は、手のひらやペンが紙に届かず、線が混ざらない。欄の外に触れると確定する。
const textLayer = document.createElement("div");
textLayer.id = "textLayer";
textLayer.hidden = true;
textLayer.innerHTML = '<div id="textField" contenteditable="plaintext-only" role="textbox" aria-multiline="true" aria-label="文字" autocapitalize="off" autocorrect="off" spellcheck="false"><br></div><div class="grip" title="左の端"></div><div class="grip" title="右の端"></div><div id="textBar" role="group" aria-label="文字の見た目"><select id="textFace" aria-label="書体"></select><button id="textLess" aria-label="小さく">−</button><button id="textSize" aria-expanded="false" aria-controls="textSizes"></button><button id="textMore" aria-label="大きく">＋</button><div id="textInks"></div><button id="textGo">続きを打つ</button><button class="primary" id="textDone">完了</button><div id="textSizes" role="group" aria-label="大きさを選ぶ" hidden></div><p id="textNote" role="status"></p></div>';
$("editor").append(textLayer);
const textField = $("textField"), lastLine = textField.firstChild, textBar = $("textBar"), grips = [...textLayer.querySelectorAll(".grip")], mostLetters = 2000;
// 変えた所の隣に打つ時だけ、カーソルの前に置く幅の無い文字。ノートには残さない。
const gapMark = "\u200b";
for (const key in textFonts) $("textFace").add(new Option(textFonts[key][0], key));
for (const [i, c] of inkColors.entries()) {
  const b = document.createElement("button");
  b.value = c;
  b.setAttribute("aria-label", ["黒", "青", "赤", "緑", "黄"][i]);
  b.style.setProperty("--ink", c);
  b.onclick = () => changeLook({ color: c });
  $("textInks").append(b);
}
let writing = null, textTap = null;
// 打つ欄の中身。writing の text と marks が正で、画面の欄はその写し。
// 変換中の欄には手を出さない。改行・貼り付け・取り消しは自分で行い、ほかは打たれた後の欄と比べて取り込む。
let held = null, gapTimer = 0, fieldTouched = false;
const newField = (v, parts) => ({ text: v, marks: marksOf(parts, v.length), sel: [v.length, v.length], last: v.length,
  stick: null, gap: null, composing: false, start: null, raw: v.includes(gapMark), undo: [], redo: [], typed: 0 });
const partsNow = (w, v) => {
  const parts = partsOf(w.marks.slice(0, v.length), w.look);
  return parts.length ? { parts } : {};
};
const sameText = (a, b) => a.v === b.v && sameMark(a, b) && a.font === b.font && JSON.stringify(a.parts || []) === JSON.stringify(b.parts || []);
// その場所に打つ文字の見た目。両隣が同じ所の中なら同じに、端なら全体の見た目にする。打ち直しと続けて打つ間は、前のまま。
function typedMark(w, at) {
  if (w.stick?.at === at) return w.stick.mark;
  const l = w.marks[at - 1], r = w.marks[at];
  return newMark(l?.size === r?.size && l?.size, l?.color === r?.color && l?.color);
}
const hasGap = (w) => !!w.gap?.node?.isConnected && w.gap.node.data[0] === gapMark;
// 元の文字に同じ文字が入っている時は、置かないし、取り除かない。
const withoutGap = (w, s) => (w.raw ? s : s.replaceAll(gapMark, ""));
function fieldTexts(w) {
  const list = [], walk = document.createTreeWalker(textField, NodeFilter.SHOW_TEXT);
  for (let node, at = 0; (node = walk.nextNode()); at += list.at(-1).text.length) list.push({ node, at, text: withoutGap(w, node.data) });
  return list;
}
function offsetIn(w, node, offset) {
  const range = document.createRange();
  range.setStart(textField, 0);
  range.setEnd(node, offset);
  return withoutGap(w, range.toString()).length;
}
// 欄の中で選ばれている範囲。欄の外なら null。
function pickedNow(w) {
  const s = getSelection();
  if (!s.rangeCount || !textField.contains(s.anchorNode) || !textField.contains(s.focusNode)) return null;
  const r = s.getRangeAt(0);
  return [offsetIn(w, r.startContainer, r.startOffset), offsetIn(w, r.endContainer, r.endOffset)];
}
function pickText(a, b = a) {
  const w = writing, list = fieldTexts(w), s = getSelection(), range = document.createRange();
  const spot = (at, first) => {
    if (a === b && hasGap(w) && w.gap.at === at) return [w.gap.node, 1];
    const starts = first || !at || w.text[at - 1] === "\n";
    const t = list.find((t) => starts ? at >= t.at && at < t.at + t.text.length : at > t.at && at <= t.at + t.text.length);
    if (t) {
      let n = 0;
      while (n < t.node.length && withoutGap(w, t.node.data.slice(0, n)).length < at - t.at) n++;
      return [t.node, n];
    }
    const all = textField.childNodes, end = at ? all.length - (all[all.length - 1]?.nodeName === "BR" ? 1 : 0) : 0;
    return [textField, end];
  };
  range.setStart(...spot(a, a !== b));
  if (a === b) range.collapse(true);
  else range.setEnd(...spot(b, false));
  s.removeAllRanges();
  s.addRange(range);
  w.sel = [a, b];
}
function paintField([a, b], gap = null) {
  const w = writing;
  w.gap = gap;
  fillText(textField, w.text, w.marks, gap);
  pickText(a, b);
}
// 隣の見た目を引き継いでしまう所にカーソルがある時だけ、打つ文字の見た目を先に置く。
function tendGap() {
  const w = writing;
  if (!w || w.composing || w.ending || fieldTouched || held || !pickedNow(w)) return;
  const [a, b] = w.sel;
  if (a !== b) return;
  const left = a > 0 && w.text[a - 1] !== "\n";
  const mark = typedMark(w, a), need = !w.raw && w.text && !sameMark(mark, w.marks[left ? a - 1 : a]);
  if (need ? hasGap(w) && w.gap.at === a && sameMark(w.gap.mark, mark) && w.gap.node.length === 1 : !w.gap) return;
  paintField([a, b], need ? { at: a, mark } : null);
}
function snapStep(w) { return { text: w.text, marks: w.marks, look: w.look, sel: w.sel, last: w.last, wide: w.wide, x: w.x }; }
function keepStep(w, before = snapStep(w)) {
  w.undo = [...w.undo.slice(-99), before];
  w.redo = [];
  w.typed = 0;
}
function stepText(from, to) {
  const w = writing, step = w && !w.composing && !w.ending && w[from].pop();
  if (!step) return;
  w[to].push(snapStep(w));
  if (!sameText({ v: "", ...step.look }, { v: "", ...w.look })) keepLook({ ...step.look, size: Math.round(step.look.size * w.grown) });
  Object.assign(w, step, { stick: null, typed: 0 });
  paintField(w.sel);
  textChanged();
}
// 選んだ言葉を打ち直した時は、その言葉の見た目を引き継ぐ。混ざっていた所は全体の見た目に戻す。
function commonMark(marks) {
  const first = marks[0];
  return newMark(marks.every((m) => m?.size === first?.size) && first?.size, marks.every((m) => m?.color === first?.color) && first?.color);
}
// a から b の手前までを、文字 add に替える。
function spliceText(w, a, b, add) {
  add = withoutGap(w, add).slice(0, Math.max(0, mostLetters - (w.text.length - (b - a))));
  if (add && /[\ud800-\udbff]$/.test(add)) add = add.slice(0, -1);
  const mark = b > a ? commonMark(w.marks.slice(a, b)) : typedMark(w, a), at = a + add.length;
  w.stick = { at, mark: add ? mark : w.marks[b - 1] };
  w.text = w.text.slice(0, a) + add + w.text.slice(b);
  w.marks = [...w.marks.slice(0, a), ...Array(add.length).fill(mark), ...w.marks.slice(b)];
  if (!w.text) w.stick = null;
  w.last = at;
  w.sel = [at, at];
}
function replaceText(a, b, add) {
  const w = writing;
  if (a === b && !add) return;
  keepStep(w);
  spliceText(w, a, b, add);
  paintField(w.sel);
  textChanged();
  tendGap();
}
function textChanged() {
  const w = writing, before = textOf(w.old);
  $("textNote").textContent = "";
  const now = { v: w.text, ...w.look, ...partsNow(w, w.text) };
  keepDraft(w, before ? (sameText(now, before) ? null : w.text) : w.text || null);
  showLook();
  placeText();
}
// 打たれた後の欄を読んで、変わった所を見つける。
function takeTyped() {
  const w = writing, from = w.start, now = fieldTexts(w).map((t) => t.text).join("");
  if (!from) return;
  const { text: old, sel: [a, b] } = from, at = pickedNow(w)?.[1] ?? now.length, less = old.length - now.length;
  Object.assign(w, { text: old, marks: from.marks, stick: from.stick });
  if (now === old) {
    w.sel = [at, at];
    return;
  }
  // 消しただけの時は、カーソルの所から消えた。同じ文字が並んでいても、場所を間違えない。
  if (less > 0 && old.slice(0, at) + old.slice(at + less) === now) spliceText(w, at, at + less, "");
  else {
    let head = 0, tail = 0;
    while (head < a && head < now.length && old[head] === now[head]) head++;
    while (tail < old.length - Math.max(b, head) && tail < now.length - head && old[old.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
    spliceText(w, head, old.length - tail, now.slice(head, now.length - tail));
  }
  if (w.text === now) w.sel = [at, at];
}
function startTyping(w) {
  const from = w.start = { ...snapStep(w), sel: pickedNow(w) || w.sel, stick: w.stick };
  // 何も変わらず、打った知らせが来ない時のため。
  setTimeout(() => { if (w.start === from && !w.composing) w.start = null; }, 0);
}
// 欄の見た目が、残す形と違う時だけ作り直す。変換中は触らない。
function tidyField() {
  const w = writing;
  if (!w || w.composing) return;
  const shown = [];
  for (const { node, text } of fieldTexts(w)) {
    const box = node.parentNode, mark = box === textField ? null : box.mark;
    for (let i = 0; i < text.length; i++) shown.push(mark === undefined ? { size: -1 } : mark);
  }
  const same = fieldTexts(w).map((t) => t.text).join("") === w.text && shown.every((m, i) => sameMark(m, w.marks[i]));
  if (!same || w.gap && !(hasGap(w) && w.gap.node.length === 1 && w.gap.at === w.sel[0])) paintField(w.sel);
  tendGap();
}
function goOn() {
  const w = writing;
  if (!w || w.composing) return;
  let at = Math.min(w.last, w.text.length);
  w.stick = null;
  while (at < w.text.length && typedMark(w, at)) at++;
  held = null;
  $("textSizes").hidden = true;
  textField.focus({ preventScroll: true });
  pickText(at);
  tendGap();
  showLook();
  placeText();
}
// カーソルの前の、1文字・1語・1行の始まり。
function eraseTo(w, at, type) {
  const line = w.text.lastIndexOf("\n", at - 1) + 1, text = w.text.slice(line, at);
  if (!text) return Math.max(0, at - 1);
  if (/Line/.test(type)) return line;
  if (!/Word/.test(type)) return at - letters(text).at(-1).length;
  const words = typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter("ja", { granularity: "word" }).segment(text.trimEnd())].map((v) => v.index) : [];
  return line + (words.at(-1) ?? 0);
}
textField.addEventListener("beforeinput", (e) => {
  const w = writing, type = e.inputType || "";
  if (!w) return;
  held = null;
  $("textSizes").hidden = true;
  if (w.ending) return e.preventDefault();
  if (w.composing || e.isComposing || /Composition/.test(type)) return;
  const [a, b] = w.sel = pickedNow(w) || w.sel, own = (work) => {
    e.preventDefault();
    work?.();
  };
  if (type === "historyUndo") return own(() => stepText("undo", "redo"));
  if (type === "historyRedo") return own(() => stepText("redo", "undo"));
  if (/^insert(Paragraph|LineBreak)$/.test(type)) return own(() => replaceText(a, b, "\n"));
  if (/^format|^insertFrom(Paste|Drop|Yank)|^deleteBy(Drag|Cut)/.test(type)) return own();
  if (type === "insertText" && e.data && (e.data.includes("\n") || w.text.length - (b - a) + e.data.length > mostLetters)) return own(() => replaceText(a, b, e.data));
  if (/^delete.*Backward$/.test(type) && a === b && w.gap) return own(() => a && replaceText(eraseTo(w, a, type), a, ""));
  startTyping(w);
});
textField.addEventListener("compositionstart", () => {
  const w = writing;
  if (!w) return;
  w.composing = true;
  startTyping(w);
});
textField.addEventListener("compositionend", () => {
  const w = writing;
  if (!w) return;
  takeTyped();
  w.composing = false;
  if (w.start && w.start.text !== w.text) keepStep(w, w.start);
  w.start = null;
  textChanged();
  setTimeout(tidyField, 0);
});
textField.oninput = () => {
  const w = writing;
  if (!w) return;
  if (!w.start) startTyping(w);
  const before = w.start;
  takeTyped();
  if (!w.composing) {
    // 続けて打った分は、1回の取り消しでまとめて戻す。
    const time = Date.now();
    if (before.text !== w.text && time - w.typed > 900) keepStep(w, before);
    w.typed = time;
    w.start = null;
    tidyField();
  }
  textChanged();
};
document.addEventListener("selectionchange", () => {
  const w = writing;
  if (!w || w.composing || w.start) return;
  const now = pickedNow(w);
  if (!now) return;
  if (now[0] !== w.sel[0] || now[1] !== w.sel[1]) {
    w.sel = now;
    w.typed = 0;
    if (now[0] !== now[1] || w.stick?.at !== now[0]) w.stick = null;
    if (!held) showLook();
  }
  // 続けて触れて言葉を選ぶ間は、欄を作り直さない。
  clearTimeout(gapTimer);
  gapTimer = setTimeout(tendGap, 350);
});
textField.addEventListener("touchstart", () => { fieldTouched = true; held = null; }, { passive: true });
for (const type of ["touchend", "touchcancel"]) textField.addEventListener(type, () => {
  fieldTouched = false;
  clearTimeout(gapTimer);
  gapTimer = setTimeout(tendGap, 350);
}, { passive: true });
textField.onpaste = (e) => {
  e.preventDefault();
  const w = writing;
  if (!w || w.composing || w.ending) return;
  const text = e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n");
  if (text) replaceText(...(pickedNow(w) || w.sel), text);
};
textField.oncopy = textField.oncut = (e) => {
  const w = writing, [a, b] = w && pickedNow(w) || [0, 0];
  if (a === b || w.composing) return;
  e.preventDefault();
  e.clipboardData.setData("text/plain", w.text.slice(a, b));
  if (e.type === "cut" && !w.ending) replaceText(a, b, "");
};
textField.ondragstart = textField.ondrop = (e) => e.preventDefault();
textField.onkeydown = (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  held = null;
  if (e.key === "Escape" || e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    endText();
  } else if ((e.metaKey || e.ctrlKey) && !e.altKey && /^[zy]$/i.test(e.key)) {
    e.preventDefault();
    e.shiftKey || /y/i.test(e.key) ? stepText("redo", "undo") : stepText("undo", "redo");
  }
};
// 文字だけを読む・入れる口。
Object.defineProperty(textField, "value", {
  get: () => writing?.text ?? "",
  set: (v) => { if (writing) replaceText(0, writing.text.length, String(v)); },
});
function textAt([a, b]) {
  for (let i = page.items.length - 1; i >= 0; i--) {
    const s = page.items[i];
    if (!textOf(s) || !visibleImages.has(s) || cutting(s)) continue;
    const f = imageFrame(s);
    if (a >= f.x && a <= f.x + f.w && b >= f.y && b <= f.y + f.h) return s;
  }
}
const pointsOf = (w) => w.look.size * w.grown / perPoint;
// 折り返す幅。すでに折り返している文字は、直しても同じ所で折れるように、その幅を守る。ほかは紙の右端まで。
function textMost(w) {
  if (w.wide) return w.wide;
  if (w.fixed) return w.fixed * w.look.size / w.from;
  const pad = textPad(w.look.size);
  return Math.max(w.look.size * 4, (W - 10 - w.x) / w.grown - pad * 2);
}
function placeText() {
  const w = writing;
  if (!w) return;
  const { size, color, font } = w.look, k = scale * w.grown, layer = $("editor");
  const most = textMost(w);
  Object.assign(textField.style, { fontFamily: textFamily(font), fontSize: size + "px", lineHeight: textHigh(size) + "px", color,
    padding: textPad(size) + "px", maxWidth: most + textPad(size) * 2 + "px", minWidth: Math.min(most, size * 4) + textPad(size) * 2 + "px",
    width: w.wide || w.fixed ? most + textPad(size) * 2 + "px" : "max-content" });
  const high = Math.max(textHigh(size) + textPad(size) * 2, textField.offsetHeight);
  const left = desk.offsetLeft + x + w.x * scale, top = desk.offsetTop + y + w.y * scale, bottom = top + high * k;
  Object.assign(textField.style, { transform: "translate(" + left + "px," + top + "px) scale(" + k + ")" });
  // 端の丸は枠の外に置く。行の終わりの文字やカーソルに重ねない。画面の端では、見える所まで戻す。
  for (const [grip, at] of [[grips[0], left - 14], [grips[1], left + textField.offsetWidth * k + 14]])
    grip.style.transform = "translate(" + (Math.max(9, Math.min(at, innerWidth / unit - 9)) - 22) + "px," + (top + high * k / 2 - 22) + "px)";
  // 画面のキーボードに隠れる時は、編集画面ごと上げる。見た目の帯は、いつも見えている所に置く。
  const v = window.visualViewport, from = (v?.offsetTop || 0) / unit, to = from + (v?.height || innerHeight) / unit;
  const barHigh = textBar.offsetHeight, desired = Math.max(from, desk.offsetTop) + 6;
  const room = to - 10 - (from + barHigh + 16), atEnd = w.sel[1] === w.text.length;
  let up = Math.max(0, bottom - (to - 10));
  if (up && high * k > room && !atEnd) up = Math.max(0, top - (from + barHigh + 16));
  layer.style.transform = up ? "translateY(" + -up + "px)" : "";
  let at = up ? from + 6 : desired;
  const hides = top - up < at + barHigh + 6 && bottom - up > at - 6;
  if (hides && bottom - up + 10 + barHigh < to - 4) at = bottom - up + 10;
  textBar.style.top = at + up + "px";
}
// 大きさと色が効く所。選んだ所があればそこだけ、無ければ全体（先に変えた所は除く）。
function lookScope() {
  const w = writing, [a, b] = held || w.sel, some = a !== b;
  return { a, b, some, all: some && !w.text.slice(0, a).trim() && !w.text.slice(b).trim() };
}
function showLook() {
  const w = writing, { a, b, some } = lookScope(), near = (size) => Math.round(size * w.grown / perPoint * 2) / 2;
  const marks = some ? w.marks.slice(a, b) : [null];
  const sizes = [...new Set(marks.map((m) => near(m?.size || w.look.size)))], colors = new Set(marks.map((m) => m?.color || w.look.color));
  const now = sizes.length === 1 ? sizes[0] : 0, all = [...new Set([...textPoints, ...(now ? [now] : [])])].sort((a, b) => a - b);
  $("textFace").value = w.look.font || "gothic";
  $("textSize").value = now || "";
  $("textSize").textContent = now ? now + " pt" : "混在";
  $("textSize").setAttribute("aria-label", "文字の大きさ " + $("textSize").textContent);
  $("textSize").setAttribute("aria-expanded", String(!$("textSizes").hidden));
  if (!$("textSizes").hidden) $("textSizes").replaceChildren(...all.map((n) => {
    const b = document.createElement("button");
    b.value = b.textContent = n;
    b.setAttribute("aria-label", n + "ポイント");
    b.setAttribute("aria-pressed", String(n === now));
    return b;
  }));
  $("textLess").disabled = Math.max(...sizes) <= textPoints[0];
  $("textMore").disabled = Math.min(...sizes) >= textPoints.at(-1);
  for (const b of $("textInks").children) b.setAttribute("aria-pressed", String(colors.size === 1 && colors.has(b.value)));
  $("textGo").disabled = !some && !typedMark(w, w.sel[0]);
  showSteps();
}
// size と color は選んだ所だけに、font はいつも全体に効く。size は、今の大きさから次の大きさを決める関数でもよい。
function changeLook({ size, color, font }) {
  const w = writing;
  if (!w || w.ending) return;
  const { a, b, some, all } = lookScope(), next = (now) => (typeof size === "function" ? size(now) : size || now);
  if (w.composing && some) return;
  if (!w.composing) keepStep(w);
  if (font || !some || all) {
    w.look = textLooks({ ...w.look, ...(font ? { font } : {}), ...(color ? { color } : {}), size: next(w.look.size) });
    keepLook({ ...w.look, size: Math.round(w.look.size * w.grown) });
  }
  if (some && !font) w.marks = w.marks.map((m, i) => {
    if (i < a || i >= b) return m;
    const big = size ? next(m?.size || (all ? 0 : w.look.size)) : m?.size, ink = color || m?.color;
    return newMark(all && !m?.size ? 0 : big !== w.look.size && big, ink !== w.look.color && ink);
  });
  held = null;
  // 変換中は、欄の中身に触らず、全体の見た目だけを替える。
  if (w.composing) {
    if (w.start) w.start.look = w.look;
    return textChanged();
  }
  w.stick = null;
  paintField([a, b]);
  textChanged();
  textField.focus({ preventScroll: true });
  pickText(a, b);
}
// 左右のつまみ。引いた幅で折り返す。左を引くと、右の端はそのまま。
for (const grip of grips) {
  let from = null;
  grip.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
  grip.onmousedown = (e) => e.preventDefault();
  grip.onpointerdown = (e) => {
    const w = writing;
    if (!w || w.ending || from) return;
    e.preventDefault();
    try { grip.setPointerCapture(e.pointerId); } catch {}
    from = { w, id: e.pointerId, at: e.clientX, x: w.x, wide: textField.offsetWidth - textPad(w.look.size) * 2, step: snapStep(w) };
  };
  grip.onpointermove = (e) => {
    const w = writing;
    if (!from || e.pointerId !== from.id || w !== from.w || w.ending) return;
    const left = grip === grips[0], pad = textPad(w.look.size) * 2, least = w.look.size * 2;
    let move = (e.clientX - from.at) / unit / scale;
    if (!from.moved && Math.abs(move * scale) < 4) return;
    if (!from.moved && !w.composing) keepStep(w, from.step);
    from.moved = true;
    if (left) move = Math.max(-from.x, Math.min(move, (from.wide - least) * w.grown));
    w.wide = Math.round(Math.max(least, Math.min(from.wide + (left ? -move : move) / w.grown, (W - (left ? from.x + move : from.x)) / w.grown - pad)));
    if (left) w.x = from.x + (from.wide - w.wide) * w.grown;
    showLook();
    placeText();
  };
  grip.onpointerup = grip.onpointercancel = (e) => {
    if (!from || e.pointerId !== from.id) return;
    const { moved, w } = from;
    from = null;
    if (moved && w === writing) textChanged();
  };
}
const pixels = (n) => Math.round(n * perPoint / writing.grown * 100) / 100, pointsAt = (size) => size * writing.grown / perPoint;
const changePoints = (n) => changeLook({ size: pixels(n) });
$("textFace").onchange = (e) => changeLook({ font: e.target.value });
$("textSize").onclick = () => {
  $("textSizes").hidden = !$("textSizes").hidden;
  showLook();
  placeText();
};
$("textSizes").onclick = (e) => { if (e.target.value) changePoints(+e.target.value); };
$("textLess").onclick = () => changeLook({ size: (now) => pixels([...textPoints].reverse().find((n) => n < pointsAt(now) - 0.3) ?? textPoints[0]) });
$("textMore").onclick = () => changeLook({ size: (now) => pixels(textPoints.find((n) => n > pointsAt(now) + 0.3) ?? textPoints.at(-1)) });
$("textGo").onclick = goOn;
$("textDone").onclick = () => endText();
// 帯のボタンを押しても、キーボードを閉じない。
textBar.onmousedown = (e) => { if (e.target.closest("button")) e.preventDefault(); };
// iPadでは、帯に触れると、押したことが届く前に選んだ範囲が消える。触れた時に覚え、離した時に戻してから押したことにする。
textBar.addEventListener("touchstart", () => { if (writing) held = [...writing.sel]; }, { passive: true });
textBar.addEventListener("touchcancel", () => { held = null; }, { passive: true });
textBar.addEventListener("touchend", (e) => {
  const b = e.target.closest("button"), t = e.changedTouches[0];
  if (!b || !writing || !held) return;
  e.preventDefault();
  const r = b.getBoundingClientRect();
  if (!b.disabled && t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom) {
    if (!writing.composing) pickText(...held);
    b.click();
  } else if (!writing.composing) pickText(...held);
  held = null;
}, { passive: false });
// 欄の外に触れたら確定する。道具やボタンの上だった時は、保存してからそれを押したことにする。引いた時は、確定だけ。
let pressedAt = null;
// 右上の「取り消す」「やり直す」の上なら、確定せずに、打っている文字を1つ戻す・やり直す。範囲もキーボードもそのまま。
const stepUnder = (e) => (writing && e.target === textLayer ? steps.findIndex((b) => {
  const r = b.getBoundingClientRect();
  return r.width && e.x >= r.left && e.x <= r.right && e.y >= r.top && e.y <= r.bottom;
}) : -1);
const stepPress = (i) => (i ? stepText("redo", "undo") : stepText("undo", "redo"));
textLayer.addEventListener("touchend", (e) => {
  const t = e.changedTouches[0], i = stepUnder({ target: e.target, x: t.clientX, y: t.clientY });
  if (i < 0) return;
  e.preventDefault();
  if (stepFrom === i) stepPress(i);
}, { passive: false });
let stepFrom = -1;
textLayer.addEventListener("touchstart", (e) => {
  const t = e.changedTouches[0];
  stepFrom = stepUnder({ target: e.target, x: t.clientX, y: t.clientY });
}, { passive: true });
textLayer.onmousedown = (e) => { if (stepUnder(e) >= 0) e.preventDefault(); };
textLayer.onpointerdown = (e) => { pressedAt = e.target === textLayer ? [e.clientX, e.clientY] : null; };
textLayer.onpointerup = (e) => {
  if (pressedAt && Math.hypot(e.clientX - pressedAt[0], e.clientY - pressedAt[1]) > 12 * unit) endText();
  pressedAt = null;
};
textLayer.onclick = async (e) => {
  if (e.target !== textLayer || !writing) return;
  const { clientX, clientY } = e, step = stepUnder(e);
  if (step >= 0) return stepPress(step);
  if (await endText()) {
    const button = document.elementFromPoint(clientX, clientY)?.closest("button");
    if (button && $("editor").contains(button) && !desk.contains(button) && !button.disabled) button.click();
  }
};
for (const event of ["resize", "scroll"]) window.visualViewport?.addEventListener(event, placeText);
function closeText() {
  const back = writing?.back;
  writing = null;
  textLayer.hidden = true;
  showSteps();
  $("editor").style.transform = "";
  held = null;
  clearTimeout(gapTimer);
  $("textSizes").hidden = true;
  textField.blur();
  getSelection()?.removeAllRanges();
  textField.replaceChildren();
  setTimeout(settle, 60);
  // ペンなどから文字を直した後は、その道具に戻す。続けて書いた線が、文字の欄に変わらないようにする。
  if (back && tool === "text") {
    const before = beforeErase;
    choose(back);
    beforeErase = before;
  }
}
// old は直す文字、at は新しく置く場所、draft は打ちかけの控え。
function beginText(old, at, draft = null) {
  if (writing || visiting || cropping || !canUseClipboard() || document.querySelector("dialog[open]")) return;
  if (old && (!page.items.includes(old) || cutting(old) || old.locked)) return;
  stopColumn();
  const back = tool === "text" ? null : tool;
  if (back) choose("text");
  setGroup();
  clear(preview);
  const before = textOf(old), look = textLooks(draft || before || textLook), grown = before ? old.w / before.w : 1;
  const w = writing = { book: book.id, page: pageKey(), version, old: before ? old : null, look, grown, from: look.size, fixed: 0, wide: draft?.wide || 0, was: 0, draft, back, x: 0, y: 0, ...newField(draft?.v ?? before?.v ?? "", draft ? cleanParts(draft.parts, draft.v, look) : before?.parts) };
  if (before) {
    Object.assign(w, { x: old.x, y: old.y, from: before.size });
    const most = before.w - textPad(before.size) * 2 + 1;
    const rows = textRows(before, most);
    // 絵が文字より広ければ、幅を決めて置いた文字。
    if (before.w - textPad(before.size) * 2 > Math.ceil(Math.max(before.size, ...rows.map((row) => row.wide))) + 1.5) w.wide = Math.round(before.w - textPad(before.size) * 2);
    else if (rows.length > before.v.split("\n").length) w.fixed = most;
    w.was = w.wide;
  } else {
    const pad = textPad(look.size);
    const [a, b] = draft ? [draft.x, draft.y] : [at[0] - pad, at[1] - pad - textHigh(look.size) / 2];
    w.x = Math.max(0, Math.min(a, W - look.size * 6 - pad * 2));
    w.y = Math.max(0, Math.min(b, H - textHigh(look.size) - pad * 2));
  }
  $("textNote").textContent = draft ? "打ちかけの文字が残っていました。" : "";
  textLayer.hidden = false;
  if (w.old) draw();
  // iPadのキーボードは、触れた時の処理の中で選んだ時だけ出る。
  // 場所を決めてから選ぶ。後から動かすと、iPadではカーソルが見えないことがある。
  paintField(w.sel);
  placeText();
  textField.focus({ preventScroll: true });
  pickText(...w.sel);
  showLook();
  placeText();
  // 画面に出た後にも選び直し、カーソルを描かせる。
  setTimeout(() => {
    if (writing === w && !w.composing && !w.start && !w.typed && !fieldTouched && !held && document.activeElement === textField && w.sel[0] === w.sel[1]) pickText(...w.sel);
  }, 120);
}
// ペンや指で、文字の道具のまま紙に触れた時。
function tapText(at) {
  const hit = textAt(at);
  if (hit?.locked) {
    setGroup();
    showUnlock(hit, at);
  } else if (hit || (at[0] >= 0 && at[0] <= W && at[1] >= 0 && at[1] <= H)) beginText(hit, at);
}
// 前に打ちかけたページを開いた時。
function resumeText() {
  const d = drafts.find((v) => v.book === book.id && v.page === pageKey());
  if (!d) return;
  const [id, u, v] = Array.isArray(d.old) ? d.old : [];
  const same = id ? page.items.filter((s) => s.id === id && textOf(s)) : [];
  beginText(same.find((s) => s.x === u && s.y === v) || same[0] || null, [d.x, d.y], d);
}
// 確定する。保存できない時は欄を閉じず、打った文字を残す。閉じられたら true。
function endText() {
  if (!writing) return Promise.resolve(true);
  const w = writing;
  return w.ending ||= finishText(w).then((ok) => {
    if (!ok) w.ending = null;
    return ok;
  });
}
async function finishText(w) {
  const { old, look } = w, before = textOf(old), v = w.text.replace(/\s+$/, "");
  const done = () => {
    keepDraft(w);
    closeText();
    if (old) draw();
    return true;
  };
  if (!v.trim()) {
    if (!old) return done();
    // 空にした文字は消す。取り消しで戻せる。
    checkpoint(null, true);
    page.items = page.items.filter((s) => s !== old);
    done();
    savePage();
    return true;
  }
  const answer = { v, ...look, ...partsNow(w, v) };
  if (before && sameText(answer, before) && w.wide === w.was) return done();
  if (!canUseClipboard() || w.version !== version) return false;
  const most = textMost(w);
  keepDraft(w, w.text);
  inserting = true;
  $("editor").inert = true;
  try {
    if (!(await writer.flush()) || writer.dirty || w.version !== version) throw Error();
    const { blob, w: wide, h } = await drawText(answer, most, !!w.wide), img = await loadImage(blob);
    if (!img || w.version !== version) throw Error();
    // 大きさを変えてあった時は、その倍率のまま直す。紙より大きくなる時は、紙に入る大きさにする。端の文字が長くなっても、紙の中に収める。
    const k = Math.min(w.grown, W / wide, H / h), within = (at, size, all) => Math.max(0, Math.min(at, all - size));
    const { crop, ...kept } = old || {};
    await placeImage({ ...kept, id: uid(), w: wide * k, h: h * k, x: within(w.x, wide * k, W), y: within(w.y, h * k, H),
      text: { ...answer, w: wide } }, img, blob, old, false);
    keepDraft(w);
    closeText();
    draw();
    return true;
  } catch {
    makeRoom();
    if (writing === w) $("textNote").textContent = "保存できませんでした。打った文字は残っています。空き容量を確認して、もう一度「完了」を押してください。";
    return false;
  } finally {
    if (!writer.dirty) savedState("saved");
    $("editor").inert = false;
    inserting = false;
    if (writing === w) {
      placeText();
      textField.focus({ preventScroll: true });
      pickText(...w.sel);
    }
  }
}
async function insert(f) {
  if (
    !ready ||
    inserting ||
    $("editor").inert ||
    document.querySelector("dialog[open]")
  )
    return;
  inserting = true;
  const v = version;
  try {
    const original = await readForInsert(f, v);
    if (!original) return;
    if (!original.width || !original.height) throw Error();
    if (
      v !== version ||
      $("editor").inert ||
      document.querySelector("dialog[open]")
    )
      return;
    finish();
    const choice = await chooseImage(f, original);
    if (!choice || v !== version || $("editor").inert) return;
    $("editor").inert = true;
    try {
      if (!(await writer.flush()) || writer.dirty || v !== version)
        throw Error();
      const { img, blob } = choice, id = uid();
      const k = Math.min((W * 0.6) / img.width, (H * 0.6) / img.height);
      const item = {
        id,
        x: W * 0.2,
        y: H * 0.2,
        w: img.width * k,
        h: img.height * k,
      };
      await placeImage(item, img, blob);
    } finally {
      if (!writer.dirty) savedState("saved");
      $("editor").inert = false;
    }
  } finally {
    inserting = false;
  }
}
document.onpaste = (e) => {
  if (
    !$("editor").hidden &&
    !writing &&
    e.clipboardData.files[0]?.type.startsWith("image/")
  )
    insert(e.clipboardData.files[0]).catch(() =>
      alert("画像を保存できませんでした。"),
    );
};
// Attachment IDs are immutable. Never hold decoded pages alive for reuse.
const recentImages = new Map();
let visibleImages = new Set();
function releaseImages() {
  visibleImages.clear();
  if (bitmap && typeof WeakRef === "function") {
    for (const [id, img] of bitmap) {
      if (!img || img instanceof Promise) continue;
      recentImages.delete(id);
      recentImages.set(id, new WeakRef(img));
      if (recentImages.size > 8)
        recentImages.delete(recentImages.keys().next().value);
    }
  }
  bitmap = null;
}
let frame = 0;
async function draw() {
  showSteps();
  const token = ++frame;
  const images = page.items.filter((s) => s.id);
  if (!bitmap) bitmap = new Map();
  const cache = bitmap;
  let firstLoaded = false;
  for (const s of images) {
    if (!cache.has(s.id)) {
      // Share an in-flight read across redraws while dragging or zooming.
      cache.set(
        s.id,
        recentImages.get(s.id)?.deref() ??
          db("files", s.id)
            .then(loadImage)
            .catch(() => null),
      );
    }
    const pending = cache.get(s.id);
    if (!(pending instanceof Promise)) continue;
    // 開いた直後の画像待ちでも、確定した線が隠れた面に移らないようにする。
    const initial=ink.hidden;
    if (initial) paintPage(images);
    const img = await pending;
    if (frame !== token || bitmap !== cache) return;
    cache.set(s.id, img);
    if (!img) alert("画像を読み込めません。ほかの内容を表示します。");
    else if (initial && !page.dots && !visibleImages.size && !delta && !cutting(s) &&
        (images.length===1 || s!==images.at(-1))) {
      // 下地が透明で画像がまだ無い場合、先に書いた線の裏へ最初の画像だけを置く。
      // ドットや他の画像があれば通常の順で重ね直す。
      begin(ctx);
      ctx.globalAlpha=1;
      ctx.globalCompositeOperation="destination-over";
      paintImage(ctx,s);
      ctx.restore();
      if(images.length===1)return;
      firstLoaded=true;
    } else if (!firstLoaded && images.length > 1 && s !== images.at(-1)) {
      firstLoaded = true;
      paintPage(images);
    }
  }
  paintPage(images);
}
function paintImage(c, s) {
  const img = bitmap?.get(s.id);
  if (img && !(img instanceof Promise)) {
    drawPhoto(c, img, s);
    if (c === ctx) visibleImages.add(s);
  }
}
// 用紙全体の拡大画像は作らず、筆跡と同じ座標で画像の下に描く。
function paintDots(c) {
  const step = dotStep, radius = 1.6;
  const first = (origin, offset) =>
    origin + Math.max(0, Math.ceil((-offset / scale - radius - origin) / step)) * step;
  const right = Math.min(W, (desk.clientWidth - x) / scale + radius);
  const bottom = Math.min(H, (desk.clientHeight - y) / scale + radius);
  const top = first(16, y);
  c.save();
  if (pdfBounds) {
    c.beginPath();
    c.rect(0, 0, W, H);
    c.rect(...pdfBounds);
    c.clip("evenodd");
  }
  dotField(c, first(23, x), top, right, bottom);
  c.restore();
}
function dotField(c, left, top, right, bottom) {
  const step = dotStep, radius = 1.6;
  c.fillStyle = "#adb9c8";
  c.beginPath();
  for (let i = left; i < right; i += step)
    for (let j = top; j < bottom; j += step) {
      c.moveTo(i + radius, j);
      c.arc(i, j, radius, 0, 2 * Math.PI);
    }
  c.fill();
}
function paintPage(images) {
  visibleImages.clear();
  viewport();
  begin(ctx);
  ctx.globalAlpha = 1;
  if (page.dots) paintDots(ctx);
  for (const s of images)
    if (!cutting(s) && !(delta && group.members.has(s))) paintImage(ctx, s);
  for (const s of page.items)
    if (
      s.pts &&
      s !== stroke &&
      !cutting(s) &&
      !(delta && group.members.has(s))
    )
      render(ctx, s);
  ctx.globalAlpha = 1;
  paintMarks(ctx);
  ctx.restore();
  if (tool === "lasso" || group) outline();
  else if (stroke) paint();
}
const fingers = new Map();
let active = null,
  start,
  stroke,
  changed = false;
function pos(e, r = boxOf(desk)) {
  return [e.clientX / unit - r.left, e.clientY / unit - r.top];
}
function point(e, rect) {
  const [a, b] = pos(e, rect);
  return [
    (a - x) / scale,
    (b - y) / scale,
    e.pointerType === "pen" && tool === "pen"
      ? 0.72 + 0.65 * Math.min(1, e.pressure > 0 ? e.pressure : 0.35)
      : 1,
  ];
}
// 3本以上なら、直近で動いた2本を優先。同点なら新しい接触から選ぶ。
const recentTouch = new WeakMap();
let movement = 0, pendingZoom = null;
function movingPair(points, id) {
  const ids = [...points.keys()].reverse();
  recentTouch.set(points.get(id), ++movement);
  if (ids.length > 2) ids.sort((a,b)=>(recentTouch.get(points.get(b))||0)-(recentTouch.get(points.get(a))||0));
  return ids.slice(0,2);
}
function pinch(points, ids) {
  const [a, b = a] = ids.map(id=>points.get(id));
  return [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    Math.hypot(a[0] - b[0], a[1] - b[1]),
  ];
}
// iPadOS 26.1までのSafariは座標の小数を切り捨てて渡す。小数が一度でも届けば補正を弱める。
// 0.75は架空の0.5px・0.25px刻みで、位置の誤差と曲がりの揺れがともに小さかった値。
let whole = true;
function gridSize(e) {
  if (whole && !(Number.isInteger(e.clientX) && Number.isInteger(e.clientY))) whole = false;
  return (whole && unit === 1 ? 1 : 0.6) / scale;
}
let tap = null;
// 手のひらが離れた知らせは届かないことがある。残った記録のせいで、押したボタンが黙って無反応になるのを防ぐ。
// 今まさに書いている間だけは、手のひらで押したものとして断る。
function letGo() {
  if (active !== null) {
    if (snapped || performance.now() - lastSampleTime < 1000) return false;
    finish();
  }
  stopHold();
  tap = null;
  dropSwipe();
  stopColumn();
  fingers.clear();
  return true;
}
// 指書きオフの指、または投げ縄の始点だけを対象にし、筆記を待たせない。
function holdForPaste(p, candidate) {
  if (!clip || p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) return;
  holdTimer = setTimeout(() => {
    holdTimer = 0;
    if (!ready || !clip || inserting || $("editor").inert) return;
    if (candidate) {
      if (tap !== candidate || fingers.size !== 1) return;
      tap = null;
      columnDrag = null;
      swipe = null;
    } else {
      if (!loop || active === null) return;
      loop = null;
      active = null;
    }
    setGroup();
    outline();
    showEdit(p);
  }, 450);
}
function imageAt([a, b]) {
  for (let i = page.items.length - 1; i >= 0; i--) {
    const s = page.items[i];
    if (!s.id || !visibleImages.has(s) || cutting(s)) continue;
    const f = imageFrame(s);
    if (a >= f.x && a <= f.x + f.w && b >= f.y && b <= f.y + f.h) return s;
  }
}
let dragPosition;
let kind, contact = null, pressed = 0;
// 対応付けは開始同士だけ。移動や長押しの時間で一画を分割しない。
function sameStart(e) {
  return contact && Math.abs(e.timeStamp - contact.timeStamp) <= 50 &&
    Math.hypot(e.clientX - contact.clientX, e.clientY - contact.clientY) <= 6 * unit &&
    (!stroke || stroke.pts.length === 1 || e.timeStamp < lastSampleTime ||
      Math.hypot(e.clientX-contact.clientX, e.clientY-contact.clientY) <= unit);
}
function down(e) {
  const touch = e.pointerType === "touch";
  // 流れている帯は、次のページを読んでいる間でも指で止められる。
  if (touch && !ready && pendingZoom && !$("editor").inert) {
    dropSwipe();
    fingers.set(e.pointerId, pos(e));
    return;
  }
  const held = touch && strip && !swipe && !group && active === null && !fingers.size;
  if (
    $("editor").inert ||
    (!ready && !held) ||
    (e.pointerType === "mouse" && e.button !== 0)
  )
    return;
  hideEdit();
  if (held) {
    tap = null;
    fingers.set(e.pointerId, pos(e));
    return startSwipe(e, true);
  }
  dropSwipe();
  yieldSharp();
  if (!sample.hidden) sample.hidden = true;
  if (!said.hidden) say("");
  // ペン中の指はジェスチャーにも回さない。大きな接触面を掌候補として外すのは、指で書く時だけにする。
  // iPadでは、ふつうの指の腹でも40pxを超える。境目が低いと、指で書いても何も出ない。
  if (touch && ((active !== null && kind === "pen") || (finger && Math.min(e.width, e.height) >= 90 * unit))) return;
  if (!Number.isFinite(e.clientX + e.clientY)) return;
  // 切り抜きの間、枠の外の指は用紙の移動と拡大だけ。ペンでは書かない。ペンで枠を動かしている間の手のひらは使わない。
  if (cropping) {
    tap = null;
    if (touch && (!cropping.drag || cropping.drag.touch)) fingers.set(e.pointerId, pos(e));
    return;
  }
  if (touch && (loop || delta) && kind === "touch") {
    fingers.set(active, dragPosition);
    finish();
  }
  const rect = boxOf(desk);
  if (continuous() && active===null) {
    stopColumn();
    if (!touch || !fingers.size) {
      const [u,v] = pos(e,rect);
      const hit = columnRects().find(r=>u>=r.left && u<=r.left+r.w && v>=r.top && v<=r.top+r.h);
      focusRow(hit);
      if ((!touch || finger) && (!hit || hit.n!==index)) return;
    }
  }
  const p = point(e, rect);
  const manipulates =
    group &&
    (tool === "lasso" || touch || e.pointerType === "mouse") &&
    (nodesMode ? nodeAt(...p)>=0 : onKnob(...p) || handleAt(...p) || inGroup(...p));
  if (touch && (fingers.size || (!manipulates && !finger))) {
    tap =
      active === null && !fingers.size
        ? { id: e.pointerId, pos: pos(e), page, image: imageAt(p) }
        : null;
    if (active === null) fingers.set(e.pointerId, pos(e));
    if (tap) {
      holdForPaste(p, tap);
      if (continuous()) columnDrag = {id:e.pointerId,last:tap.pos,trail:[[e.timeStamp,tap.pos[1]]]};
      else startSwipe(e);
    }
    return;
  }
  if (active !== null) {
    if (e.pointerType !== "pen") return;
    finish();
  }
  kind = e.pointerType;
  if (kind === "pen") {
    contact = { rect, rectTime:e.timeStamp, clientX:e.clientX, clientY:e.clientY, timeStamp:e.timeStamp,
      pen:e.pointerId === "stylus" ? null : e.pointerId, touch:null, source:e.pointerId };
  }
  tap = null;
  fingers.clear();
  active = e.pointerId;
  start = p;
  const [a, b] = start;
  changed = false;
  if (tool === "lasso" || manipulates) {
    dragPosition = pos(e);
    pressed = e.timeStamp;
    return startLoop(a, b);
  }
  if (tool === "text") textTap = group ? { item: null } : { at: start, item: textAt(start) };
  if (group) {
    setGroup();
    clear(preview);
  }
  if (textTap) return;
  // カットで非表示の線を、取り消しと同時に消してしまわない。
  if (tool === "erase" && page === cutPage) {
    active = null;
    contact = null;
    cancelCut();
    return;
  }
  changed = true;
  lastSampleTime = e.timeStamp || 0;
  if (tool === "erase") {
    writer.replace(page, index);
    eraseFrom = null;
    erased = false;
    erase([start]);
    return;
  }
  stroke = {
    pts: [start],
    marker: tool === "marker",
    fixed: tool === "shape" || tool === "pen" && penMode.value !== "pressure",
    w: tool === "marker" ? width * 9 : width,
    c: color,
  };
  // 図形は、描いている間はペンと同じ線で見せ、止めた時に整える。
  if (tool === "shape" && inkMode.value) {
    stroke.inkMode = inkMode.value;
    if (stroke.inkMode === "flow") stroke.grid = gridSize(e);
  }
  if (tool === "pen") {
    if (penMode.value === "entry") stroke.entry = true;
    if (inkMode.value) stroke.inkMode = inkMode.value;
    // 曲線の補正量は、筆記時の座標の細かさに合わせる。
    if (stroke.inkMode === "flow") stroke.grid = gridSize(e);
  }
  liveCache = ["steady","distance","flow"].includes(stroke.inkMode) ? {} : null;
  landingTimes = tool === "pen" && penMode.value === "fixed" && stroke.inkMode === "flow" ? [lastSampleTime] : null;
  landingSeen = performance.now();
  landingShow = false;
  checkpoint(null, false, stroke);
  page.items.push(stroke);
  writer.progress(page,index,true);
  // 書き始めの返事を遅らせない。表示は同じ画面更新に間に合う。
  if (!raf) raf = requestAnimationFrame(paint);
}
// 消しゴムが届く範囲。画面の上の半径で、拡大するほど紙の上では細かくなる。
const reachOf = () => (erasePart ? 8 : 12) * Number(eraseSize.value);
// 届く範囲を細い丸で見せる。線のふちが丸に触れると消える。丸の部品を動かすだけで、紙は描き直さない。
const ring = document.createElement("div");
ring.className = "ring";
ring.hidden = true;
function showRing([a, b]) {
  const r = reachOf();
  if (ring.hidden) {
    if (ring.parentNode !== desk) desk.append(ring);
    ring.style.width = ring.style.height = 2 * r + "px";
  }
  ring.style.transform = "translate(" + (x + a * scale - r) + "px," + (y + b * scale - r) + "px)";
  ring.hidden = false;
}
// 前の点から今の点までの道に触れた線を消す。通知の間が空いても、間の線を飛ばさない。
let eraseFrom = null, erased = false;
function nearSegment(a, b, c, d, u, v, m, n, limit) {
  const near = (p, q, x0, y0, x1, y1) => {
    const dx = x1 - x0, dy = y1 - y0,
      t = Math.max(0, Math.min(1, ((p - x0) * dx + (q - y0) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p - x0 - t * dx, q - y0 - t * dy) < limit;
  };
  if (near(a, b, u, v, m, n) || near(c, d, u, v, m, n) || near(u, v, a, b, c, d) || near(m, n, a, b, c, d)) return true;
  const side = (x0, y0, x1, y1, p, q) => (x1 - x0) * (q - y0) - (y1 - y0) * (p - x0);
  return side(a, b, c, d, u, v) * side(a, b, c, d, m, n) < 0 && side(u, v, m, n, a, b) * side(u, v, m, n, c, d) < 0;
}
// 線から、道 trail のまわり limit の内側だけを除き、残りを別々の線にする。残す点は動かさない。
// 線分に沿った「道の1区間までの距離」は谷が1つなので、底を探してから両側の境を絞る。
function cutStroke(s, trail, limit) {
  const pts = s.lead > 0 && s.lead < s.pts.length - 1 ? s.pts.slice(s.lead) : s.pts;
  const away = (u, v, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1],
      t = Math.max(0, Math.min(1, ((u - a[0]) * dx + (v - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(u - a[0] - t * dx, v - a[1] - t * dy);
  };
  if (pts.length === 1) return [];
  const between = (p, q, t) => t <= 0 ? p : t >= 1 ? q : p.map((v, i) => v + (q[i] - v) * t);
  const pieces = [];
  let piece = [pts[0]], touched = false;
  const end = () => {
    let length = 0;
    for (let i = 1; i < piece.length; i++) length += Math.hypot(piece[i][0] - piece[i - 1][0], piece[i][1] - piece[i - 1][1]);
    // 目に見えない切れ端は残さない。
    if (length > s.w * 0.25) pieces.push(piece);
    piece = [];
  };
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], gone = [];
    for (let j = 1; j < trail.length; j++) {
      const a = trail[j - 1], b = trail[j];
      if (Math.max(p[0], q[0]) < Math.min(a[0], b[0]) - limit || Math.min(p[0], q[0]) > Math.max(a[0], b[0]) + limit ||
          Math.max(p[1], q[1]) < Math.min(a[1], b[1]) - limit || Math.min(p[1], q[1]) > Math.max(a[1], b[1]) + limit) continue;
      const far = (t) => away(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, a, b);
      let low = 0, high = 1;
      for (let n = 0; n < 40; n++) {
        const m = (high - low) / 3;
        if (far(low + m) <= far(high - m)) high -= m;
        else low += m;
      }
      const mid = (low + high) / 2;
      if (far(mid) >= limit) continue;
      const edge = (out) => {
        if (far(out) < limit) return out;
        let inside = mid;
        for (let n = 0; n < 30; n++) {
          const m = (inside + out) / 2;
          if (far(m) < limit) inside = m;
          else out = m;
        }
        return out;
      };
      gone.push([edge(0), edge(1)]);
    }
    gone.sort((a, b) => a[0] - b[0]);
    let at = 0;
    for (const [from, to] of gone) {
      touched = true;
      if (from > at) {
        if (!piece.length) piece = [between(p, q, at)];
        piece.push(between(p, q, from));
      }
      if (from >= at && piece.length) end();
      at = Math.max(at, to);
    }
    if (at < 1) {
      if (!piece.length) piece = [between(p, q, at)];
      piece.push(q);
    }
  }
  if (piece.length) end();
  if (!touched) return [s];
  return pieces.map((list) => {
    const next = { ...s, pts: list };
    delete next.lead;
    // 途中から始まる線を、書き始めのように細くしない。
    if (list[0] !== pts[0]) delete next.entry;
    return next;
  });
}
function erase(points) {
  const trail = eraseFrom ? [eraseFrom, ...points] : points.length > 1 ? points : [points[0], points[0]];
  eraseFrom = points.at(-1);
  showRing(eraseFrom);
  const us = trail.map((p) => p[0]), vs = trail.map((p) => p[1]);
  const left = Math.min(...us), right = Math.max(...us), top = Math.min(...vs), bottom = Math.max(...vs);
  const hit = (s, limit = reachOf() / scale + s.w / 2) => {
    for (let i = 0; i < s.pts.length; i++) {
      const [u, v] = s.pts[i], [m, n] = s.pts[i - 1] || s.pts[i];
      if (Math.max(u, m) < left - limit || Math.min(u, m) > right + limit ||
          Math.max(v, n) < top - limit || Math.min(v, n) > bottom + limit) continue;
      for (let j = 1; j < trail.length; j++)
        if (nearSegment(trail[j - 1][0], trail[j - 1][1], trail[j][0], trail[j][1], u, v, m, n, limit)) return true;
    }
    return false;
  };
  // 部分消しは、標準で画面の半径8pxの円が通った所だけ。拡大するほど細かく消せる。
  const part = (s) => {
    const limit = reachOf() / scale + s.w / 2;
    return hit(s, limit) ? cutStroke(s, trail, limit) : [s];
  };
  const items = erasePart ? page.items.flatMap((s) => s.id ? [s] : part(s)) : page.items.filter((s) => s.id || !hit(s));
  if (items.length === page.items.length && items.every((s, i) => s === page.items[i])) return;
  // 何も消さない接触では、取り消しの回数とやり直しを変えない。
  if (!erased) checkpoint();
  erased = true;
  page.items = items;
  draw();
}
// 開始だけ届かなかったときの補助。iPadのSafariは、開始を渡していない接触が動くと、
// 直前に pointerover を buttons 1 で送る。まだ開始を見ていない接触の時だけ、
// 最初の実測点から書く。浮いているペンの over は buttons 0 なので始めない。
let penEntry=null, seenPen=null;
function forgetEntry(){ penEntry=null; }
// 道具の上などで始まった接触と、書き終えた接触の続きは、新しい画にしない。
window.addEventListener("pointerdown",e=>{
  // 指の接触がペンの over と最初の move の間に入っても、復帰の手掛かりを残す。
  if(e.pointerType==="pen"){ forgetEntry(); seenPen=e.pointerId; }
},true);
// まとめて届いた移動の代表座標は末端なので、開始判定には最初の接触点を使う。
// ホバーや別ペン、開始前の点は筆跡に含めない。
function resumePen(e,batch){
  const entry=penEntry;
  forgetEntry();
  if(tool!=="pen" || e.buttons!==1 || !desk.contains(e.target) || $("editor").inert || !ready)return;
  // Touchの開始だけ届いた画には、近いPointerの移動をつなぐ。
  const stylus=active==="stylus" && stroke && contact?.pen===null && contact.touch!==null;
  if(!stylus && (entry?.id!==e.pointerId || entry.version!==version))return;
  if(stylus && (e.timeStamp<lastSampleTime || e.timeStamp-lastSampleTime>80))return;
  const first=batch?.length ? batch.find(p=>p.pointerType==="pen" && p.pointerId===e.pointerId &&
    (!stylus || p.timeStamp>=lastSampleTime) && p.timeStamp<=e.timeStamp && p.buttons===1) : e;
  if(!first)return;
  if(stylus && !(Math.hypot(first.clientX-(contact.lastX ?? contact.clientX),
      first.clientY-(contact.lastY ?? contact.clientY))<=24*unit))return;
  const [u,v]=point(first);
  if(!(u>=0 && u<=W && v>=0 && v<=H))return;
  seenPen=e.pointerId;
  if(stylus)contact.pen=active=e.pointerId;
  else down(first);
  return first;
}
function move(e) {
  let samples,first;
  if(e.pointerType==="pen" && e.type==="pointermove" &&
      (penEntry || (active==="stylus" && contact?.pen===null))){
    samples=e.getCoalescedEvents?.();
    first=resumePen(e,samples);
  }
  if (fingers.has(e.pointerId)) {
    if (tap) {
      const [u, v] = pos(e);
      if (Math.hypot(u - tap.pos[0], v - tap.pos[1]) < 6) return;
      tap = null;
    }
    if (columnDrag?.id===e.pointerId && fingers.size===1) {
      const here = pos(e), {last,trail} = columnDrag;
      columnDrag.last = here;
      trail.push([e.timeStamp,here[1]]);
      while (trail.length>2 && e.timeStamp-trail[0][0]>90) trail.shift();
      fingers.set(e.pointerId,here);
      scrollColumn(here[0]-last[0],here[1]-last[1]);
      return;
    }
    if (swipe?.id === e.pointerId && moveSwipe(e)) return;
    const ids = movingPair(fingers, e.pointerId);
    const [a, b, d] = pinch(fingers, ids);
    const next = pos(e);
    recentTouch.set(next, movement);
    fingers.set(e.pointerId, next);
    const [u, v, l] = pinch(fingers, ids);
    if (!ready) {
      if (d && pendingZoom) {
        const z = pendingZoom, old = z.scale;
        z.scale = Math.min(6, Math.max(1, old*l/d));
        z.x = u-(a-z.x)*z.scale/old;
        z.y = v-(b-z.y)*z.scale/old;
      }
      return;
    }
    const old = zoom;
    if (d) zoom = Math.min(6, Math.max(1, (zoom * l) / d));
    x = u - ((a - x) * zoom) / old;
    y = v - ((b - y) * zoom) / old;
    layout();
    return;
  }
  if (active !== e.pointerId &&
      !(stroke && e.pointerId === "stylus" && contact?.touch != null)) return;
  if (
    e.pointerType === "pen" &&
    e.buttons === 0 &&
    !e.pressure &&
    e.type === "pointermove"
  )
    return;
  if (textTap) {
    const p = point(e);
    if (Math.hypot(p[0] - start[0], p[1] - start[1]) * scale < 8) return;
    // 文字の上から引いた時は、動かす。
    const { item } = textTap;
    textTap = item && !item.locked ? null : {};
    if (textTap) return;
    setGroup([item]);
    anchor = null;
    snapping = snapEnabled ? snapTargets(group, false) : null;
    delta = [0, 0];
    dragPosition = pos(e);
    repaintInk();
  }
  if (loop || delta) {
    const p = point(e);
    dragPosition = pos(e);
    if (loop) {
      if (
        holdTimer &&
        Math.hypot(p[0] - start[0], p[1] - start[1]) * scale >= 6
      )
        stopHold();
      const last = loop.at(-1);
      if (Math.hypot(last[0] - p[0], last[1] - p[1]) * scale < 2) return;
      if (rectangle.checked) loop[1] = p;
      else loop.push(p);
    } else if (nodeDrag) nodeDrag.pts = movedNodes(p) || group.lines[0].pts;
    else if (spin) spinTo(p);
    else delta = transformAt(p);
    // 座標は全て受け取り、枠の再描画だけを画面の更新に合わせる。
    if (!outlineFrame) outlineFrame = requestAnimationFrame(outline);
    return;
  }
  if (tool === "erase") {
    lastSampleTime = e.timeStamp;
    const batch = e.getCoalescedEvents?.().filter((s) => s.pointerId === e.pointerId);
    return erase((batch?.length ? batch : [e]).map((s) => point(s)));
  }
  if (!stroke) return;
  if (snapped) {
    resizeSnap(point(e));
    return;
  }
  // The dispatched event summarizes the same samples and can be rounded.
  const n = stroke.pts.length;
  const batch = samples ?? e.getCoalescedEvents?.();
  const rect = sampleRect(e);
  if (batch?.length) {
    for(let i=first ? batch.indexOf(first) : 0;i<batch.length;i++){
      const sample=batch[i];
      if(first && (sample.pointerId!==e.pointerId || sample.pointerType!=="pen" ||
          sample.buttons!==1 || sample.timeStamp>e.timeStamp))continue;
      append(sample,false,rect);
    }
  } else append(e, false, rect);
  if (stroke.pts.length !== n) {
    // どのペンでも、着けたまま止めると整う。
    watchShape(stroke);
    writer.progress(page,index);
    if (!raf) raf = requestAnimationFrame(paint);
  }
}
// 同じ画面更新内のペン入力に限り、位置を共有する。長押しや時刻逆転では再取得。
function sampleRect(e) {
  if (!contact || !e.timeStamp) return boxOf(desk);
  if (!contact.rect || e.timeStamp<contact.rectTime || e.timeStamp-contact.rectTime>=16) {
    contact.rect = boxOf(desk);
    contact.rectTime = e.timeStamp;
  }
  return contact.rect;
}
let lastSampleTime = 0;
// 往復では同じ場所を逆方向にも通る。保留点→今回の点に沿って
// 既に進んだ区間があれば、遅れて届いた往路とも解釈できる。
// 同じ場所を三度通ると、直近の復路に加えその前の往路も照合する必要がある。
// 探索は異なる系列の時だけ。通常の一系列では履歴を走査しない。
const reverseLimit=96;
function followsEarlierPass(pts, from, to, start, radius) {
  let walked=0, ahead=-Infinity;
  const limit=1.5*Math.hypot(to[0]-from[0],to[1]-from[1])+radius;
  for (let i=start; i>=Math.max(1,pts.length-2*reverseLimit); i--) {
    const a=pts[i-1], b=pts[i], dx=b[0]-a[0], dy=b[1]-a[1];
    const length2=dx*dx+dy*dy;
    if (!length2) continue;
    const near = p => {
      const x=p[0]-a[0], y=p[1]-a[1];
      const t=Math.max(0,Math.min(1,(x*dx+y*dy)/length2));
      return (x-t*dx)**2+(y-t*dy)**2<radius*radius ? t : -1;
    };
    const t=near(from), u=near(to);
    const length=Math.sqrt(length2);
    if (u>=0) ahead=walked+(1-u)*length;
    const delta=walked+(1-t)*length-ahead;
    if (t>=0 && delta>0 && delta<=limit) return true;
    walked+=length;
  }
  return false;
}
function append(e, end = false, rect) {
  if (e.timeStamp && e.timeStamp < lastSampleTime) return;
  const q = point(e, rect),
    last = stroke.pts.at(-1);
  if (!Number.isFinite(q[0] + q[1])) return;
  const gap = Math.hypot(q[0] - last[0], q[1] - last[1]) * scale;
  const pending = contact?.reverse;
  // 別系列が同じ末端に静止した時は、戻った区間も最初の到着時刻も保つ。
  // 再通知だけで終了を受け付ける時間を延ばさない。
  if (!end && pending && pending.id===e.pointerId && e.timeStamp>=pending.time &&
      Math.hypot(q[0]-pending.point[0],q[1]-pending.point[1])*scale<.12) return;
  if (contact) contact.reverse = null;
  if (gap < (end ? 0.001 : 0.12))
    return;
  if (contact && contact.source !== e.pointerId) {
    // 別系統が少し遅れて同じ区間を別の刻みで送る。長い一画でも照合量は一定。
    // 片側が止まってからの折り返しは残す。
    const pts = stroke.pts;
    const radius = 0.65 / scale;
    let back = 0;
    const continuation = pending && pending.id===e.pointerId && e.timeStamp>=pending.time;
    // 同じ系列の同じ末端で離した場合。移動と終了が同時刻なら、
    // 重なりを3点以上たどり、その間に時刻も進んだ場合だけ採用する。
    // 遅れた終了点だけが先端に飛んで直線を作るのも防ぐ。
    if (end && continuation && pending.repeat &&
        Math.hypot(q[0]-pending.point[0],q[1]-pending.point[1])<radius) {
      const elapsed = e.timeStamp - pending.time;
      if (elapsed <= 40 && (elapsed > 0 ||
          (pending.repeat.length >= 2 && pending.time > pending.firstTime))) {
        pts.push(...pending.repeat, pending.point);
        lastSampleTime = e.timeStamp;
        paths.delete(stroke);
      }
      return;
    }
    if (e.timeStamp - lastSampleTime <= 40) {
      for (let i = pts.length - 1; i >= Math.max(1, pts.length - reverseLimit); i--) {
        const a = pts[i-1], b = pts[i];
        const dx = b[0]-a[0], dy = b[1]-a[1];
        const u = q[0]-a[0], v = q[1]-a[1];
        const t = (u*dx+v*dy)/(dx*dx+dy*dy);

        const f = Math.max(0, Math.min(1,t));
        const length = Math.sqrt(dx*dx+dy*dy)*scale;
        if (!(i === pts.length-1 && t > 1) && (u-f*dx)**2 + (v-f*dy)**2 < radius*radius) {
          // 一点だけでは遅延と区別できない。別系列が続けて線を逆に
          // たどった時だけ、保留していた最初の戻りも同じ画に含める。
          back += (1-f)*length;
          let repeat;
          // 保留点の線分から隣の線分へ戻り、角の前後に実測点がある。
          // 先端から保留点までの経路が直線距離より大幅に長いと、
          // 回り込んだ後の対辺の再通知でも斜めに結んでしまう。
          const acrossCorner=continuation && pending.segment===i+1 &&
            pending.back<=1.5*pending.gap+.65 && f>0 && f<1 &&
            pending.fraction<.5 && gap>.65;
          if (continuation &&
              back > pending.back + 0.65 &&
              // 交差する古い枝に飛ぶと線に沿った距離だけが急増する。
              (acrossCorner || back - pending.back <= 0.65 + 1.5*scale*Math.hypot(q[0]-pending.point[0],q[1]-pending.point[1])) &&
              // 頂点を経由すると、先端からの直線距離が増えない場合もある。
              (acrossCorner || (pending.vertex && i===pending.vertex) ||
               (gap > pending.gap + 0.65 &&
                (q[0]-pending.point[0])*(pending.point[0]-last[0]) +
                (q[1]-pending.point[1])*(pending.point[1]-last[1]) > 0))) {
            if (!followsEarlierPass(pts,pending.point,q,i,radius)) {
              if (pending.repeat) pts.push(...pending.repeat);
              pts.push(pending.point);
              break;
            }
            // 往路の再通知と三度目の通過は重なる間は判別不能。
            // 元の系列が再開すれば破棄し、先へ抜けた時だけ採用する。
            repeat=pending.repeat || [];
            if (repeat.length<reverseLimit) repeat.push(pending.point);
          }
          if (!end && back > 0.65 && e.timeStamp >= lastSampleTime)
            contact.reverse = {id:e.pointerId, time:e.timeStamp, point:q, gap, back, repeat, segment:i, fraction:f,
              firstTime:repeat ? pending.firstTime : e.timeStamp,
              vertex:u*u+v*v<radius*radius ? i-1 : 0};
          return;
        }
        back += length;
      }
    }
    if (continuation && pending.repeat && pts.at(-1)===last && e.timeStamp-pending.time<=40) {
      const p=pending.point, a=pending.repeat.at(-1);
      const dx=p[0]-a[0], dy=p[1]-a[1], u=q[0]-p[0], v=q[1]-p[1];
      if (u*dx+v*dy > .8*Math.hypot(u,v)*Math.hypot(dx,dy) && gap>pending.gap+.65)
        pts.push(...pending.repeat,p);
    }
  }
  if (end) {
    // Suppress a tiny backwards snap when pointerup has rounded coordinates.
    const prev = stroke.pts.at(-2);
    if (
      prev &&
      gap < 0.65 &&
      (last[0] - prev[0]) * (q[0] - last[0]) +
        (last[1] - prev[1]) * (q[1] - last[1]) <
        0
    )
      return;
    q[2] = stroke.pts.at(-1)[2];
  }
  if (contact) {
    contact.source = e.pointerId;
    contact.lastX = e.clientX;
    contact.lastY = e.clientY;
  }
  if (e.timeStamp) lastSampleTime = e.timeStamp;
  if (whole && stroke.grid) {
    const grid = gridSize(e);
    if (grid !== stroke.grid) {
      stroke.grid = grid;
      liveCache = {};
    }
  }
  paths.delete(stroke);
  stroke.pts.push(q);
  trimLanding(e.timeStamp);
}
// 均一のペンで、書き始めの160点・1秒までだけ折れを探す。元の点は残し、描く時だけ外す。
let landingTimes = null, landingSeen = 0, landingShow = false;
function trimLanding(time) {
  if (!landingTimes) return;
  const pts = stroke.pts;
  landingTimes[pts.length - 1] = time;
  const lead = landing(pts, stroke.w, 1 / scale, landingTimes);
  if (lead) {
    stroke.lead = lead;
    liveCache = {};
  }
  if (lead || pts.length > 160 || time - landingTimes[0] > 1000) landingTimes = null;
}
// 図形の道具で描いた一画を、見分けられた時だけ整えた形に替える。取り消すと、まず描いたままの線に戻る。
let shapeTimer, shapeAnchor, snapped, originalSnap;
function watchShape(line) {
  const last = line.pts.at(-1);
  if (shapeAnchor && Math.hypot(last[0]-shapeAnchor[0], last[1]-shapeAnchor[1])*scale < 4) return;
  clearTimeout(shapeTimer);
  shapeAnchor = last;
  shapeTimer = setTimeout(() => {
    if (line !== stroke || active === null) return;
    // ペンでは、字の短い画の終わりで手が止まっただけの時に、形を変えない。
    if (tool !== "shape" && [0, 1].every((i) => (Math.max(...line.pts.map((p) => p[i])) - Math.min(...line.pts.map((p) => p[i]))) * scale < 40)) return;
    const shape = tidyShape(line.pts, line.w, 1 / scale);
    if (!shape) return;
    originalSnap = shape;
    snapped = { pts: shape.pts, marker: !!line.marker, fixed: true, w: line.w, c: line.c };
    if (!raf) raf = requestAnimationFrame(paint);
  }, 500);
}
// 直線と弧は書き始め、それ以外は中心を保って大きさを変える。元の手描きは取消用に保持。
function resizeSnap(p) {
  const {kind, pts} = originalSnap;
  if (Math.hypot(p[0]-shapeAnchor[0],p[1]-shapeAnchor[1])*scale < 4) snapped.pts = pts;
  else if (kind === "line") snapped.pts = straightened([pts[0], [p[0],p[1],1]]);
  else if (kind === "arc") {
    // 弧は書き始めを止めたまま、終わりを手に付いて動かす。
    const [[a,b]] = pts, end = pts.at(-1), c = end[0]-a, d = end[1]-b, e = c+p[0]-shapeAnchor[0], f = d+p[1]-shapeAnchor[1], long = c*c+d*d;
    const m = (e*c+f*d)/long, n = (f*c-e*d)/long;
    snapped.pts = pts.map(([u,v])=>[a+(u-a)*m-(v-b)*n, b+(u-a)*n+(v-b)*m, 1]);
  }
  else {
    const [u,v] = [0,1].map(j => pts.reduce((sum,q) => sum+q[j],0)/pts.length);
    const ratio = Math.max(.1, Math.min(6, Math.hypot(p[0]-u,p[1]-v) / Math.max(1,Math.hypot(shapeAnchor[0]-u,shapeAnchor[1]-v))));
    snapped.pts = pts.map(([a,b])=>[u+(a-u)*ratio,v+(b-v)*ratio,1]);
  }
  if (!raf) raf = requestAnimationFrame(paint);
}
function tidy(drawn, found) {
  if (!found || page.items.at(-1) !== drawn) return;
  checkpoint();
  page.items = [...page.items.slice(0, -1), { pts: found.pts, marker: !!drawn.marker, fixed: true, w: drawn.w, c: drawn.c }];
  draw();
  savePage();
}
function finish(e) {
  if (active === null) return;
  stopHold();
  active = null;
  ring.hidden = true;
  lifted = performance.now();
  if (loop || delta) { contact = null; return endLoop(e); }
  if (textTap) {
    const { at } = textTap;
    textTap = contact = null;
    if (e && at) tapText(at);
    return;
  }
  if (stroke) {
    clearTimeout(shapeTimer);
    const shape = snapped;
    shapeAnchor = snapped = originalSnap = null;
    if (e && !shape) append(e, true, sampleRect(e));
    cancelAnimationFrame(raf);
    raf = 0;
    const done = stroke;
    // 最終点が追加された場合も、確定済みの区間は再利用する。
    const groups = curves(done);
    liveCache = null;
    stroke = null;
    clear(preview);
    begin(ctx);
    render(ctx, done, groups);
    ctx.restore();
    if (changed) writer.lift(page,index);
    if (e && shape) tidy(done, shape);
  } else if (changed) writer.touch(300, page);
  contact = null;
  changed = false;
  // 何も消していない時と、途中で中断した時は、消しゴムのまま。
  if (e && tool === "erase" && erased && autoReturn) {
    erased = false;
    choose(beforeErase);
  }
  showSteps();
}
// Window listeners also receive events when WebKit releases capture early.
function release(e) {
  if(e.pointerType==="pen"){
    forgetEntry();
    if(e.type==="pointerup" && e.pointerId===seenPen)seenPen=null;
  }
  if (fingers.delete(e.pointerId)) {
    stopHold();
    if (columnDrag?.id===e.pointerId) {
      if (tap) columnDrag = null;
      else endColumn(e);
    }
    if (swipe?.id === e.pointerId) endSwipe(e);
    if (continuous() && !fingers.size && !glide && !columnDrag) placeColumn();
    if (e.type === "pointercancel") hideEdit();
    const candidate = tap;
    tap = null;
    if (
      candidate?.id === e.pointerId &&
      e.type === "pointerup" &&
      ready &&
      page === candidate.page &&
      !$("editor").inert
    ) {
      const [u, v] = pos(e);
      if (Math.hypot(u - candidate.pos[0], v - candidate.pos[1]) < 6) {
        const at = point(e);
        const hit = candidate.image;
        if (hit !== imageAt(at)) return;
        const mark = markAt(at);
        if (mark) return void follow(mark.link);
        region = null;
        if (tool === "text") {
          if (!group) return tapText(at);
          setGroup();
          return outline();
        }
        if (!hit) followPDF(at);
        // ロック中は選択枠を作らず、解除だけをタップ位置に出す。
        if (hit?.locked) {
          setGroup();
          showUnlock(hit, at);
        } else {
          setGroup(hit ? [hit] : []);
          showEdit();
        }
        outline();
      }
    }
    return;
  }
  if (active === "stylus" && e.pointerId === contact?.pen && e.type === "pointerup" && tool === "lasso") return finish(e);
  if (active !== e.pointerId || (contact && e.timeStamp < contact.timeStamp)) return;
  if (contact && stroke && e.timeStamp < lastSampleTime) return;
  if (e.type === "pointercancel" && contact?.touch != null) {
    contact.reverse = null;
    active = "stylus";
    return;
  }
  finish(e.type === "pointerup" ? e : null);
}
// Safari may deliver Pencil samples only in TouchEvents. Never record both streams.
function touches(e) {
  if (e.cancelable && e.type === "touchstart") e.preventDefault();
  if (e.currentTarget !== desk) return;
  for (const t of e.changedTouches) {
    if (t.touchType !== "stylus") continue;
    if (e.type === "touchstart") forgetEntry();
    const sample = {
      pointerType: "pen",
      pointerId: "stylus",
      clientX: t.clientX,
      clientY: t.clientY,
      pressure: t.force,
      timeStamp: e.timeStamp,
    };
    if (contact && e.timeStamp < contact.timeStamp && !(e.type === "touchstart" && sameStart(sample))) continue;
    if (e.type === "touchstart") {
      if (active !== "stylus" && contact?.touch === null && sameStart(sample)) {
        contact.touch = t.identifier;
      } else {
        down(sample);
        if (active === "stylus" && contact) contact.touch = t.identifier;
      }
      continue;
    }
    // Touch開始が欠けた時は直前のペン位置と時刻を使う。キャンセル済みの系列は拾い直さない。
    if (e.type === "touchmove" && contact?.touch === null && stroke &&
        tool === "pen" && !contact.cancelledTouch &&
        e.timeStamp >= lastSampleTime && e.timeStamp - lastSampleTime <= 80 &&
        Math.hypot(t.clientX-(contact.lastX ?? contact.clientX),
          t.clientY-(contact.lastY ?? contact.clientY)) <= 24 * unit)
      contact.touch = t.identifier;
    if (!contact || contact.touch !== t.identifier) continue;
    if (stroke && e.timeStamp < lastSampleTime) continue;
    if (e.type === "touchmove") {
      if (!stroke && tool === "lasso") active = "stylus";
      move(sample);
    } else if (e.type === "touchcancel" && active === contact.pen) {
      contact.touch = null;
      contact.cancelledTouch = true;
      contact.reverse = null;
    } else finish(e.type === "touchend" ? sample : null);
  }
}
// 書き始めだけは、Safariの操作（移動・拡大・選択）を止める登録にする。
// 第8版で書き始めも返事のいらない登録にすると、iPad9で抜けが大幅に増えた。戻さない。
// 動きと終わりは、返事のいらない登録（passive）にする。返事を待つ「動き」が画面の処理中に
// まとめられると、古いSafariは返事をなくし、約1秒触れずにいるまで次の接触を一切渡さなくなる（WebKit 306598）。
// 面が2つでも登録と処理は同じ。使っていない側に届いた分は、操作だけ止めて捨てる。
function wireDesk(el) {
  el.addEventListener("touchstart", touches, { passive: false });
  for (const event of ["touchmove", "touchend", "touchcancel"]) el.addEventListener(event, touches, { passive: true });
  el.addEventListener("pointerover",e=>{
    if(e.pointerType!=="pen")return;
    penEntry=null;
    if(e.buttons!==1 || e.pointerId===seenPen)return;
    if(ready && tool==="pen" && !$("editor").inert)penEntry={id:e.pointerId,version};
    else seenPen=e.pointerId;
  });
  el.addEventListener("pointerout",e=>{
    if(e.pointerType==="pen")forgetEntry();
  },{passive:true});
  el.onpointerdown = (e) => {
    if (el !== desk) return void (e.cancelable && e.preventDefault());
    if (e.cancelable) e.preventDefault();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
    if (e.pointerType === "pen" && active === "stylus" &&
        contact?.pen === null && sameStart(e)) {
      contact.pen = active = e.pointerId;
      return;
    }
    down(e);
  };
  el.onlostpointercapture = (e) => {
    if (!e.buttons && e.pointerType !== "pen") release(e);
  };
  el.oncontextmenu = (e) => e.preventDefault();
}
wireDesk(desk);
for (const [event, handler] of [["pointermove", move], ["pointerup", release], ["pointercancel", release]])
  window.addEventListener(event, handler, { passive: true });
function resetInput() {
  forgetEntry();
  hideEdit();
  tap = null;
  dropSwipe();
  stopColumn();
  fingers.clear();
  finish();
  for (const w of dirtyWriters()) w.flush();
}
window.addEventListener("blur", resetInput);
window.addEventListener("pagehide", resetInput);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    resetInput();
    // 裏に回ると、保存の途中で止められることがある。済むまでの控えを置く。
    keepSpare();
    // 裏にいる間は、用意した絵を抱えない。戻ったら用意し直す。
    stopAhead();
    dropPictures();
    dropSmalls();
  } else {
    planAhead();
    // 裏にいる間に接続が切れていたら、書き始める前に開き直す。失敗したままの保存もやり直す。
    if (database) steadyLink().then(() => dirtyWriters().length && retrySave(), () => {});
  }
});
window.addEventListener("pagehide", keepSpare);
const readFile = (id) => db("files", id);
function exportOptions() {
  return {
    preview: true,
    openPDF: pdf,
    openBook: (b, read) => bookPDF(b, true, null, read),
    progress(i, count, n, total) {
      notice.textContent = `${i} / ${count} 冊目　${n} / ${total} ページを準備中…`;
    },
  };
}
const filename = (title) =>
  title.replace(/[\\/:*?"<>|]/g, "_").trim() || "Note";
async function exportCurrent(asPDF) {
  finish();
  busy("編集中のノートをまとめています…");
  try {
    const snapshot = structuredClone(book);
    const options = { ...exportOptions(), current: doc };
    const name = filename(snapshot.title);
    if (asPDF) {
      const { portablePDF } = await import("./portable.js?v=ink51");
      const file = await portablePDF(snapshot, readFile, {
        ...options,
        onPage: (n, total) => options.progress(1, 1, n, total),
      });
      await savePDF(file, name + ".pdf");
    } else {
      // 自動保存を待てない場合にも、直前の保存版との誤照合を防ぐ。
      const unsaved = writer.dirty;
      if (unsaved) {
        snapshot.revision = uid();
        snapshot.time = Date.now();
      }
      const { packOne } = await backup();
      const { file, noPreview, noTrash } = await packOne(snapshot, readFile, options);
      offerBackup(file, name + ".zip", "1冊のZIPをダウンロード");
      notice.textContent =
        (unsaved
          ? "書き出し開始時に端末への保存が完了していなかったため、編集中の内容を別の版として収録しました。端末の保存状態も確認してください。\n"
          : "") +
        (noTrash.length ? "ゴミ箱のページは収録できませんでした。\n" : "") +
        (noPreview.length
          ? "閲覧用PDFとSVGは作れませんでした。編集データと添付を保存します。"
          : "閲覧用PDF、筆跡のSVG、編集データと添付を含みます。") +
        "暗号化されていないので保存先にご注意ください。";
    }
  } catch {
    notice.textContent =
      "書き出せませんでした。ノートを閉じずに空き容量と添付ファイルを確認してください。";
  } finally {
    $("closeNotice").disabled = false;
  }
}
// 「2-4・7」のように、続いた番号をまとめる。
function pageRanges(list) {
  const parts = [];
  for (const i of list) {
    const last = parts.at(-1);
    if (last?.[1] === i - 1) last[1] = i;
    else parts.push([i, i]);
  }
  return parts.map(([a, b]) => (a === b ? a + 1 : a + 1 + "-" + (b + 1))).join("・");
}
// 選んだページだけを、1つのPDFか、1ページ1枚の画像にする。ほかのページの中身は渡さない。
async function exportPages(list, images) {
  finish();
  busy(list.length + "ページをまとめています…");
  try {
    const snapshot = structuredClone({ ...book, pages: list.map((i) => book.pages[i]) });
    const options = { ...exportOptions(), current: doc,
      onPage: (n, total) => (notice.textContent = n + " / " + total + " ページを準備中…") };
    const { portablePDF, portableImages } = await import("./portable.js?v=ink51");
    const title = filename(snapshot.title), ranges = pageRanges(list);
    const name = title + "（" + (ranges.length > 24 ? list.length + "ページ分" : ranges + "ページ") + "）";
    if (!images) return await savePDF(await portablePDF(snapshot, readFile, options), name + ".pdf");
    const blobs = await portableImages(snapshot, readFile, options);
    const files = blobs.map((blob, i) =>
      new File([blob], title + "_" + String(list[i] + 1).padStart(3, "0") + ".jpg", { type: "image/jpeg" }));
    await saveFiles(files, "画像", async () => {
      if (files.length === 1) return [files[0], files[0].name];
      const { entry, zip } = await import("./zip.js?v=zipfix2");
      return [zip(await Promise.all(files.map((file, i) => entry("page-" + String(list[i] + 1).padStart(3, "0") + ".jpg", file)))), name + ".zip"];
    });
  } catch {
    notice.textContent = "書き出せませんでした。ノートを閉じずに空き容量と添付ファイルを確認してください。";
  } finally {
    $("closeNotice").disabled = false;
  }
}
// たまに使う物は、右上の「⋯」にまとめる。書いている途中の接触があれば開かない。
$("keep").onclick = () => present($("keepMenu"));
closeOutside($("keepMenu"));
// 中のボタンを押したら閉じてから、それぞれの仕事を始める。
$("keepMenu").addEventListener("click", (e) => { if (e.target.closest("button,a")) $("keepMenu").close(); }, true);
const more = button("actions", "ellipsis", "その他", () => {
  if (active !== null) return;
  outOf("all");
  present($("moreMenu"));
});
// 書き出すのは、ノート全部か、今開いているページだけか。開くたびに「全部」に戻す。ZIPの控えは、いつもノート全部。
let outRange = "all";
const outButtons = document.querySelectorAll("button[data-range]");
function outOf(range) {
  outRange = range;
  for (const b of outButtons) b.setAttribute("aria-pressed", String(b.dataset.range === range));
}
for (const b of outButtons) b.onclick = () => outOf(b.dataset.range);
more.id = "more";
more.setAttribute("aria-haspopup", "dialog");
closeOutside($("moreMenu"));
for (const [icon, title, label, work] of [["file-text", "PDFで書き出す", "PDFにする", () => outRange === "all" ? exportCurrent(true) : exportPages([index], false)],
  ["image", "画像で書き出す", "画像にする", () => exportPages(outRange === "all" ? book.pages.map((_, i) => i) : [index], true)],
  ["archive", "編集用バックアップ", "このノートをZIPに保存", () => exportCurrent(false)]])
  button(label.includes("ZIP") ? "keepOne" : "exports", icon, title, () => {
    $("moreMenu").close();
    return work();
  }).append(label);
// ページ一覧を、選べる状態で開く。
$("outSome").onclick = async () => {
  $("moreMenu").close();
  await $("overview").onclick();
  if ($("overviewDialog").open && $("organize").getAttribute("aria-pressed") !== "true") $("organize").click();
};
const progress = $("progress");
progress.oncancel = (e) => {
  if ($("closeNotice").disabled) e.preventDefault();
};
const notice = $("notice");
let exportLink = $("exportLink");
function offerBackup(file, name, label) {
  // Never reuse a link that pointed at an earlier backup.
  const link = document.createElement("a");
  link.id = "exportLink";
  link.download = name;
  link.href = URL.createObjectURL(file);
  link.textContent = label;
  exportLink.replaceWith(link);
  exportLink = link;
}
function savePDF(blob, name) {
  const file = new File([blob], name, { type: "application/pdf" });
  return saveFiles([file], "PDF", () => [file, name]);
}
// 共有できない時は1つのファイルにして渡す。画像が2枚以上なら ZIP にまとめる。
async function saveFiles(files, kind, bundle) {
  const data = { files };
  async function download() {
    const [file, name] = await bundle();
    // Avoid replacing the editor with a browser PDF viewer.
    offerBackup(
      file.slice(0, file.size, "application/octet-stream"),
      name,
      kind + "をダウンロード",
    );
    notice.textContent = "保存先を確認してください。";
    exportLink.onclick = () =>
      window.setTimeout(() => {
        if (progress.open) progress.close();
      }, 0);
  }
  let supported = false;
  try {
    supported = navigator.share && navigator.canShare?.(data);
  } catch {
    /* Browser file sharing unavailable. */
  }
  if (!supported) return download();
  const share = async () => {
    $("closeNotice").disabled = true;
    exportLink.hidden = true;
    try {
      await navigator.share(data);
      progress.close();
    } catch (err) {
      if (err.name === "AbortError") progress.close();
      else await download().catch(() => {
        notice.textContent = "書き出せませんでした。空き容量を確認してください。";
      });
    } finally {
      $("closeNotice").disabled = false;
    }
  };
  if (navigator.userActivation?.isActive) return share();
  // Preparing a large PDF can outlast the gesture. Request a fresh tap.
  const button = document.createElement("button");
  button.id = "exportLink";
  button.textContent = kind + "を保存";
  button.onclick = share;
  exportLink.replaceWith(button);
  exportLink = button;
  notice.textContent = kind === "PDF" ? "共有画面で「ファイルに保存」を選んでください。"
    : "共有画面で「画像を保存」か「ファイルに保存」を選んでください。";
}
function busy(message) {
  notice.textContent = message;
  exportLink.hidden = true;
  $("closeNotice").disabled = true;
  present(progress);
}
$("closeNotice").onclick = () => progress.close();
progress.onclose = () => {
  if (!progress.open && exportLink.tagName === "BUTTON")
    exportLink.onclick = null;
  if (!progress.open && exportLink.hasAttribute("href")) {
    const url = exportLink.getAttribute("href");
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    exportLink.removeAttribute("href");
  }
};
// 今の設定。一度も変えていない物は入らない。
function settingsNow() {
  const now = {};
  try {
    for (const key of roaming.keys()) {
      const value = localStorage.getItem(key);
      if (value !== null) now[key] = value;
    }
  } catch {}
  return now;
}
// ZIPの設定をこの端末に入れ、開き直さずに反映する。中身が正しいかは、それぞれの読み込みが確かめる。
// 何も設定していない端末にはそのまま入れ、設定がある端末では替えてよいかを聞く。
function bringSettings(settings) {
  const now = settingsNow(), come = Object.entries(settings || {}).filter(([key, value]) => roaming.has(key) && now[key] !== value);
  if (!come.length) return false;
  if (Object.keys(now).length && !confirm(
    "ZIPには、ペンの登録や画面の色などの設定も入っています。この端末の設定を、ZIPの設定に替えますか？ノートは変わりません。")) return false;
  try { for (const [key, value] of come) localStorage.setItem(key, value); } catch { return false; }
  for (const [key] of come) roaming.get(key)();
  showKit();
  return true;
}
$("backupAll").onclick = async () => {
  busy("全ノートをまとめています…");
  try {
    const books = await db("books");
    if (!books.length) {
      notice.textContent = "保存するノートがありません。";
      return;
    }
    const { packAvailable } = await backup();
    const { file, count, pages, skipped, noPreview, noTrash } = await packAvailable(
      books,
      readFile,
      {
        ...exportOptions(),
        load: (key) => db("books", key),
        settings: settingsNow(),
      },
    );
    const warning = skipped.length
      ? `全${books.length}冊のうち${skipped.length}冊は含まれません。除外したノート：${skipped.join("、")}。元のノートは残っています。前に保存したZIPも残しておいてください。\n`
      : "";
    if (!file) {
      notice.textContent = "ZIPを作れませんでした。" + warning;
      return;
    }
    const partial = skipped.length > 0;
    offerBackup(
      file,
      `hane-${partial ? "PARTIAL-" : ""}${new Date().toISOString().replace(/[:.]/g, "-")}.zip`,
      partial
        ? `一部だけ（${count}冊）のZIPをダウンロード`
        : "全部のノートのZIPをダウンロード",
    );
    notice.textContent =
      warning +
      (noTrash.length ? "ゴミ箱を収録できなかったノート：" + noTrash.join("、") + "。\n" : "") +
      (noPreview.length
        ? "閲覧用PDFとSVGを作れなかったノート：" +
          noPreview.join("、") +
          "。編集データと添付は含まれます。\n"
        : "") +
      `${count}冊・${pages}ページ（${(file.size / 1048576).toFixed(2)} MB）をまとめました。暗号化されていないので保存先にご注意ください。`;
  } catch {
    notice.textContent = "作成できませんでした。空き容量をご確認ください。";
  } finally {
    $("closeNotice").disabled = false;
  }
};
$("restore").onclick = () =>
  pick(".zip,application/zip", async (f) => {
    busy("ファイルを確認しています…");
    let data;
    try {
      data = await (await backup()).unpack(f);
    } catch {
      alert(
        "このZIPは読めませんでした。このアプリで保存したZIPを、開かずにそのまま選んでください。ノートは変わっていません。",
      );
      return;
    } finally {
      progress.close();
    }
    if (data.books.length > 1) {
      const choices = data.books.map((b, i) => {
        const date = b.time
          ? new Date(b.time).toLocaleString("ja-JP")
          : "日時不明";
        return (
          i +
          1 +
          ". " +
          b.title.replace(/（復元コピー）$/, "") +
          " ｜ " +
          b.pages.length +
          "ページ ｜ " +
          date
        );
      });
      const choice = await ask("どのノートを戻しますか", [
        "全部（" + data.books.length + "冊）",
        ...choices,
      ], undefined, null, false, "戻す");
      if (!choice) return;
      // 1冊だけを選んだ時は、設定には触れない。
      if (choice[1]) data = (await backup()).selectCopy(data, choice[1] - 1);
    }
    // ゴミ箱にあったノートも、復元した時は一覧に出す。
    for (const b of data.books) {
      if (b.folder === bin) delete b.folder;
      if (b.stamps === true && !inStampShelf(b.folder)) b.folder = stampShelf;
    }
    // 同じ題名のノートが無ければ、元の題名のまま戻す。端末やアイコンを替えた時に、全部のノートへ「（復元コピー）」が付かない。
    const titles = new Set([...cards.values()].map((v) => v.title));
    for (const b of data.books) {
      const title = b.title.replace(/（復元コピー）$/, "");
      if (!titles.has(title)) b.title = title;
    }
    const count = data.books.length;
    if (
      !confirm(
        count +
          "冊を一覧に足します。今あるノートは、そのまま残ります。同じZIPを2回戻すと、同じノートが2つになります。続けますか？",
      )
    )
      return;
    busy("ノートを戻しています…");
    try {
      const { restore } = await backup();
      await restore(await steadyLink(), data);
    } catch {
      alert(
        "戻せませんでした。端末の空きを確かめてください。今あるノートは変わっていません。",
      );
      return;
    } finally {
      progress.close();
    }
    const brought = bringSettings(data.settings);
    await library();
    alert(count + "冊を戻しました。" + (brought ? "ペンの登録や画面の色などの設定も移しました。" : ""));
  });
finerInput();
// 端末の空きが足りなくなった時に、ノートを勝手に消さないよう頼む。断られても、今までどおり使える。
navigator.storage?.persist?.().catch(() => {});
if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .catch(console.warn);
  // ログイン切れや、学校のWi-Fiの確認などで、見張りが控えのアプリを開いた時だけ、一覧に案内を出す。ノートはそのまま使える。
  navigator.serviceWorker.onmessage = ({ data }) => {
    if (data !== "login" || $("relogin")) return;
    const row = document.createElement("div");
    row.id = "relogin";
    row.className = "rescue";
    row.setAttribute("role", "status");
    row.innerHTML = '<span>サイトの確認が必要です。ノートはこのまま使えます。</span> <a href="./?login" style="padding:11px 4px">確認の画面を開く</a>';
    $("libraryInfo").after(row);
  };
  navigator.serviceWorker.controller?.postMessage("login?");
  if (location.search === "?login") window.history.replaceState(null, "", "./");
}
