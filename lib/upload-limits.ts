// Vercel refuses a request body over 4.5 MB before our code runs, so a bigger file can only be caught in the browser.
export const MAX_UPLOAD_BYTES = 4_000_000;

/** True when these files together are too big to send in one request. */
export const tooBigToUpload = (files: readonly { size: number }[]) => files.reduce((sum, f) => sum + f.size, 0) > MAX_UPLOAD_BYTES;
