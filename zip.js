// Standard ZIP32, STORE only. Blob slices keep large PDFs out of the JS heap.
// Restore accepts the exact subset written here, never extracts paths to disk.
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
const check = (ok) => {
  if (!ok) throw Error("Invalid ZIP");
};
const chunk = 1024 * 1024;
// 添付は親ZIPを参照するBlobのまま連結・永続化しない。
// CRCを計算した同じバイト列から、1 MiBずつ独立したBlobを作る。
async function scan(blob, detach = false, rejectZip = detach) {
  const parts = detach ? [] : null;
  let crc = -1;
  for (let i = 0; i < blob.size; i += chunk) {
    const bytes = new Uint8Array(await blob.slice(i, i + chunk).arrayBuffer());
    check(bytes.length === Math.min(chunk, blob.size - i));
    // 検査だけのときも同じ先頭バイトを確認し、添付は複製しない。
    if (
      rejectZip &&
      !i &&
      bytes[0] === 80 &&
      bytes[1] === 75 &&
      bytes[2] === 3 &&
      bytes[3] === 4
    )
      throw Error("Unexpected ZIP attachment");
    if (parts) parts.push(new Blob([bytes]));
    for (let j = 0; j < bytes.length; j++)
      crc = table[(crc ^ bytes[j]) & 255] ^ (crc >>> 8);
  }
  const copy = parts ? new Blob(parts, { type: blob.type }) : blob;
  check(copy.size === blob.size);
  return { blob: copy, crc: (crc ^ -1) >>> 0 };
}
export async function detachedAttachment(blob, expected) {
  check(blob?.size);
  const copy = await scan(blob, true);
  if (expected !== undefined) check(copy.crc === expected);
  return copy.blob;
}
export async function entry(name, blob, detach = false) {
  check(/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.[a-z0-9]+$/.test(name));
  check(name.length < 256 && blob.size > 0 && blob.size < 0xffffffff);
  return {
    name,
    ...(await scan(
      blob,
      detach,
      detach || name.startsWith("images/") || name.startsWith("original/"),
    )),
  };
}
function header({ name, blob, crc }, offset, central) {
  const start = central ? 46 : 30;
  const v = new DataView(new ArrayBuffer(start + name.length));
  v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
  const n = central ? 2 : 0;
  if (central) {
    v.setUint16(4, 20, true);
    v.setUint32(42, offset, true);
  }
  v.setUint16(n + 4, 20, true);
  v.setUint16(n + 12, 33, true); // DOS date 1980-01-01
  v.setUint32(n + 14, crc, true);
  v.setUint32(n + 18, blob.size, true);
  v.setUint32(n + 22, blob.size, true);
  v.setUint16(n + 26, name.length, true);
  new Uint8Array(v.buffer, start).set(new TextEncoder().encode(name));
  return v.buffer;
}
export function zip(entries) {
  const parts = [],
    directory = [],
    names = new Set();
  let offset = 0,
    size = 0;
  check(entries.length > 0 && entries.length < 65535);
  for (const item of entries) {
    check(!names.has(item.name));
    names.add(item.name);
    const local = header(item, offset, false);
    const record = header(item, offset, true);
    directory.push(record);
    parts.push(local, item.blob);
    offset += local.byteLength + item.blob.size;
    size += record.byteLength;
  }
  check(offset + size + 22 < 0xffffffff);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const file = new Blob([...parts, ...directory, end.buffer], {
    type: "application/zip",
  });
  check(file.size === offset + size + 22);
  return file;
}
export async function unzip(file, checksums) {
  check(file.size >= 22 && file.size < 0xffffffff);
  const end = new DataView(await file.slice(-22).arrayBuffer());
  const count = end.getUint16(10, true),
    start = end.getUint32(16, true);
  check(end.getUint32(0, true) === 0x06054b50 && end.getUint32(4, true) === 0);
  check(count && count === end.getUint16(8, true) && !end.getUint16(20, true));
  check(start + end.getUint32(12, true) === file.size - 22);
  check(end.getUint32(12, true) <= count * (46 + 255));
  const dir = new DataView(await file.slice(start, -22).arrayBuffer());
  let pos = 0,
    offset = 0;
  const result = new Map();
  const same = (a, b) => a.length === b.length && a.every((v, i) => b[i] === v);
  for (let i = 0; i < count; i++) {
    const len = dir.getUint16(pos + 28, true);
    const name = new TextDecoder().decode(
      new Uint8Array(dir.buffer, pos + 46, len),
    );
    const size = dir.getUint32(pos + 24, true);
    const from = offset + 30 + len;
    check(!result.has(name) && from + size <= start);
    const blob = file.slice(from, from + size);
    const item = await entry(name, blob);
    const local = new Uint8Array(await file.slice(offset, from).arrayBuffer());
    check(same(local, new Uint8Array(header(item, offset, false))));
    check(
      same(
        new Uint8Array(dir.buffer, pos, 46 + len),
        new Uint8Array(header(item, offset, true)),
      ),
    );
    checksums?.set(name, item.crc);
    result.set(name, blob);
    pos += 46 + len;
    offset = from + size;
  }
  check(offset === start && pos === dir.byteLength);
  return result;
}
