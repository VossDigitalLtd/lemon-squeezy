import sharp from 'sharp';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Recipe photos sent through the connector.
 *
 * ChatGPT hands the tool a photo from the chat as a short-lived download
 * link; other assistants can pass a public image link. Either way the photo
 * is fetched, turned the right way up, resized, saved as a JPEG with its
 * metadata (including any GPS location) removed, and stored like a photo
 * uploaded in the admin.
 */

export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
/** Longest side once resized; larger than any place the site shows it */
export const MAX_PHOTO_SIDE = 2400;
const BUCKET = 'recipe-images';

/** Only https links to public hosts: never this server, a private network or a bare IP address */
export function checkPhotoUrl(raw: string): URL | string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'That photo link isn’t a web address.';
  }
  if (url.protocol !== 'https:') return 'The photo link must start with https://.';
  const host = url.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^[\d.]+$/.test(host) ||
    host.includes(':') ||
    host.startsWith('[')
  ) {
    return 'That photo link can’t be used.';
  }
  return url;
}

/** Download a photo, refusing anything that isn't an image or is too big */
export async function downloadPhoto(raw: string): Promise<Buffer | string> {
  const url = checkPhotoUrl(raw);
  if (typeof url === 'string') return url;

  let res: Response;
  try {
    res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
  } catch {
    return 'Couldn’t download the photo. If it came from the chat, send it again.';
  }
  if (!res.ok) return `Couldn’t download the photo (error ${res.status}). If it came from the chat, send it again.`;
  if (Number(res.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES) return 'That photo is over 20 MB.';

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  if (!reader) return 'Couldn’t download the photo.';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_PHOTO_BYTES) {
      await reader.cancel();
      return 'That photo is over 20 MB.';
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Upright, at most MAX_PHOTO_SIDE on its longest side, JPEG, no metadata */
export async function preparePhoto(input: Buffer): Promise<{ data: Buffer; width: number; height: number } | string> {
  try {
    const { data, info } = await sharp(input, { failOn: 'error' })
      .rotate() // apply the camera's orientation before the metadata goes
      .resize({ width: MAX_PHOTO_SIDE, height: MAX_PHOTO_SIDE, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer({ resolveWithObject: true }); // sharp keeps no metadata unless asked
    return { data, width: info.width, height: info.height };
  } catch {
    return 'That file isn’t a photo the site can use (JPEG, PNG, WebP or GIF).';
  }
}

/** Store a prepared photo; returns its path in the recipe-images bucket */
export async function storePhoto(admin: SupabaseClient, data: Buffer): Promise<string | { error: string }> {
  const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
  const { error } = await admin.storage.from(BUCKET).upload(path, data, {
    contentType: 'image/jpeg',
    cacheControl: '31536000',
    upsert: false,
  });
  return error ? { error: 'Couldn’t save the photo.' } : path;
}
