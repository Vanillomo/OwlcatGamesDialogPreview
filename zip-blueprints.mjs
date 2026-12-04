import fs from 'node:fs';
import { inflateRawSync } from 'node:zlib';

function read(fd, size, offset) {
  const data = Buffer.allocUnsafe(size);
  if (fs.readSync(fd, data, 0, size, offset) !== size) throw new Error('Truncated ZIP at ' + offset);
  return data;
}

export function* zipBlueprints(filename) {
  const fd = fs.openSync(filename, 'r');
  try {
    const length = fs.fstatSync(fd).size;
    const tailStart = Math.max(0, length - 65557);
    const tail = read(fd, length - tailStart, tailStart);
    let end = tail.length - 22;
    while (end >= 0 && !(tail.readUInt32LE(end) === 0x06054b50 && end + 22 + tail.readUInt16LE(end + 20) === tail.length)) end--;
    if (end < 0) throw new Error('ZIP directory not found');
    let count = tail.readUInt16LE(end + 10);
    let size = tail.readUInt32LE(end + 12);
    let start = tail.readUInt32LE(end + 16);
    if (count === 0xffff || size === 0xffffffff || start === 0xffffffff) {
      const locator = read(fd, 20, tailStart + end - 20);
      if (locator.readUInt32LE(0) !== 0x07064b50) throw new Error('ZIP64 locator not found');
      const directory = read(fd, 56, Number(locator.readBigUInt64LE(8)));
      if (directory.readUInt32LE(0) !== 0x06064b50) throw new Error('ZIP64 directory not found');
      count = Number(directory.readBigUInt64LE(32));
      size = Number(directory.readBigUInt64LE(40));
      start = Number(directory.readBigUInt64LE(48));
    }

    const catalog = read(fd, size, start);
    for (let entry = 0, cursor = 0; entry < count; entry++) {
      if (catalog.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Invalid ZIP directory entry ' + entry);
      const nameLength = catalog.readUInt16LE(cursor + 28);
      const extraLength = catalog.readUInt16LE(cursor + 30);
      const commentLength = catalog.readUInt16LE(cursor + 32);
      const member = catalog.toString('utf8', cursor + 46, cursor + 46 + nameLength);
      const method = catalog.readUInt16LE(cursor + 10);
      let compressedSize = catalog.readUInt32LE(cursor + 20);
      let offset = catalog.readUInt32LE(cursor + 42);
      if (compressedSize === 0xffffffff || offset === 0xffffffff) {
        const limit = cursor + 46 + nameLength + extraLength;
        for (let position = cursor + 46 + nameLength; position + 4 <= limit;) {
          const field = catalog.readUInt16LE(position);
          const length = catalog.readUInt16LE(position + 2);
          position += 4;
          if (field !== 1) { position += length; continue; }
          if (catalog.readUInt32LE(cursor + 24) === 0xffffffff) position += 8;
          if (compressedSize === 0xffffffff) {
            compressedSize = Number(catalog.readBigUInt64LE(position));
            position += 8;
          }
          if (offset === 0xffffffff) offset = Number(catalog.readBigUInt64LE(position));
          break;
        }
      }
      cursor += 46 + nameLength + extraLength + commentLength;
      if (!member.endsWith('.jbp')) continue;
      if (offset === 0xffffffff || compressedSize === 0xffffffff) throw new Error('Oversized ZIP member: ' + member);
      const header = read(fd, 30, offset);
      if (header.readUInt32LE(0) !== 0x04034b50) throw new Error('Invalid ZIP member: ' + member);
      const bytes = read(fd, compressedSize, offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28));
      if (method !== 0 && method !== 8) throw new Error('Unsupported ZIP compression method ' + method);
      yield [member, (method === 8 ? inflateRawSync(bytes) : bytes).toString('utf8').replace(/^\uFEFF/, '')];
    }
  } finally {
    fs.closeSync(fd);
  }
}
