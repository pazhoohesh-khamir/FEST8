/* Read ZIP metadata without inflating or executing any entry. */
async function readZip(blob) {
  const fail = () => { throw new Error('ساختار ZIP ناقص یا نامعتبر است.'); };
  const unsupported = () => { throw new Error('ZIP رمزدار، چندبخشی، ZIP64 و نام‌گذاری غیر UTF-8 پشتیبانی نمی‌شوند. پوشه اثر را انتخاب کنید.'); };
  async function view(start, end) {
    return new DataView(await blob.slice(start, end).arrayBuffer());
  }
  const tailStart = Math.max(0, blob.size - 65557);
  const tail = await view(tailStart, blob.size);
  let end = tail.byteLength - 22;
  for (; end >= 0; end--) {
    if (tail.getUint32(end, true) === 0x06054b50 &&
        end + 22 + tail.getUint16(end + 20, true) === tail.byteLength) break;
  }
  if (end < 0) fail();

  const count = tail.getUint16(end + 10, true);
  const directorySize = tail.getUint32(end + 12, true);
  const directoryStart = tail.getUint32(end + 16, true);
  if (tail.getUint16(end + 4, true) || tail.getUint16(end + 6, true) ||
      tail.getUint16(end + 8, true) !== count || count === 65535 ||
      directorySize === 0xffffffff || directoryStart === 0xffffffff) unsupported();
  if (count > 20000 || directorySize > 16 * 1024 * 1024) {
    throw new Error('فهرست ZIP بیش از ظرفیت بررسی است. پوشه اثر را انتخاب کنید.');
  }
  if (directoryStart + directorySize !== tailStart + end) fail();

  const directory = await view(directoryStart, directoryStart + directorySize);
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const names = new Map();
  const files = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > directorySize || directory.getUint32(cursor, true) !== 0x02014b50) fail();
    const flags = directory.getUint16(cursor + 8, true);
    const compressed = directory.getUint32(cursor + 20, true);
    const size = directory.getUint32(cursor + 24, true);
    const nameLength = directory.getUint16(cursor + 28, true);
    const extraLength = directory.getUint16(cursor + 30, true);
    const commentLength = directory.getUint16(cursor + 32, true);
    const disk = directory.getUint16(cursor + 34, true);
    const host = directory.getUint8(cursor + 5);
    const type = directory.getUint32(cursor + 38, true) >>> 28;
    const offset = directory.getUint32(cursor + 42, true);
    const next = cursor + 46 + nameLength + extraLength + commentLength;

    if ((flags & 0x2041) || disk || [size, compressed, offset].includes(0xffffffff)) unsupported();
    if (next > directorySize || offset + 30 + nameLength + compressed > directoryStart) fail();
    let name;
    try {
      name = decoder.decode(new Uint8Array(directory.buffer, cursor + 46, nameLength));
    } catch {
      unsupported();
    }
    cursor = next;
    const folder = name.endsWith('/');
    const path = (folder ? name.slice(0, -1) : name).normalize('NFC');
    if (/[:\\\u0000-\u001f\u007f]/u.test(path) ||
        path.split('/').some(part => !part || part === '.' || part === '..') ||
        names.has(path) || (host === 3 && type !== 0 && type !== 4 && type !== 8)) {
      throw new Error('ZIP دارای مسیر نامعتبر، پیوند یا نام تکراری است.');
    }
    names.set(path, folder);
    if (!folder) files.push({ path, size });
  }
  if (cursor !== directorySize) fail();
  for (const path of names.keys()) {
    const parts = path.split('/');
    while (parts.length > 1) {
      parts.pop();
      if (names.get(parts.join('/')) === false) fail();
    }
  }
  return files;
}

if (typeof module !== 'undefined') module.exports = { readZip };
