// Workerの中では通信を使わない。Service Workerがまだ効かない初回にも送れないよう、通信の入口を外す。
if (typeof WorkerGlobalScope !== "undefined" && globalThis instanceof WorkerGlobalScope)
  for (const name of ["fetch", "XMLHttpRequest", "WebSocket", "WebSocketStream", "WebTransport", "EventSource",
    "RTCPeerConnection", "importScripts", "Worker", "BroadcastChannel", "caches"])
    try { Object.defineProperty(globalThis, name, { value: undefined }); } catch { /* 外せない物は、通信禁止の札とService Workerが止める。 */ }
// 最後に読んだ一覧。裏の処理では、これを見て「前の状態」を残す。
let lastRows = [], allRead = false;
// Keep only summaries in memory while the library is visible.
// 途中で要らなくなったら stop.now を立てる。ノートを開くのを待たせない。
export function summaries(database, stop) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("books");
    const cursor = tx.objectStore("books").openCursor();
    const rows = [];
    let failed = 0;
    cursor.onsuccess = () => {
      const item = cursor.result;
      if (!item) return;
      if (stop?.now) return tx.abort();
      try {
        const b = item.value;
        if (
          typeof b.title !== "string" ||
          !Array.isArray(b.pages) ||
          !b.pages.length ||
          !b.pages.every((p) => Array.isArray(p.items))
        )
          throw Error();
        rows.push({
          id: item.primaryKey,
          title: b.title,
          count: b.pages.length,
          time: b.time || 0,
          revision: b.revision,
          ...(typeof b.folder === "string" && b.folder ? { folder: b.folder } : {}),
          ...(b.stamps === true ? { stamps: true } : {}),
        });
      } catch {
        failed++;
      }
      item.continue();
    };
    tx.oncomplete = () => {
      lastRows = rows.sort((a, b) => b.time - a.time);
      allRead = !failed;
      resolve({ rows, failed });
    };
    tx.onabort = () => reject(tx.error || Error("中止"));
  });
}

// ノートをフォルダに分ける。places は id からフォルダ名へ。空ならフォルダから出す。
// 1つの取引で全部を替える。中身と日付は変えず、開いたままの別の画面が古い分類で上書きしないよう版だけを進める。
export function fileBooks(database, places) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("books", "readwrite"), store = tx.objectStore("books");
    for (const [id, folder] of places) {
      const read = store.get(id);
      read.onsuccess = () => {
        if (!read.result) return tx.abort();
        const next = { ...read.result, folder, revision: crypto.randomUUID() };
        if (!folder) delete next.folder;
        store.put(next, id);
      };
    }
    tx.onabort = () => reject(tx.error || Error("保存失敗"));
    tx.oncomplete = () => resolve();
  });
}

// 一覧から題名だけを変える。書いた日は変えない。
export function nameBook(database, id, title) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("books", "readwrite"), store = tx.objectStore("books"), read = store.get(id);
    read.onsuccess = () => {
      if (!read.result) return tx.abort();
      store.put({ ...read.result, title, revision: crypto.randomUUID() }, id);
    };
    tx.onabort = () => reject(tx.error || Error("保存失敗"));
    tx.oncomplete = () => resolve();
  });
}

// ノートが使う写真とPDFの番号。more は、あとから足したPDF。
function filesOf(b, into) {
  if (b.pdf) into.add(b.pdf);
  for (const m of b.more || []) into.add(m.id);
  for (const p of [...b.pages, ...(b.trash || []).map((t) => t.page)])
    for (const s of p.items) if (s.id) into.add(s.id);
}
// 写したノートを、別の1冊にする。ノートの中のリンクは写しの中を指す。
function renewed(b, id, fresh) {
  const own = (link) => link?.book === id ? { ...link, book: fresh } : link;
  return { ...b, id: fresh, revision: crypto.randomUUID(), pages: b.pages.map((p) => ({ ...p,
    ...(Array.isArray(p.refs) ? { refs: p.refs.map(own) } : {}),
    items: p.items.map((s) => s.link ? { ...s, link: own(s.link) } : s) })) };
}

// ノートのゴミ箱。専用のフォルダ名で表し、保存の形は変えない。前の版ではふつうのフォルダに見える。
export const bin = "ゴミ箱";
// スタンプのノートは、いつもこのフォルダか、その中に入れる。これも専用のフォルダ名で表す。
export const stampShelf = "スタンプ";
export const inStampShelf = (name) => typeof name === "string" && (name === stampShelf || name.startsWith(stampShelf + " › "));
// 外にあるスタンプのノートを入れる。日付も版も変えない。別の画面で開いたままでも、競合の写しを作らせないため。
// その画面の保存で外へ戻っても、次に一覧を開いた時にまた入る。
export function gatherStamps(database, ids) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("books", "readwrite"), store = tx.objectStore("books");
    for (const id of ids) {
      const read = store.get(id);
      read.onsuccess = () => {
        const b = read.result;
        if (b?.stamps === true && b.folder !== bin && !inStampShelf(b.folder)) store.put({ ...b, folder: stampShelf }, id);
      };
    }
    tx.onabort = () => reject(tx.error || Error("保存失敗"));
    tx.oncomplete = () => resolve();
  });
}
// ゴミ箱のノートを完全に消す。list は [id, 版]。見ていた時から変わっていたら、1冊も消さない。
// 写真とPDFは、残るノート（そのゴミ箱のページも）が1か所でも使っていれば残す。
// spared は、ほかのノートの「前の状態」が使っている写真とPDF。読み取れなかった時は null を渡し、1点も消さない。
export function purgeBooks(database, list, spared = []) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction(["books", "files"], "readwrite"), store = tx.objectStore("books");
    const gone = new Map(list), found = new Set(), drop = new Set(), keep = new Set(spared);
    let unclear = !spared, failure;
    const cursor = store.openCursor();
    cursor.onsuccess = () => {
      const item = cursor.result;
      if (item) {
        const b = item.value;
        if (gone.has(item.primaryKey)) {
          if (b.folder !== bin || b.revision !== gone.get(item.primaryKey)) {
            failure = new DOMException("ノートが変更されました", "VersionError");
            return tx.abort();
          }
          found.add(item.primaryKey);
          try { filesOf(b, drop); } catch { unclear = true; }
        } else try { filesOf(b, keep); } catch { unclear = true; }
        return item.continue();
      }
      for (const id of found) store.delete(id);
      // 読み取れないノートがある時は、使っているかもしれない写真を残す。
      if (!unclear) for (const id of drop) if (!keep.has(id)) tx.objectStore("files").delete(id);
    };
    tx.onabort = () => reject(failure || tx.error || Error("削除失敗"));
    tx.oncomplete = () => resolve(found.size);
  });
}

// ノートを写す。写真とPDFは同じものを使い、容量を増やさない。ノートの中のリンクは写しの中を指す。
export function copyBooks(database, ids) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("books", "readwrite"), store = tx.objectStore("books"), made = [];
    for (const id of ids) {
      const read = store.get(id);
      read.onsuccess = () => {
        if (!read.result) return tx.abort();
        const { trash, stamps, ...b } = read.result, fresh = crypto.randomUUID();
        store.add({ ...renewed(b, id, fresh), title: b.title + "のコピー", time: Date.now() + made.length }, fresh);
        made.push(fresh);
      };
    }
    tx.onabort = () => reject(tx.error || Error("保存失敗"));
    tx.oncomplete = () => resolve(made);
  });
}

// スタンプのノートに1ページ足す。無ければ作る。読み出しと書き込みを1つの取引にし、ほかの画面の登録を消さない。
// 作ったばかりのグループには白紙が1枚だけある。最初の1つは、その白紙と入れ替える。
const withStamp = (pages, page) => pages.length === 1 && !pages[0].items.length && !pages[0].num ? [page] : [...pages, page];
// 別のグループへ移す。両方のノートを一度に保存し、片方だけ変わることが無いようにする。
export function moveStamp(database, from, pageId, to, fresh) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("books", "readwrite"), store = tx.objectStore("books"), time = Date.now();
    const a = store.get(from), b = store.get(to);
    b.onsuccess = () => {
      const page = a.result?.pages.find((p) => p.pageId === pageId);
      if (!page || !b.result?.stamps || from === to) return tx.abort();
      const rest = a.result.pages.filter((p) => p !== page), { items, ...sheet } = page;
      store.put({ ...a.result, revision: crypto.randomUUID(), time, pages: rest.length ? rest : [{ ...sheet, pageId: fresh, items: [] }] }, from);
      store.put({ ...b.result, revision: crypto.randomUUID(), time, pages: withStamp(b.result.pages, page) }, to);
    };
    tx.onabort = () => reject(tx.error || Error("保存失敗"));
    tx.oncomplete = () => resolve();
  });
}
export function keepStamp(database, id, page, fresh, title = "スタンプ") {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("books", "readwrite"), store = tx.objectStore("books");
    const stamp = { revision: crypto.randomUUID(), time: Date.now() };
    const create = () => store.add({ id: fresh, title, stamps: true, folder: stampShelf, pages: [page], ...stamp }, fresh);
    if (!id) create();
    else {
      const read = store.get(id);
      read.onsuccess = () => {
        const old = read.result;
        if (!old) return create();
        store.put({ ...old, ...stamp, pages: withStamp(old.pages, page) }, id);
      };
    }
    tx.onabort = () => reject(tx.error || Error("保存失敗"));
    tx.oncomplete = () => resolve();
  });
}

// 別のノートに貼った写しへの戻り先を、元のページに足す。中身と日付は変えず、版だけを進める。
export function addRef(database, id, pageId, ref) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("books", "readwrite"), store = tx.objectStore("books");
    const read = store.get(id);
    read.onsuccess = () => {
      const page = read.result?.pages.find((p) => p.pageId === pageId);
      if (!page) return;
      page.refs = [...(Array.isArray(page.refs) ? page.refs : []), ref];
      store.put({ ...read.result, revision: crypto.randomUUID() }, id);
    };
    tx.onabort = () => reject(tx.error || Error("保存失敗"));
    tx.oncomplete = () => resolve();
  });
}

// Record only identifiers and save generations. Restored copies have new IDs.
export function editions(rows) {
  return rows
    .map(({ id, revision, time, count }) =>
      JSON.stringify([id, revision, time || 0, count]),
    )
    .sort();
}

export function matchesLibrary({ rows, failed }, snapshot) {
  return (
    !failed &&
    rows.length > 0 &&
    Array.isArray(snapshot) &&
    rows.length === snapshot.length &&
    editions(rows).every((value, i) => value === snapshot[i])
  );
}

// Check and write inside the same transaction. A different tab may have saved
// since this editor opened. Keep both versions in that case.
// revision は、これから書く版の名前。late は、返事が届かなかった自分の保存の版（いくつか）。それが入っていても別の画面の変更とは見なさない。
export function commitBook(database, book, attachment, ink, revision = crypto.randomUUID(), late) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction(
      attachment ? ["books", "files"] : "books",
      "readwrite",
    );
    const store = tx.objectStore("books");
    const read = store.get(book.id);
    let stored, error;
    read.onsuccess = () => {
      try {
        if (attachment)
          tx.objectStore("files").add(attachment.blob, attachment.id);
        const old = read.result;
        const conflict =
          old && (old.revision !== book.revision || old.time !== book.time) &&
          !(late && old.revision && late.includes(old.revision));
        // 読み出した版が一致する時だけ、同じ取引内で末尾を置き換える。
        // 不一致・未作成なら書かずに終了し、画面側で全冊の競合判定をやり直す。
        if (ink) {
          const {insert} = ink;
          if (!old || conflict || old.id !== book.id || old.pages.length !== ink.count - (insert ? 1 : 0) ||
              (!ink.changes.length && !insert)) return;
          // 足したページを先に入れる。続く変更の番号は、入れた後の並びで数える。
          if (insert) {
            if (!Number.isInteger(insert.index) || insert.index < 1 || insert.index > old.pages.length ||
                old.pages[insert.index-1].pageId !== insert.after || !insert.page.pageId ||
                !Array.isArray(insert.page.items) || old.pages.some(p=>p.pageId===insert.page.pageId)) return;
            old.pages.splice(insert.index, 0, insert.page);
          }
          for (const {index, pageId, size, start, items, page: whole} of ink.changes) {
            const page = old.pages[index];
            // 消した後などは、そのページだけを丸ごと置き換える。
            if (whole) {
              if (!page || page.pageId !== pageId || whole.pageId !== pageId ||
                  !Array.isArray(whole.items)) return;
              old.pages[index] = whole;
              continue;
            }
            if (!page || page.pageId !== pageId || page.items.length !== size ||
                !Number.isInteger(start) || start < 0 || start > size || !items.length ||
                start + items.length < size) return;
            page.items = page.items.slice(0, start).concat(items);
          }
          book = old;
        }
        const meta = {
          id: conflict ? crypto.randomUUID() : book.id,
          title: conflict ? book.title + "（競合コピー）" : book.title,
          time: Date.now(),
          revision,
        };
        stored = { meta, conflict: !!conflict };
        const record = { ...book, ...meta };
        if (conflict || !old) store.add(record, meta.id);
        else store.put(record, meta.id);
      } catch (e) {
        error = e;
        tx.abort();
      }
    };
    tx.onabort = () => reject(error || tx.error);
    tx.oncomplete = () => resolve(stored);
  });
}

// An old completion must never mark a newer edit as saved.
export function saver(book, write, report) {
  let generation = 0,
    saved = 0,
    pending = null,
    timer,
    deadline;
  // 自動保存中に増えた画には次の期限がある。連続で全冊を書き戻さない。
  // 明示的な保存・離脱だけは、その間に生じた世代まで待つ。
  let drain = false;
  const auto = () => flush(true);
  function flush(automatic = false) {
    clearTimeout(timer);
    timer = undefined;
    clearTimeout(deadline);
    deadline = undefined;
    if (pending) {
      if (!automatic) drain = true;
      return pending;
    }
    if (saved === generation) return Promise.resolve(true);
    drain = !automatic;
    const target = generation;
    report("saving");
    pending = write(book, automatic).then(
      ({ meta, conflict }) => {
        book.id = meta.id;
        book.time = meta.time;
        book.revision = meta.revision;
        if (conflict) book.title = meta.title;
        saved = target;
        pending = null;
        if (conflict) report("conflict");
        if (saved !== generation) {
          if (drain || timer === undefined) return flush(!drain);
          return false;
        }
        report("saved");
        return true;
      },
      () => {
        pending = null;
        report("failed");
        return false;
      },
    );
    return pending;
  }
  return {
    flush,
    get dirty() {
      return saved !== generation;
    },
    // 同じ画の移動は次の書き込みまでまとめる。書き込み開始後の点は別世代。
    progress() {
      if (timer === undefined) this.edit(1500);
    },
    edit(delay = 0) {
      generation++;
      clearTimeout(timer);
      if (!delay) return flush();
      report("saving");
      timer = setTimeout(auto, delay);
      // Repeated pen lifts may reset the idle timer, but never this deadline.
      deadline ??= setTimeout(auto, 2000);
    },
  };
}

// 既存の同梱モジュールを専用Workerとしても使う。IndexedDBは画面と同じ版。
if (typeof DedicatedWorkerGlobalScope !== "undefined" && self instanceof DedicatedWorkerGlobalScope) {
  self.onmessage = async ({data}) => {
    let database;
    try {
      database = await new Promise((resolve,reject)=>{
        const req = indexedDB.open("sora-notes", 1);
        req.onupgradeneeded = () => req.transaction.abort();
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result);
      });
      // 一覧の照合。全冊の読み取りで画面側を止めない。
      if (data.list) return self.postMessage(await summaries(database));
      if (data.cover) return self.postMessage(await firstPage(database, data.cover));
      const result = await commitBook(database, data.base, null, data.ink, data.revision);
      // タイトル、点列や例外の内容は返さない。
      if (!result) self.postMessage(null);
      else {
        const {id,time,revision} = result.meta;
        self.postMessage({meta:{id,time,revision},conflict:false});
      }
    } catch {
      self.postMessage({failed:true});
    } finally {
      // 一覧を返した後に、変わったノートの「前の状態」を残す。残せなくても、一覧と保存には影響しない。
      if (data.list && database) {
        await keepHistory(database, lastRows, allRead).catch(() => {});
        self.close();
      }
      database?.close();
    }
  };
}

// 前の状態。間違えて消した時に戻れるよう、変わったノートの写しを、この端末の別の保存場所に置く。
// ノートの保存場所と分けてあるので、前の版でもノートはそのまま開ける。写真とPDFは写さず、同じものを指す。
// 1冊につき新しい3つと、30日前までの1日1つ。全部で約150MBを超えたら古いものから外す。
const historyMost = 150e6, historyDays = 30;
function openHistory() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("sora-history", 1);
    req.onupgradeneeded = () => {
      for (const name of ["info", "data"]) req.result.createObjectStore(name);
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      // 空き容量のために消す時は、すぐ譲る。
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
  });
}
const asked = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const written = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onabort = () => reject(tx.error || Error("保存失敗"));
});
async function withHistory(work) {
  const history = await openHistory();
  try { return await work(history, (await asked(history.transaction("info").objectStore("info").getAll())).sort((a, b) => b.time - a.time)); }
  finally { history.close(); }
}
// 残すものを選び、外すものの番号を返す。infos は新しい順。
export function oldHistory(infos, now = Date.now(), most = historyMost) {
  const counts = new Map(), days = new Set(), drop = [], left = [];
  for (const v of infos) {
    const n = counts.get(v.book) || 0, day = v.book + new Date(v.time).toDateString(), first = !days.has(day);
    counts.set(v.book, n + 1);
    days.add(day);
    if (n < 3 || first && now - v.time < historyDays * 86400000) left.push(v);
    else drop.push(v.key);
  }
  let size = left.reduce((n, v) => n + v.size, 0);
  while (size > most && left.length) {
    const v = left.pop();
    size -= v.size;
    drop.push(v.key);
  }
  return drop;
}
export function keepHistory(database, rows, whole) {
  return withHistory(async (history, infos) => {
    // 前の版などで消されたノートの分を残さない。読み取れないノートがある時は消さない。
    const alive = new Set(rows.map((row) => row.id)), lost = whole ? infos.filter((v) => !alive.has(v.book)) : [];
    if (lost.length) {
      const tx = history.transaction(["info", "data"], "readwrite");
      for (const v of lost) for (const name of ["info", "data"]) tx.objectStore(name).delete(v.key);
      await written(tx);
      infos = infos.filter((v) => alive.has(v.book));
    }
    const known = new Set(infos.map((v) => v.book + ":" + v.revision));
    for (const row of rows) {
      if (!row.revision || known.has(row.id + ":" + row.revision)) continue;
      const b = await asked(database.transaction("books").objectStore("books").get(row.id));
      if (!b) continue;
      const files = new Set();
      let strokes = 0, points = 0;
      filesOf(b, files);
      for (const p of [...b.pages, ...(b.trash || []).map((t) => t.page)])
        for (const s of p.items) { strokes++; points += s.pts?.length || 1; }
      const info = { key: crypto.randomUUID(), book: row.id, time: b.time || 0, revision: b.revision, title: b.title,
        count: b.pages.length, strokes: b.pages.reduce((n, p) => n + p.items.length, 0), size: points * 35 + strokes * 100 + b.pages.length * 200, files: [...files] };
      // 1冊で場所を使い切る大きさのものは残さない。
      if (info.size > historyMost / 2) continue;
      infos.unshift(info);
      infos.sort((x, y) => y.time - x.time);
      const drop = oldHistory(infos), tx = history.transaction(["info", "data"], "readwrite");
      if (!drop.includes(info.key)) {
        tx.objectStore("info").put(info, info.key);
        tx.objectStore("data").put(b, info.key);
      }
      for (const key of drop) for (const name of ["info", "data"]) tx.objectStore(name).delete(key);
      infos = infos.filter((v) => !drop.includes(v.key));
      await written(tx);
    }
  });
}
export const historyOf = (id) => withHistory((_, infos) => infos.filter((v) => v.book === id));
// ほかのノートの「前の状態」が使っている写真とPDF。
export const historyFiles = (ids) => withHistory((_, infos) => infos.filter((v) => !ids.includes(v.book)).flatMap((v) => v.files));
// 完全に削除したノートやページが残らないよう、そのノートの分を全部消す。
export const forgetHistory = (ids) => withHistory((history, infos) => {
  const tx = history.transaction(["info", "data"], "readwrite");
  for (const v of infos) if (ids.includes(v.book)) for (const name of ["info", "data"]) tx.objectStore(name).delete(v.key);
  return written(tx);
});
// 空きが足りない時に、ノートの保存を優先して全部手放す。
export const clearHistory = () => new Promise((resolve) => {
  const req = indexedDB.deleteDatabase("sora-history");
  req.onsuccess = req.onerror = req.onblocked = () => resolve();
});
// 前の状態を、新しい1冊として足す。今のノートは変えない。
export async function openPast(database, key, title) {
  const b = await withHistory((history) => asked(history.transaction("data").objectStore("data").get(key)));
  if (!b) throw Error("前の状態が見つかりません");
  const { stamps, ...rest } = b, fresh = crypto.randomUUID(), tx = database.transaction("books", "readwrite");
  if (rest.folder === bin) delete rest.folder;
  tx.objectStore("books").add({ ...renewed(rest, b.id, fresh), title, time: Date.now() }, fresh);
  await written(tx);
  return fresh;
}

// 一覧の要約を裏の処理で読む。使えない時と返事が無い時は、画面側で読む。
export function listBooks(link, stop) {
  return new Promise((resolve, reject) => {
    let worker, done = false;
    const finish = (rows) => {
      if (done) return;
      done = true;
      clearInterval(watch);
      // 一覧の画面では、返事の後も「前の状態」を残し終えるまで動かす。書き始める時は end で止める。
      if (rows && stop) stop.end = () => worker?.terminate();
      else worker?.terminate();
      if (rows) resolve(rows);
      else if (stop?.now) reject(Error("中止"));
      else Promise.resolve().then(link).then((database) => summaries(database, stop)).then(resolve, reject);
    };
    // 冊数が多いと時間がかかるので長めに待つ。途中で要らなくなったら止める。
    const began = Date.now();
    const watch = setInterval(() => { if (stop?.now || Date.now() - began > 15000) finish(); }, 100);
    try {
      worker = new Worker("./storage.js?v=ink51", {type:"module"});
      worker.onerror = worker.onmessageerror = (event) => { event.preventDefault?.(); finish(); };
      worker.onmessage = ({data}) => finish(Array.isArray(data?.rows) ? data : null);
      worker.postMessage({list:true});
    } catch { finish(); }
  });
}

// 表紙に使う1ページ目だけを取り出す。
function firstPage(database, id) {
  return new Promise((resolve, reject) => {
    const read = database.transaction("books").objectStore("books").get(id);
    read.onerror = () => reject(read.error);
    read.onsuccess = () => {
      const b = read.result, page = b?.pages?.[0];
      if (page) resolve({ page, pdf: b.pdf, more: b.more });
      else reject(Error("ページがありません"));
    };
  });
}
// 表紙の絵を続けて描く間だけ、裏の処理を1つ使い回す。使えない時は画面側で読む。
export function coverReader(link) {
  let worker, broken = false, closed = false, cancel = null, last = Promise.resolve();
  const close = () => { worker?.terminate(); worker = null; };
  const ask = (id) => new Promise((resolve) => {
    const finish = cancel = (value) => { clearTimeout(timer); cancel = null; resolve(value); };
    const fail = (event) => { event?.preventDefault?.(); broken = true; close(); finish(null); };
    const timer = setTimeout(fail, 8000);
    try {
      worker ??= new Worker("./storage.js?v=ink51", {type:"module"});
      worker.onerror = worker.onmessageerror = fail;
      worker.onmessage = ({data}) => finish(data?.page ? data : null);
      worker.postMessage({cover:id});
    } catch { fail(); }
  });
  return {
    // 描き終えたら処理を閉じて、メモリを返す。次に要る時にまた作る。
    rest: close,
    close() { closed = true; close(); cancel?.(null); },
    first(id) {
      return last = last.catch(() => {}).then(async () => {
        const got = !broken && !closed && await ask(id);
        if (closed) throw Error("中止");
        return got || firstPage(await link(), id);
      });
    },
  };
}

// 筆記による末尾の追加・継続と、1ページの中だけの変更（消去・移動・取り消しなど）を対象にする。
// 白いページを1枚足した時も、その1枚だけを裏の処理で書く。
// ページの整理、手動保存、離脱時は従来の全冊保存。書き込みはsaverが常に直列化する。
// database は保存先、または保存先を返す関数。関数に true を渡すと、切れた接続を開き直す。
export function inkSaver(database, book, report) {
  let worker, disabled = false, whole = false, late = [], added = null;
  const changes = new Map();
  // 保存できたと確かめるまでの変更。閉じられる前の控え（unsaved）に使う。
  let touched = new Map(), structural = false;
  const link = (again) => typeof database === "function" ? database(again) : database;
  function close() {
    worker?.terminate();
    worker = null;
  }
  function send(message) {
    return new Promise(resolve=>{
      const fallback = event => {
        event?.preventDefault?.();
        clearTimeout(timeout);
        disabled = true;
        close();
        resolve(null);
      };
      const timeout = setTimeout(fallback, 4000);
      try {
        worker ??= new Worker("./storage.js?v=ink51", {type:"module"});
        worker.onerror = worker.onmessageerror = fallback;
        worker.onmessage = ({data}) => {
          clearTimeout(timeout);
          resolve(data);
        };
        worker.postMessage(message);
      } catch { fallback(); }
    });
  }
  function invalidate() {
    whole = true;
    added = null;
    changes.clear();
  }
  function mark(page, index, added) {
    touched.set(index, page);
    if (whole || changes.has(index) || isNew(page)) return;
    const start = page.items.length-1;
    changes.set(index, {page, items:page.items, start, size:added ? start : start+1});
  }
  function replace(page, index) {
    touched.set(index, page);
    if (!whole && !isNew(page)) changes.set(index, {page, replaced:true});
  }
  // まだ書いていない足したページは、書く時の中身がそのまま入る。
  function isNew(page) { return added?.page === page; }
  // 300画を超えると、全冊の複製で画面側が止まり始める。書いている間は裏の処理に任せる。
  let trouble="";
  async function write(value, automatic) {
    let message;
    if (automatic && !whole && !disabled && (changes.size || added) &&
        value.pages.concat((value.trash || []).map(t=>t.page)).reduce((n,p)=>n+p.items.length,0)>=300) {
      const {id,time,revision,pages} = value;
      const tails=[], insert=added && pages[added.index]===added.page && added.index>0 ?
        {index:added.index,page:added.page,after:pages[added.index-1].pageId} : null;
      for (const [index,{page,items,start,size,replaced}] of changes) {
        if (replaced && pages[index] === page) {
          tails.push({index,pageId:page.pageId,page});
          continue;
        }
        if (pages[index] !== page || page.items !== items || start<0) break;
        tails.push({index,pageId:page.pageId,start,size,items:page.items.slice(start)});
      }
      if (tails.length===changes.size && !added===!insert)
        message={base:{id,time,revision},ink:{count:pages.length,changes:tails,...(insert ? {insert} : {})},revision:crypto.randomUUID()};
    }
    changes.clear();
    added=null;
    whole=false;
    try {
      if (message) {
        // 裏で保存が済んでいて、返事だけが間に合わないことがある。次の保存が成功するまで覚えておく。
        late.push(message.revision);
        const result=await send(message);
        if (result?.failed) throw Error("保存失敗");
        if (result?.meta?.id === message.base.id && result.meta.revision && result.meta.time) {
          late=[];
          return result;
        }
      }
      // 書き込みが済んだ後に接続が切れ、返事だけが無いこともある。やり直す時に自分の保存と見分ける。
      const revision=crypto.randomUUID(), known=late.slice();
      late.push(revision);
      const commit=async (again,past)=>{
        const live=link(again);
        return commitBook(typeof live?.then==="function" ? await live : live,value,null,null,revision,past);
      };
      let stored;
      try {
        stored=await commit(false,known);
      } catch (error) {
        // 空きが無い時と、書けない中身の時は、開き直しても変わらない。
        if (typeof database!=="function" || ["QuotaExceededError","DataCloneError","DataError"].includes(error?.name)) throw error;
        stored=await commit(true,late.slice());
      }
      late=[];
      return stored;
    } catch (error) {
      invalidate();
      trouble=error?.name || "Error";
      throw error;
    }
  }
  const queue=saver(book,write,(state)=>{
    if (state==="saved") {
      touched=new Map();
      structural=false;
      trouble="";
    }
    report(state);
  });
  return {
    close, invalidate, flush:queue.flush,
    get dirty(){return queue.dirty;},
    // 保存できていない時の、最後の失敗の種類。
    get trouble(){return trouble;},
    progress(page,index,added=false){mark(page,index,added); queue.progress();},
    lift(page,index){mark(page,index,false); queue.edit(300);},
    edit(delay){structural=true; invalidate(); return queue.edit(delay);},
    // 今あるページの後ろに1枚足した。まだ書いていない変更の番号は、入れた後の並びに直す。
    insert(page,index){
      if (whole || added || book.pages[index]!==page || !index) return this.edit();
      structural=true;
      const later=[...changes].map(([i,change])=>[i<index ? i : i+1,change]);
      changes.clear();
      for (const [i,change] of later) changes.set(i,change);
      added={page,index};
      return queue.edit(30);
    },
    // 1ページの中だけの変更。replace は保存の予約をせず、次の保存でページごと書くことだけを決める。
    replace,
    touch(delay,...sheets){
      const at=sheets.map(page=>book.pages.indexOf(page));
      if (at.includes(-1)) return this.edit(delay);
      sheets.forEach((page,i)=>replace(page,at[i]));
      return queue.edit(delay || 30);
    },
    // まだ保存できたと確かめていない中身。ページの並びも変えた時は、1冊全部。
    unsaved(){
      if (!queue.dirty) return null;
      const {id,time,revision,title,pages}=book;
      const base={id,time,revision,late:late.slice(),title};
      if (structural) return {...base,book};
      return {...base,pages:[...touched].filter(([i,page])=>pages[i]===page).map(([index,page])=>({index,page}))};
    }
  };
}

// 別冊への移動・取り消し・やり直しは必ず同じ取引で両冊を更新する。
// 通常の保存と異なり、競合コピーを作って片方だけ確定してはいけない。
export function commitTransfer(database, source, target, index, items, returning) {
  return new Promise((resolve, reject) => {
    if (source.id === target.id) throw Error("同じノートです");
    const tx = database.transaction(["books", "files"], "readwrite");
    const books = tx.objectStore("books");
    let result, failure;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure || tx.error || Error("移動中止"));
    function abort(error) {
      failure = error;
      tx.abort();
    }
    const a = books.get(source.id);
    const b = books.get(target.id);
    const matches = (stored, expected) =>
      stored && stored.id === expected.id && stored.time === expected.time &&
      stored.revision === expected.revision;
    b.onsuccess = () => {
      try {
        const from = a.result, to = b.result;
        if (!matches(from, source) || !matches(to, target))
          return abort(new DOMException("ノートが変更されました", "VersionError"));
        const { slots, lines } = source;
        const page = from.pages[source.index];
        const size = page.items.length + (returning ? lines.length : 0);
        if (!lines.length || lines.length !== slots.length ||
            slots.some((n, i) => !Number.isInteger(n) || n < 0 || n >= size ||
              (i && n <= slots[i-1])))
          throw Error("移動元の位置が不正です");
        // 元の順番に戻す。連続しない選択でも、未選択の画像の重なり順を保つ。
        const next = [];
        for (let i = 0, j = 0; i < size; i++) {
          if (i === slots[j]) {
            if (returning) next.push(lines[j]);
            else if (JSON.stringify(page.items[i]) !== JSON.stringify(lines[j]))
              throw Error("移動元が一致しません");
            j++;
          } else next.push(page.items[returning ? i - j : i]);
        }
        page.items = next;
        to.pages[index].items = items;
        const stamp = () => ({ revision: crypto.randomUUID(), time: Date.now() });
        result = { source: stamp(), target: stamp() };
        const ids = new Set(lines.filter((s) => s.id).map((s) => s.id));
        for (const id of ids) {
          const file = tx.objectStore("files").get(id);
          file.onsuccess = () => {
            if (!file.result?.size) abort(Error("添付を確認できません"));
          };
        }
        books.put(Object.assign(from, result.source), from.id);
        books.put(Object.assign(to, result.target), to.id);
      } catch (error) {
        abort(error);
      }
    };
  });
}
