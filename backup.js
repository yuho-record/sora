import { entry, zip, unzip, detachedAttachment } from "./zip.js?v=zipfix2";
const check = (ok) => {
  if (!ok) throw new Error("Invalid backup");
};
// ゴミ箱のページは、読めるノートと分けて持つ。旧版は知らない項目として読み飛ばす。
const trashed = (b) => (Array.isArray(b.trash) ? b.trash.filter((t) => Array.isArray(t?.page?.items)) : []);
const trashIds = (b) => new Set(trashed(b).flatMap((t) => t.page.items.flatMap((s) => (s.id ? [s.id] : []))));
function references(books) {
  const ids = new Set();
  check(Array.isArray(books) && books.length);
  for (const b of books) {
    check(
      typeof b.title === "string" && Array.isArray(b.pages) && b.pages.length,
    );
    if (b.pdf) ids.add(b.pdf);
    for (const p of b.pages) {
      check(Array.isArray(p.items));
      if (p.num) check(b.pdf && Number.isSafeInteger(p.num) && p.num > 0);
      for (const s of p.items) {
        if (s.id) {
          check(!s.pts);
          check(
            [s.x, s.y, s.w, s.h].every(Number.isFinite) && s.w > 0 && s.h > 0,
          );
          ids.add(s.id);
        } else {
          check(
            Array.isArray(s.pts) &&
              s.pts.length &&
              Number.isFinite(s.w) &&
              s.w > 0 &&
              typeof s.c === "string",
          );
          for (const q of s.pts)
            check(
              Array.isArray(q) && q.length === 3 && q.every(Number.isFinite),
            );
        }
      }
    }
  }
  return ids;
}
// Images and source PDFs keep their original bytes. Paths never use user input.
const extension = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/avif": "avif",
  "image/tiff": "tif",
  "image/bmp": "bmp",
  "image/svg+xml": "svg",
  "application/pdf": "pdf",
};
const json = (value) =>
  new Blob([JSON.stringify(value)], { type: "application/json" });
const number = (n) => String(n).padStart(4, "0");

async function archive(books, read, options, partial) {
  const assets = new Map(),
    entries = [],
    notebooks = [],
    skipped = [],
    noPreview = [],
    noTrash = [];
  const bins = [], spares = new Map(), extras = new Map();
  let pages = 0;
  for (const [index, source] of books.entries()) {
    let book;
    try {
      book = options.load ? await options.load(source) : source;
      const ids = references([book]);
      const folder = "notes/" + number(index + 1);
      const path = folder + "/notebook.json";
      const { trash, ...note } = book;
      const items = [await entry(path, json(note))];
      const additions = new Map();
      for (const id of ids) {
        check(typeof id === "string");
        if (assets.has(id)) continue;
        const blob = await read(id);
        check(blob?.size);
        const type = book.pdf === id ? "application/pdf" : blob.type;
        const ext = extension[type] || "bin";
        const path =
          (book.pdf === id ? "original/" : "images/") +
          number(assets.size + additions.size + 1) +
          "." +
          ext;
        const part = await entry(path, blob, true);
        additions.set(id, { path, type, blob: part.blob });
        items.push(part);
      }
      // あとから足したPDF。旧版でも復元を止めないよう、files とは分けて書く。
      const joined = new Map();
      for (const { id } of book.more || []) {
        if (extras.has(id) || joined.has(id)) continue;
        const blob = await read(id);
        check(blob?.size);
        const path = "more/" + number(extras.size + joined.size + 1) + ".pdf", part = await entry(path, blob, true);
        joined.set(id, { path, type: "application/pdf", blob: part.blob });
        items.push(part);
      }
      // A rendering failure must not prevent recovery of the editable data.
      if (options.preview) {
        const drawn = [];
        try {
          const { portablePDF } = await import("./portable.js?v=ink50");
          const pdf = await portablePDF(
            book,
            (id) => (additions.get(id) || assets.get(id) || joined.get(id) || extras.get(id)).blob,
            {
              ...options,
              onPage: (n, total) =>
                options.progress?.(index + 1, books.length, n, total),
              onInk: async (i, svg) =>
                drawn.push(
                  await entry(folder + "/ink/" + number(i + 1) + ".svg", svg),
                ),
            },
          );
          items.push(await entry(folder + "/pages.pdf", pdf));
          for (const part of drawn) items.push(part);
        } catch {
          noPreview.push(book.title || folder);
        }
      }
      for (const [id, data] of additions) assets.set(id, data);
      for (const [id, data] of joined) extras.set(id, data);
      for (const part of items) entries.push(part);
      // ゴミ箱を読めなくても、ノート本体のバックアップは止めない。
      if (trash?.length) {
        const extra = new Map(), parts = [];
        try {
          references([{ title: "", pdf: book.pdf, pages: trash.map((t) => t.page) }]);
          for (const id of trashIds(book)) {
            if (assets.has(id) || spares.has(id)) continue;
            const blob = await read(id);
            check(blob?.size);
            const path = "trash/" + number(spares.size + extra.size + 1) + "." + (extension[blob.type] || "bin");
            parts.push(await entry(path, blob, true));
            extra.set(id, { path, type: blob.type });
          }
          const path = folder + "/trash.json";
          parts.push(await entry(path, json(trash)));
          for (const part of parts) entries.push(part);
          for (const [id, data] of extra) spares.set(id, data);
          bins.push({ notebook: folder + "/notebook.json", path });
        } catch {
          noTrash.push(book.title || folder);
        }
      }
      notebooks.push({ path, title: book.title });
      pages += book.pages.length;
    } catch (error) {
      if (!partial) throw error;
      skipped.push(
        (typeof book?.title === "string" && book.title) ||
          `名称不明（${index + 1}冊目）`,
      );
    }
  }
  const listed = (map) => Array.from(map, ([id, { path, type }]) => ({ id, path, type }));
  const files = listed(assets);
  const manifest = {
    version: 1,
    previewsRequested: !!options.preview,
    notebooks,
    files,
    skipped,
    noPreview,
    ...(bins.length ? { trash: bins, trashFiles: listed(spares) } : {}),
    ...(extras.size ? { moreFiles: listed(extras) } : {}),
    // ペンの登録や画面の色など。前の版は知らない項目として読み飛ばす。
    ...(Object.keys(options.settings || {}).length ? { settings: options.settings } : {}),
  };
  if (notebooks.length) {
    entries.push(await entry("index.json", json(manifest)));
    const lines = [
      options.preview
        ? "pages.pdf を開くとノートを読めます。ink は各ページの筆跡です。"
        : "救出用のZIPです。閲覧用PDFとSVGは含みません。",
      "original は元のPDF、images は挿入画像です。対応関係は index.json を参照してください。",
      ...(extras.size ? ["more は、あとからノートに入れたPDFです。"] : []),
      ...(bins.length ? ["trash.json と trash は、ゴミ箱に入れたページです。pages.pdf と ink には含みません。"] : []),
      "再編集するときは ZIP を展開せずに haneノート で復元してください。",
      "",
      ...notebooks.map((n) => n.path + "   " + n.title),
      ...skipped.map((t) => "収録できなかったノート   " + t),
      ...noPreview.map((t) => "閲覧用PDFなし   " + t),
      ...noTrash.map((t) => "ゴミ箱を収録できなかったノート   " + t),
    ];
    entries.push(await entry("README.txt", new Blob([lines.join("\n")])));
  }
  return {
    file: notebooks.length ? zip(entries) : null,
    count: notebooks.length,
    pages,
    skipped,
    noPreview,
    noTrash,
  };
}
export async function pack(books, read) {
  check(Array.isArray(books) && books.length);
  return (await archive(books, read, {}, false)).file;
}
export function packAvailable(books, read, options = {}) {
  return archive(books, read, options, true);
}
export async function packOne(book, read, options) {
  return archive([book], read, options, false);
}
// 復元確認の操作中にファイルが変わった場合も、検査時と違う内容を書かない。
const verified = new WeakMap();
async function readArchive(f, inspectOnly = false) {
  const checksums = inspectOnly ? undefined : new Map();
  const entries = await unzip(f, checksums);
  const info = JSON.parse(await entries.get("index.json").text());
  check(
    info.version === 1 &&
      Array.isArray(info.notebooks) &&
      Array.isArray(info.files),
  );
  const books = [],
    rows = [],
    ids = new Set(),
    files = new Map(),
    paths = new Set(),
    pdfs = [],
    added = new Set();
  for (const { path, title } of info.notebooks) {
    check(/^notes\/\d+\/notebook\.json$/.test(path) && !paths.has(path));
    paths.add(path);
    const book = JSON.parse(await entries.get(path).text());
    check(book.title === title);
    for (const id of references([book])) ids.add(id);
    pdfs.push(book.pdf);
    for (const m of book.more || []) {
      check(typeof m?.id === "string" && Number.isSafeInteger(m.at) && m.at > 0);
      added.add(m.id);
    }
    if (inspectOnly) {
      rows.push({
        id: book.id,
        revision: book.revision,
        time: book.time,
        count: book.pages.length,
      });
    } else books.push(book);
  }
  for (const { id, path, type } of info.files) {
    check(typeof id === "string" && typeof type === "string" && !files.has(id));
    check(/^(images|original)\/\d+\.[a-z0-9]+$/.test(path) && !paths.has(path));
    paths.add(path);
    const blob = entries.get(path);
    check(blob?.size);
    const attachment = blob.slice(0, blob.size, type);
    if (checksums) verified.set(attachment, checksums.get(path));
    files.set(id, attachment);
  }
  const attach = ({ id, path, type }) => {
    const blob = entries.get(path);
    check(blob?.size);
    const attachment = blob.slice(0, blob.size, type);
    if (checksums) verified.set(attachment, checksums.get(path));
    return attachment;
  };
  const spares = new Map(), bins = new Set(), seen = new Set();
  for (const file of info.moreFiles || []) {
    const { id, path, type } = file;
    check(typeof id === "string" && type === "application/pdf" && added.has(id) && !seen.has(id));
    check(/^more\/\d+\.pdf$/.test(path) && !paths.has(path));
    paths.add(path);
    seen.add(id);
    spares.set(id, attach(file));
  }
  // 前の版が作ったZIPには、足したPDFが入っていない。ノートは復元し、足りないことは一覧で分かるようにする。
  if (info.moreFiles) check(seen.size === added.size);
  for (const file of info.trashFiles || []) {
    const { id, path, type } = file;
    check(typeof id === "string" && typeof type === "string" && !spares.has(id));
    check(/^trash\/\d+\.[a-z0-9]+$/.test(path) && !paths.has(path));
    paths.add(path);
    spares.set(id, attach(file));
  }
  for (const { notebook, path } of info.trash || []) {
    const n = info.notebooks.findIndex((item) => item.path === notebook);
    check(n >= 0 && !bins.has(n) && path === notebook.replace(/notebook\.json$/, "trash.json"));
    bins.add(n);
    const trash = JSON.parse(await entries.get(path).text());
    check(Array.isArray(trash) && trash.length);
    for (const t of trash)
      check(t && Number.isInteger(t.at) && t.at >= 0 && Array.isArray(t.before) && t.before.every((id) => typeof id === "string"));
    for (const id of references([{ title: "", pdf: pdfs[n], pages: trash.map((t) => t.page) }]))
      check(files.has(id) || spares.has(id));
    if (!inspectOnly) books[n].trash = trash;
  }
  check(info.notebooks.length > 0);
  check(ids.size === files.size);
  for (const id of ids) check(typeof id === "string" && files.get(id)?.size);
  return { books, rows, files, spares, info, entries };
}

// Verify without generating new IDs, writing to IndexedDB or rendering pages.
export async function inspectArchive(f) {
  const { rows, files, info, entries } = await readArchive(f, true);
  const missing = info.notebooks.filter(({ path }, i) => {
    const folder = path.slice(0, -"notebook.json".length);
    return (
      !entries.get(folder + "pages.pdf")?.size ||
      !hasInk(entries, folder, rows[i].count)
    );
  });
  return {
    rows,
    attachments: files.size + (info.trashFiles?.length || 0) + (info.moreFiles?.length || 0),
    pages: rows.reduce((total, row) => total + row.count, 0),
    partial: !Array.isArray(info.skipped) || info.skipped.length > 0,
    missing: missing.length,
  };
}

function hasInk(entries, folder, count) {
  for (let i = 1; i <= count; i++)
    if (!entries.get(folder + "ink/" + number(i) + ".svg")?.size) return false;
  return true;
}

export function selectCopy({ books, files }, index) {
  // 旧版が作ったZIPでは、ゴミ箱の写真が入っていないことがある。ある分だけを持つ。
  const selected = [books[index]];
  const attachments = new Map();
  for (const id of references(selected)) {
    check(files.has(id));
    attachments.set(id, files.get(id));
  }
  for (const id of [...trashIds(selected[0]), ...(selected[0].more || []).map((m) => m.id)])
    if (files.has(id)) attachments.set(id, files.get(id));
  return { books: selected, files: attachments };
}

// 設定は文字の組だけを受け取る。読めない時も、ノートは復元する。
const settingsOf = ({ settings }) => settings && typeof settings === "object" && !Array.isArray(settings)
  ? Object.fromEntries(Object.entries(settings).filter(([key, value]) => key.startsWith("sora.") && typeof value === "string" && value.length < 20000)) : {};
export async function unpack(f) {
  const { books, files: listed, spares, info } = await readArchive(f);
  const files = new Map([...listed, ...[...spares].filter(([id]) => !listed.has(id))]);
  const keys = new Map(), fresh = new Map();
  for (const id of files.keys()) keys.set(id, crypto.randomUUID());
  // 一緒に戻すノートどうしのリンクは、戻した側を指す。元のノートが残っていても、そちらを開かない。
  for (const b of books) fresh.set(b.id, crypto.randomUUID());
  const own = (link) => fresh.has(link?.book) ? { ...link, book: fresh.get(link.book) } : link;
  const relink = (p) => {
    if (Array.isArray(p.refs)) p.refs = p.refs.map(own);
    for (const s of p.items) if (s.link) s.link = own(s.link);
  };
  for (const b of books) {
    b.id = fresh.get(b.id);
    b.title += "（復元コピー）";
    if (b.pdf) b.pdf = keys.get(b.pdf);
    if (b.more) b.more = b.more.map((m) => ({ ...m, id: keys.get(m.id) || m.id }));
    for (const p of b.pages) {
      for (const s of p.items) if (s.id) s.id = keys.get(s.id);
      relink(p);
    }
    if (b.trash !== undefined) {
      b.trash = trashed(b).map((t) => ({ ...t, at: Number.isInteger(t.at) ? t.at : 0,
        before: Array.isArray(t.before) ? t.before : [] }));
      if (!b.trash.length) delete b.trash;
      for (const { page } of trashed(b)) {
        for (const s of page.items) if (s.id) s.id = keys.get(s.id) || s.id;
        relink(page);
      }
    }
  }
  return {
    books,
    files: new Map([...files].map(([id, blob]) => [keys.get(id), blob])),
    settings: settingsOf(info),
  };
}
export async function restore(database, { books, files }) {
  // 選択された添付だけを読み、全件成功してから取引を開く。
  const copies = new Map();
  for (const [id, blob] of files) {
    check(!copies.has(id));
    copies.set(id, await detachedAttachment(blob, verified.get(blob)));
  }
  return new Promise((resolve, reject) => {
    const tx = database.transaction(["books", "files"], "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    try {
      for (const [id, blob] of copies) tx.objectStore("files").add(blob, id);
      for (const b of books) tx.objectStore("books").add(b, b.id);
    } catch (err) {
      tx.abort();
      reject(err);
    }
  });
}
