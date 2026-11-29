/** True when the string is a real base64 JPEG (magic bytes FF D8 FF) within the size limit. */
export function isJpegDataUrl(v: unknown, maxChars: number): v is string {
  if (typeof v !== "string" || v.length > maxChars) return false;
  const m = v.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return false;
  const head = Buffer.from(m[1].slice(0, 8), "base64");
  return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
}
