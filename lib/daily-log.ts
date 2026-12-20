import { z } from 'zod';
import { SignatureImage, SignerName } from './signature';

export const JOB_PHOTOS_BUCKET = 'job-photos';
export const MAX_PHOTOS = 50;
/** The bucket refuses anything larger (20261101000100_job_photos_storage.sql). */
export const MAX_JOB_PHOTO_BYTES = 10 * 1024 * 1024;
/**
 * How long a signed link to a job photo works. A signed link is a bearer link: anyone holding it
 * can open the photo until it expires, even after the uploader's access ends or the company closes
 * (for a file storage would not let closure remove). Ten minutes, like the logo, not an hour: long
 * enough for a page or print view to load its photos, short enough to bound a leaked link. The
 * editors ask for a fresh link for any photo they do not already show.
 */
export const JOB_PHOTO_LINK_SECONDS = 600;

export interface JobPhotoType {
  contentType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic';
  ext: 'jpg' | 'png' | 'webp' | 'heic';
}

const startsWith = (bytes: Uint8Array, sig: number[], offset = 0) => bytes.length >= offset + sig.length && sig.every((b, i) => bytes[offset + i] === b);
const ascii = (bytes: Uint8Array, offset: number, text: string) => startsWith(bytes, [...text].map((c) => c.charCodeAt(0)), offset);
// ISO-BMFF brands the bucket's image/heic covers. HEIF stills (mif1/mif2) are what some phones
// write; sequence brands (msf1) and HEVC video brands are not photos and stay out.
const HEIC_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'mif1', 'mif2']);

/**
 * What a job photo really is, from its first bytes — the same four types the bucket accepts. The
 * file name and the browser's stated type can say anything, and storage only checks the declared
 * type, so the editors sniff before uploading and store the file under the sniffed type. This runs
 * in the browser (photos upload straight to storage, never through this server), so it stops
 * mislabelled and accidental files; it is not a server-side guarantee against a signed-in user
 * calling storage directly with their own session. See docs/company-closure.md.
 */
export function sniffJobPhotoType(bytes: Uint8Array): JobPhotoType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { contentType: 'image/jpeg', ext: 'jpg' };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { contentType: 'image/png', ext: 'png' };
  if (ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')) return { contentType: 'image/webp', ext: 'webp' };
  if (bytes.length >= 12 && ascii(bytes, 4, 'ftyp')) {
    const brand = String.fromCharCode(...bytes.slice(8, 12)).toLowerCase();
    if (HEIC_BRANDS.has(brand)) return { contentType: 'image/heic', ext: 'heic' };
  }
  return null;
}

/** Why a chosen file can't be a job photo, from its size and first bytes. Null if it may be. */
export function jobPhotoProblem(size: number, head: Uint8Array): { type: JobPhotoType } | { problem: string } {
  if (size === 0) return { problem: 'That file is empty.' };
  if (size > MAX_JOB_PHOTO_BYTES) return { problem: 'That photo is over 10 MB. Save it smaller and try again.' };
  const type = sniffJobPhotoType(head);
  if (!type) return { problem: 'That file is not a JPEG, PNG, WEBP or HEIC photo, whatever its name says.' };
  return { type };
}

/** Storage folder for one log's photos. The database only accepts photo paths inside it. */
export const photoFolder = (companyId: string, logId: string) => `${companyId}/daily-logs/${logId}/`;

export const DailyLogAction = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('photos'),
    photos: z.array(z.string().max(300)).max(MAX_PHOTOS, `A log can have up to ${MAX_PHOTOS} photos`),
  }),
  z.object({
    action: z.literal('sign'),
    signed_by: SignerName,
    signature: SignatureImage,
  }),
  z.object({ action: z.literal('reopen') }),
]);
export type DailyLogAction = z.infer<typeof DailyLogAction>;
