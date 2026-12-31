import { strokePaths, pageSize, paperColors, paperTone, dotStep, drawPhoto } from "./ink.js?v=ink49";

const num = (x) => {
  if (!Number.isFinite(x) || Math.abs(x) > 1e8) throw Error("Invalid geometry");
  return String(+x.toFixed(4));
};
const xy = (x, y) => num(x) + " " + num(y);
class VectorPath {
  svg = "";
  pdf = "";
  point(x, y) {
    this.x = x;
    this.y = y;
  }
  moveTo(x, y) {
    this.svg += "M" + xy(x, y);
    this.pdf += xy(x, y) + " m\n";
    this.point(x, y);
  }
  lineTo(x, y) {
    this.svg += "L" + xy(x, y);
    this.pdf += xy(x, y) + " l\n";
    this.point(x, y);
  }
  quadraticCurveTo(a, b, x, y) {
    this.bezierCurveTo(
      (this.x + 2 * a) / 3,
      (this.y + 2 * b) / 3,
      (x + 2 * a) / 3,
      (y + 2 * b) / 3,
      x,
      y,
    );
  }
  bezierCurveTo(a, b, c, d, x, y) {
    const coords = [xy(a, b), xy(c, d), xy(x, y)].join(" ");
    this.svg += "C" + coords;
    this.pdf += coords + " c\n";
    this.point(x, y);
  }
}

// SVG contains just the reusable ink layer. PDF also contains the background.
export function vectors(page, w, h) {
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round" stroke-linejoin="round">`,
  ];
  const pdf = ["1 J 1 j\n"];
  const tone = paperTone(page);
  if (tone !== "white" && !page.num && !page.items.some(s => s.id)) {
    const rgb = paperColors[tone].slice(1).match(/../g).map(v => num(parseInt(v, 16) / 255));
    pdf.push("q " + rgb.join(" ") + " rg 0 0 " + xy(w, h) + " re f Q\n");
  }
  // 長さゼロの線を省略するPDFビューアでも点が残るよう、短い丸端の線を使う。
  if (page.dots && !page.num && !page.items.some((s) => s.id)) {
    pdf.push("q 0.678 0.725 0.784 RG 3.2 w\n");
    for (let x = 23; x < w; x += dotStep)
      for (let y = 16; y < h; y += dotStep)
        pdf.push(xy(x - 0.05, y) + " m " + xy(x + 0.05, y) + " l S\n");
    pdf.push("Q\n");
  }
  for (const item of page.items) {
    if (!item.pts) continue;
    if (!/^#[a-f0-9]{6}$/i.test(item.c)) throw Error("Invalid pen color");
    const rgb = item.c
      .slice(1)
      .match(/../g)
      .map((v) => num(parseInt(v, 16) / 255));
    pdf.push("q " + (item.marker ? "/HL gs " : "") + rgb.join(" ") + " RG\n");
    for (const { w, path } of strokePaths(item, VectorPath)) {
      svg.push(
        `<path stroke="${item.c}" stroke-width="${num(w)}" opacity="${item.marker ? 0.35 : 1}" d="${path.svg}"/>`,
      );
      pdf.push(num(w) + " w\n", path.pdf, "S\n");
    }
    pdf.push("Q\n");
  }
  svg.push("</svg>");
  return { svg: new Blob(svg, { type: "image/svg+xml" }), pdf };
}

// Small PDF 1.4 writer: ASCII operators, JPEG backgrounds, vector ink.
// Lengths and offsets are byte counts. Only one background canvas is live.
function documentWriter() {
  const objects = [null, null],
    pages = [];
  function add(...parts) {
    return objects.push(new Blob(parts));
  }
  function stream(attrs, blob) {
    return add(
      `<< ${attrs} /Length ${blob.size} >>\nstream\n`,
      blob,
      "\nendstream",
    );
  }
  return {
    page(w, h, image, ink) {
      const scale = (297 * 72) / 25.4 / Math.max(w, h);
      const box = xy(w * scale, h * scale);
      const draw = [];
      let resources = "/ExtGState << /HL << /Type /ExtGState /CA 0.35 >> >>";
      if (image) {
        const ref = stream(
          `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
          image.blob,
        );
        resources += ` /XObject << /Bg ${ref} 0 R >>`;
        draw.push(
          `q ${num(w * scale)} 0 0 ${num(h * scale)} 0 0 cm /Bg Do Q\n`,
        );
      }
      draw.push(
        `q ${scale.toFixed(9)} 0 0 -${scale.toFixed(9)} 0 ${num(h * scale)} cm\n`,
        new Blob(ink),
        "Q",
      );
      const content = stream("", new Blob(draw));
      pages.push(
        add(
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${box}] /Resources << ${resources} >> /Contents ${content} 0 R >>`,
        ),
      );
    },
    finish() {
      objects[0] = new Blob(["<< /Type /Catalog /Pages 2 0 R >>"]);
      objects[1] = new Blob([
        `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((i) => i + " 0 R").join(" ")}] >>`,
      ]);
      const parts = [
        "%PDF-1.4\n",
        new Uint8Array([37, 226, 227, 207, 211, 10]),
      ];
      let offset = parts[0].length + parts[1].length;
      const size = objects.length + 1;
      const table = [`xref\n0 ${size}\n0000000000 65535 f \n`];
      objects.forEach((obj, i) => {
        const start = i + 1 + " 0 obj\n",
          end = "\nendobj\n";
        table.push(String(offset).padStart(10, "0") + " 00000 n \n");
        parts.push(start, obj, end);
        offset += start.length + obj.size + end.length;
      });
      return new Blob(
        [
          ...parts,
          ...table,
          `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`,
        ],
        { type: "application/pdf" },
      );
    },
  };
}

// PDFには線を図形で重ねるので、下地だけを絵にする。画像にする時（flat）は線も一緒に描く。
async function background(page, source, w, h, read, flat = false) {
  if (!flat && !source && !page.items.some((s) => s.id)) return null;
  const canvas = document.createElement("canvas");
  const k = Math.min(1, 1980 / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  try {
    const c = canvas.getContext("2d");
    c.scale(canvas.width / w, canvas.height / h);
    c.fillStyle = paperColors[paperTone(page)];
    c.fillRect(0, 0, w, h);
    let right = 0,
      top = 0,
      bottom = 0;
    if (source) {
      const size = source.getViewport({ scale: 1 });
      const viewport = source.getViewport({
        scale: Math.min(
          (w * (page.margin ? 0.55 : 1)) / size.width,
          h / size.height,
        ),
      });
      right = Math.ceil(viewport.width);
      top = (h - Math.ceil(viewport.height)) / 2;
      bottom = top + Math.ceil(viewport.height);
      c.save();
      c.beginPath();
      c.rect(0, top, right, bottom - top);
      c.clip();
      // 切り抜きの枠を残すと、PDFの最初の形と合体して、塗る所が入れ替わったり全部白くなったりする。
      c.beginPath();
      c.translate(0, top);
      await source.render({
        canvasContext: c,
        viewport,
        background: "rgb(255,255,255)",
      }).promise;
      c.restore();
    }
    if (page.dots) {
      c.fillStyle = "#adb9c8";
      for (let x = 23; x < w; x += dotStep)
        for (let y = 16; y < h; y += dotStep) {
          if (x < right && y >= top && y < bottom) continue;
          c.beginPath();
          c.arc(x, y, 1.6, 0, 7);
          c.fill();
        }
    }
    for (const s of page.items)
      if (s.id) {
        const url = URL.createObjectURL(await read(s.id));
        const img = new Image();
        try {
          img.src = url;
          await img.decode();
          drawPhoto(c, img, s);
        } finally {
          img.removeAttribute("src");
          URL.revokeObjectURL(url);
        }
      }
    if (flat) {
      c.lineJoin = c.lineCap = "round";
      for (const s of page.items) {
        if (!s.pts) continue;
        c.strokeStyle = s.c;
        c.globalAlpha = s.marker ? 0.35 : 1;
        for (const { w, path } of strokePaths(s, Path2D)) {
          c.lineWidth = w;
          c.stroke(path);
        }
      }
    }
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92),
    );
    if (blob?.type !== "image/jpeg") throw Error("JPEG unavailable");
    return { width: canvas.width, height: canvas.height, blob };
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function portablePDF(
  book,
  read,
  { openPDF, openBook, current, onPage, onInk } = {},
) {
  const writer = documentWriter();
  const doc = book.pdf
    ? current || (openBook ? await openBook(book, read) : await openPDF(await read(book.pdf)))
    : null;
  try {
    for (const [i, page] of book.pages.entries()) {
      onPage?.(i + 1, book.pages.length);
      const source = page.num ? await doc.getPage(page.num) : null;
      try {
        const { width: w, height: h } = pageSize(source, page);
        if (!(w > 0 && h > 0)) throw Error("Invalid page size");
        const bg = await background(page, source, w, h, read);
        const ink = vectors(page, w, h);
        await onInk?.(i, ink.svg);
        writer.page(w, h, bg, ink.pdf);
      } finally {
        source?.cleanup();
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return writer.finish();
  } finally {
    if (doc && !current) await doc.destroy();
  }
}

// 1ページを1枚のJPEGにする。長い辺は1980ドット。
export async function portableImages(book, read, { current, onPage } = {}) {
  const blobs = [];
  for (const [i, page] of book.pages.entries()) {
    onPage?.(i + 1, book.pages.length);
    const source = page.num ? await current.getPage(page.num) : null;
    const { width, height } = pageSize(source, page);
    try {
      blobs.push((await background(page, source, width, height, read, true)).blob);
    } finally {
      // 読み終えたPDFのページの部品を、書き出しの間ためない。画面で描いている途中なら PDF.js が残す。
      source?.cleanup();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return blobs;
}
