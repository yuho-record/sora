// Workerの中では通信を使わない。Service Workerがまだ効かない初回にも送れないよう、通信の入口を外す。
if (typeof WorkerGlobalScope !== "undefined" && globalThis instanceof WorkerGlobalScope)
  for (const name of ["fetch", "XMLHttpRequest", "WebSocket", "WebSocketStream", "WebTransport", "EventSource",
    "RTCPeerConnection", "importScripts", "Worker", "BroadcastChannel", "caches"])
    try { Object.defineProperty(globalThis, name, { value: undefined }); } catch { /* 外せない物は、通信禁止の札とService Workerが止める。 */ }
// Keep only summaries in memory while the library is visible.
export function summaries(database) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("books");
    const cursor = tx.objectStore("books").openCursor();
    const rows = [];
    let failed = 0;
    cursor.onsuccess = () => {
      const item = cursor.result;
      if (!item) return;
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
    tx.oncomplete = () =>
      resolve({ rows: rows.sort((a, b) => b.time - a.time), failed });
    tx.onabort = () => reject(tx.error);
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

// スタンプのノートに1ページ足す。無ければ作る。読み出しと書き込みを1つの取引にし、ほかの画面の登録を消さない。
export function keepStamp(database, id, page, fresh) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("books", "readwrite"), store = tx.objectStore("books");
    const stamp = { revision: crypto.randomUUID(), time: Date.now() };
    const create = () => store.add({ id: fresh, title: "スタンプ", stamps: true, pages: [page], ...stamp }, fresh);
    if (!id) create();
    else {
      const read = store.get(id);
      read.onsuccess = () => {
        const old = read.result;
        if (!old) return create();
        store.put({ ...old, ...stamp, pages: [...old.pages, page] }, id);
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
// revision は、これから書く版の名前。late は、返事が届かなかった自分の保存の版。それが入っていても別の画面の変更とは見なさない。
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
          !(late && old.revision === late);
        // 読み出した版が一致する時だけ、同じ取引内で末尾を置き換える。
        // 不一致・未作成なら書かずに終了し、画面側で全冊の競合判定をやり直す。
        if (ink) {
          if (!old || conflict || old.id !== book.id || old.pages.length !== ink.count ||
              !ink.changes.length) return;
          for (const {index, pageId, size, start, items} of ink.changes) {
            const page = old.pages[index];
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
      database?.close();
    }
  };
}

// 筆記による末尾の追加・継続だけを対象にする。消去、整理、手動保存や
// 離脱時は従来の全冊保存。書き込みはsaverが常に直列化する。
export function inkSaver(database, book, report) {
  let worker, disabled = false, whole = false, late;
  const changes = new Map();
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
        worker ??= new Worker("./storage.js?v=ink36", {type:"module"});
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
    changes.clear();
  }
  function mark(page, index, added) {
    if (whole || changes.has(index)) return;
    const start = page.items.length-1;
    changes.set(index, {page, items:page.items, start, size:added ? start : start+1});
  }
  // 300画を超えると、全冊の複製で画面側が止まり始める。書いている間は裏の処理に任せる。
  async function write(value, automatic) {
    let message;
    if (automatic && !whole && !disabled && changes.size &&
        value.pages.concat((value.trash || []).map(t=>t.page)).reduce((n,p)=>n+p.items.length,0)>=300) {
      const {id,time,revision,pages} = value;
      const tails=[];
      for (const [index,{page,items,start,size}] of changes) {
        if (pages[index] !== page || page.items !== items || start<0) break;
        tails.push({index,pageId:page.pageId,start,size,items:page.items.slice(start)});
      }
      if (tails.length===changes.size)
        message={base:{id,time,revision},ink:{count:pages.length,changes:tails},revision:crypto.randomUUID()};
    }
    changes.clear();
    whole=false;
    try {
      if (message) {
        // 裏で保存が済んでいて、返事だけが間に合わないことがある。次の保存が成功するまで覚えておく。
        late=message.revision;
        const result=await send(message);
        if (result?.failed) throw Error("保存失敗");
        if (result?.meta?.id === message.base.id && result.meta.revision && result.meta.time) {
          late=undefined;
          return result;
        }
      }
      const stored=await commitBook(database,value,null,null,undefined,late);
      late=undefined;
      return stored;
    } catch (error) {
      invalidate();
      throw error;
    }
  }
  const queue=saver(book,write,report);
  return {
    close, invalidate, flush:queue.flush,
    get dirty(){return queue.dirty;},
    progress(page,index,added=false){mark(page,index,added); queue.progress();},
    lift(page,index){mark(page,index,false); queue.edit(300);},
    edit(delay){invalidate(); return queue.edit(delay);}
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
