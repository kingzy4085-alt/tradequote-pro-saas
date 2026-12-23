// What a file really is, from its first bytes. An extension and a browser-reported type can say
// anything: a program renamed "plan.pdf" and uploaded straight to storage with a PDF type passes
// every name/type check, and the bucket's allowed types only see the claimed type too. So before a
// file is recorded, the server reads its head and checks the bytes agree with the extension.
// This is a format check, not a virus scan: a real PDF or Word file can still carry something
// hostile, and nothing here claims otherwise (docs/attachments.md).

/** A picture larger than this is refused: a small compressed file can expand to gigabytes in a browser tab. */
export const MAX_IMAGE_PIXELS = 200_000_000;
export const MAX_IMAGE_DIMENSION = 100_000;

export type ImageFormat = 'png' | 'jpeg' | 'webp';

export interface ImageHead {
  format: ImageFormat;
  /** Null when the size sits past the bytes read (a JPEG with very large header segments). */
  width: number | null;
  height: number | null;
  /** The head carries an EXIF block, which can hold where a photo was taken. It is kept, not stripped. */
  hasExif: boolean;
}

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));
const startsWith = (bytes: Uint8Array, prefix: readonly number[]) =>
  bytes.length >= prefix.length && prefix.every((b, i) => bytes[i] === b);
const be32 = (b: Uint8Array, at: number) => b[at] * 0x1000000 + ((b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]);
const be16 = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const le24 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);

function pngHead(bytes: Uint8Array): ImageHead | null {
  if (!startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return null;
  if (bytes.length < 24 || ascii(bytes, 12, 4) !== 'IHDR') return { format: 'png', width: null, height: null, hasExif: false };
  let hasExif = false;
  // Walk the chunks that fit in the head, looking for the EXIF chunk
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = be32(bytes, at);
    const kind = ascii(bytes, at + 4, 4);
    if (kind === 'eXIf') hasExif = true;
    if (kind === 'IDAT' || length > bytes.length) break;
    at += 12 + length;
  }
  return { format: 'png', width: be32(bytes, 16), height: be32(bytes, 20), hasExif };
}

function jpegHead(bytes: Uint8Array): ImageHead | null {
  if (!startsWith(bytes, [0xff, 0xd8, 0xff])) return null;
  let hasExif = false;
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) break;
    let marker = bytes[at + 1];
    while (marker === 0xff && at + 2 < bytes.length) marker = bytes[++at + 1]; // padding
    if (marker === 0xda || marker === 0xd9) break; // picture data, or the end: no size found
    if (marker >= 0xd0 && marker <= 0xd8) { at += 2; continue; } // standalone markers carry no length
    const length = be16(bytes, at + 2);
    if (length < 2) break;
    if (marker === 0xe1 && ascii(bytes, at + 4, 4) === 'Exif') hasExif = true;
    // Start of frame (not the Huffman/JPGn/DAC markers that share the range): precision, height, width
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc && at + 9 <= bytes.length) {
      return { format: 'jpeg', width: be16(bytes, at + 7), height: be16(bytes, at + 5), hasExif };
    }
    at += 2 + length;
  }
  return { format: 'jpeg', width: null, height: null, hasExif };
}

function webpHead(bytes: Uint8Array): ImageHead | null {
  if (bytes.length < 21 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return null;
  const chunk = ascii(bytes, 12, 4);
  if (chunk === 'VP8X' && bytes.length >= 30) {
    return { format: 'webp', width: le24(bytes, 24) + 1, height: le24(bytes, 27) + 1, hasExif: (bytes[20] & 0x08) !== 0 };
  }
  if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
    return { format: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, hasExif: false };
  }
  if (chunk === 'VP8 ' && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
    const le16 = (at: number) => bytes[at] | (bytes[at + 1] << 8);
    return { format: 'webp', width: le16(26) & 0x3fff, height: le16(28) & 0x3fff, hasExif: false };
  }
  return { format: 'webp', width: null, height: null, hasExif: false };
}

/** The picture a head of bytes really is, or null when it is none of PNG, JPEG and WEBP. */
export function sniffImageHead(bytes: Uint8Array): ImageHead | null {
  return pngHead(bytes) ?? jpegHead(bytes) ?? webpHead(bytes);
}

/** Why a picture's size is refused, or null when it may be kept. Unknown sizes pass: the format matched. */
export function imageSizeProblem(image: ImageHead, maxPixels = MAX_IMAGE_PIXELS): string | null {
  if (image.width === null || image.height === null) return null;
  if (image.width <= 0 || image.height <= 0) return 'that picture has no size';
  if (image.width > MAX_IMAGE_DIMENSION || image.height > MAX_IMAGE_DIMENSION || image.width * image.height > maxPixels) {
    return `that picture is ${image.width} by ${image.height} pixels, which is too large to open safely`;
  }
  return null;
}

// Programs and scripts, whatever the extension claims: Windows, Linux and Mac executables, and a
// shell script. Markup is checked per kind below, because a text file may legitimately quote it.
const EXECUTABLE_HEADS: readonly (readonly number[])[] = [
  [0x4d, 0x5a], // MZ
  [0x7f, 0x45, 0x4c, 0x46], // ELF
  [0xfe, 0xed, 0xfa, 0xce], [0xfe, 0xed, 0xfa, 0xcf], [0xce, 0xfa, 0xed, 0xfe], [0xcf, 0xfa, 0xed, 0xfe], // Mach-O
  [0x23, 0x21], // #!
];

export type HeadCheck = { ok: true; image: ImageHead | null } | { ok: false; error: string };

/**
 * Whether the first bytes of a file agree with its extension. `bytes` is the head of the file (the
 * route reads up to ATTACHMENT_HEAD_BYTES); a short file simply gives a short head.
 */
export function checkFileHead(ext: string, bytes: Uint8Array): HeadCheck {
  const bad = (what: string): HeadCheck => ({ ok: false, error: `does not look like a real .${ext} file (${what})` });
  if (bytes.length === 0) return bad('it is empty');
  if (EXECUTABLE_HEADS.some((head) => startsWith(bytes, head))) return bad('it is a program or script');

  switch (ext) {
    case 'pdf': {
      // The header belongs at the start; readers tolerate up to 1024 bytes of junk before it
      const head = ascii(bytes, 0, Math.min(bytes.length, 1024));
      return head.includes('%PDF-') ? { ok: true, image: null } : bad('no PDF header');
    }
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'webp': {
      const image = sniffImageHead(bytes);
      const want: ImageFormat = ext === 'jpg' || ext === 'jpeg' ? 'jpeg' : ext;
      if (!image || image.format !== want) return bad(image ? `it is really a ${image.format.toUpperCase()} picture` : 'it is not that kind of picture');
      const problem = imageSizeProblem(image);
      return problem ? { ok: false, error: problem } : { ok: true, image };
    }
    case 'docx':
    case 'xlsx':
      // Both are ZIP packages. What is inside is Word's and Excel's to judge when the file is
      // opened as a download; a macro file renamed .docx does not gain macros by the rename.
      return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) ? { ok: true, image: null } : bad('Word and Excel files are ZIP packages');
    case 'dwg':
      return /^AC10\d\d/.test(ascii(bytes, 0, 6)) ? { ok: true, image: null } : bad('no AutoCAD drawing header');
    case 'dxf': {
      const head = ascii(bytes, 0, Math.min(bytes.length, 8192));
      if (head.startsWith('AutoCAD Binary DXF')) return { ok: true, image: null };
      return head.includes('SECTION') && /(ENTITIES|HEADER|\$ACADVER)/.test(head) ? { ok: true, image: null } : bad('no DXF sections');
    }
    case 'txt':
    case 'csv': {
      if (bytes.includes(0)) return bad('it holds binary data');
      // A web page or script renamed .txt would be served as text; refuse the markup itself.
      // Quoting markup later in the file is fine, so only the start is judged.
      const start = ascii(bytes, 0, Math.min(bytes.length, 512)).replace(/^\uFEFF/, '').trimStart().toLowerCase();
      if (/^<!doctype\s+html|^<html[\s>]|^<script[\s>]|^<svg[\s>]|^<\?xml[^>]*<svg[\s>]/.test(start)) {
        return bad('it is a web page or script, not text');
      }
      return { ok: true, image: null };
    }
    default:
      return bad('that kind of file cannot be attached');
  }
}

/**
 * A name with the characters that can disguise it taken out: controls, zero-width and
 * direction-changing marks (which can make "plan.pdf" display as another extension), and half of a
 * broken surrogate pair, which would make encodeURIComponent throw on a download link.
 */
export function stripUnsafeNameChars(name: string): string {
  let out = '';
  for (let i = 0; i < name.length; i++) {
    const code = name.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = name.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) { out += name[i] + name[i + 1]; i++; }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) continue;
    if (code >= 0x200b && code <= 0x200f) continue;
    if (code >= 0x202a && code <= 0x202e) continue;
    if (code >= 0x2066 && code <= 0x2069) continue;
    if (code === 0xfeff || code === 0x2060 || code === 0x00ad) continue;
    out += name[i];
  }
  return out;
}
