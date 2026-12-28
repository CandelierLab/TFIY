// What a browser will meet in an MP4: we only read its table of contents.
import * as fs from 'node:fs';

export interface Video {
  /** Width / height, as it is shown. */
  ratio?: number;
  /** It plays in all browsers: H.264, 8 bits, 4:2:0. */
  safe: boolean;
}

const known = new Map<string, { key: string; video: Video }>();

export function readVideo(file: string): Video {
  const { mtimeMs, size } = fs.statSync(file);
  const key = `${mtimeMs} ${size}`;
  const last = known.get(file);
  if (last?.key === key) return last.video;
  let video: Video = { safe: false };
  try {
    if (/\.(?:mp4|m4v)$/i.test(file)) video = describe(contents(file, size));
  } catch {
    // Not an MP4, whatever its name says.
  }
  known.set(file, { key, video });
  return video;
}

/** The `moov` box, that describes the tracks. */
function contents(file: string, size: number): Buffer {
  const descriptor = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(16);
    for (let at = 0; at < size; ) {
      fs.readSync(descriptor, head, 0, 16, at);
      const short = head.readUInt32BE(0);
      const [length, start] = short === 1 ? [Number(head.readBigUInt64BE(8)), 16] : [short || size - at, 8];
      if (head.toString('latin1', 4, 8) === 'moov') {
        const box = Buffer.alloc(length - start);
        fs.readSync(descriptor, box, 0, box.length, at + start);
        return box;
      }
      if (length < 8) break;
      at += length;
    }
  } finally {
    fs.closeSync(descriptor);
  }
  throw new Error('No table of contents');
}

/** The boxes of this name, at the end of this path. */
function boxes(inside: Buffer, [name, ...rest]: string[]): Buffer[] {
  const found: Buffer[] = [];
  for (let at = 0; at + 8 <= inside.length; ) {
    const length = inside.readUInt32BE(at);
    if (length < 8) break;
    if (inside.toString('latin1', at + 4, at + 8) === name) found.push(inside.subarray(at + 8, at + length));
    at += length;
  }
  return rest.length ? found.flatMap((one) => boxes(one, rest)) : found;
}

function describe(moov: Buffer): Video {
  for (const track of boxes(moov, ['trak'])) {
    if (boxes(track, ['mdia', 'hdlr'])[0]?.toString('latin1', 8, 12) !== 'vide') continue;
    const header = boxes(track, ['tkhd'])[0]!;
    const matrix = header[0] === 1 ? 52 : 40;
    const [width, height] = [header.readUInt32BE(matrix + 36), header.readUInt32BE(matrix + 40)];
    const turned = header.readUInt32BE(matrix) === 0;
    const ratio = turned ? height / width : width / height;
    const sample = boxes(track, ['mdia', 'minf', 'stbl', 'stsd'])[0]!;
    const codec = sample.toString('latin1', 12, 16);
    const profile = sample[sample.indexOf('avcC') + 5]!;
    return { ...(ratio > 0 && Number.isFinite(ratio) ? { ratio: +ratio.toFixed(5) } : {}), safe: /^avc[13]$/.test(codec) && profile <= 100 };
  }
  return { safe: false };
}
