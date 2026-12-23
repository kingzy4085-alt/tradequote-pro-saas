// Structural check for a drawn signature PNG, shared by the portal page (browser)
// and the portal API (server). No node imports: the decision form uses it too.
//
// The old check was a regex on the data-URL prefix, so an 8-byte PNG header with
// no image at all ("data:image/png;base64,iVBORw0KGgo=") counted as a signature,
// as did a 1x1 canvas. This walks the PNG chunks instead: a real IHDR with
// plausible canvas dimensions, at least one IDAT, and a closing IEND, with every
// chunk length inside the file. It does not decode pixels (no image library);
// the decision form separately checks the drawing actually has ink spread
// across the box before it will send.

export const MAX_SIGNATURE_LENGTH = 300_000;

// The signature box is h-40 (160 CSS px) and as wide as the proposal column;
// devicePixelRatio scales both. These bounds leave generous room either way
// while refusing a dot-sized or absurdly large canvas.
export const SIGNATURE_MIN_WIDTH = 120;
export const SIGNATURE_MAX_WIDTH = 4096;
export const SIGNATURE_MIN_HEIGHT = 60;
export const SIGNATURE_MAX_HEIGHT = 1024;

const PREFIX = 'data:image/png;base64,';
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export interface SignaturePng {
  width: number;
  height: number;
  /** Decoded byte length of the PNG file. */
  bytes: number;
}

function decodeBase64(text: string): Uint8Array | null {
  try {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** The PNG inside a signature data URL, or null when it is not a plausible drawn signature. */
export function parseSignaturePng(value: unknown): SignaturePng | null {
  if (typeof value !== 'string' || value.length > MAX_SIGNATURE_LENGTH || !value.startsWith(PREFIX)) return null;
  const encoded = value.slice(PREFIX.length);
  // Canonical base64: whole groups of four, padding only at the end. A canvas
  // always produces this; a hand-trimmed string does not.
  if (!encoded || encoded.length % 4 !== 0 || !BASE64.test(encoded)) return null;
  const png = decodeBase64(encoded);
  if (!png || png.length < PNG_MAGIC.length + 8) return null;
  for (let i = 0; i < PNG_MAGIC.length; i++) if (png[i] !== PNG_MAGIC[i]) return null;

  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let offset = PNG_MAGIC.length;
  let width = 0;
  let height = 0;
  let seenIdat = false;
  let seenIend = false;
  let first = true;
  while (offset + 8 <= png.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(png[offset + 4], png[offset + 5], png[offset + 6], png[offset + 7]);
    // Chunk body plus its CRC must fit inside the file.
    if (offset + 12 + length > png.length) return null;
    if (first && type !== 'IHDR') return null;
    if (type === 'IHDR') {
      if (!first || length !== 13) return null;
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
    } else if (type === 'IDAT') {
      if (length === 0) return null;
      seenIdat = true;
    } else if (type === 'IEND') {
      if (length !== 0) return null;
      seenIend = true;
      offset += 12 + length;
      break;
    }
    first = false;
    offset += 12 + length;
  }
  // IEND must be the end of the file: nothing rides along after the image.
  if (!seenIdat || !seenIend || offset !== png.length) return null;
  if (width < SIGNATURE_MIN_WIDTH || width > SIGNATURE_MAX_WIDTH) return null;
  if (height < SIGNATURE_MIN_HEIGHT || height > SIGNATURE_MAX_HEIGHT) return null;
  return { width, height, bytes: png.length };
}

export const isPortalSignature = (value: unknown): value is string => parseSignaturePng(value) !== null;
