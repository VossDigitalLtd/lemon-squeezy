import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { checkPhotoUrl, preparePhoto, MAX_PHOTO_SIDE } from '@/lib/mcp/photo';

describe('photo links', () => {
  it('allows https links to public hosts', () => {
    expect(checkPhotoUrl('https://files.oaiusercontent.com/file-abc?sig=1')).toBeInstanceOf(URL);
  });
  it('refuses anything else', () => {
    for (const bad of ['http://example.com/a.jpg', 'ftp://x/y', 'not a link', 'https://localhost/a.jpg', 'https://127.0.0.1/a.jpg', 'https://[::1]/a.jpg', 'https://169.254.169.254/latest', 'https://db.internal/x']) {
      expect(typeof checkPhotoUrl(bad)).toBe('string');
    }
  });
});

describe('preparing a photo', () => {
  it('shrinks it, makes a JPEG and drops its metadata, including GPS', async () => {
    const original = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#f5c518' } })
      .withExif({ IFD0: { Make: 'Phone', Copyright: 'x' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '54/1 58/1 0/1' } })
      .jpeg()
      .toBuffer();
    expect((await sharp(original).metadata()).exif).toBeDefined();

    const prepared = await preparePhoto(original);
    if (typeof prepared === 'string') throw new Error(prepared);
    const meta = await sharp(prepared.data).metadata();
    expect(meta.format).toBe('jpeg');
    expect(Math.max(meta.width!, meta.height!)).toBe(MAX_PHOTO_SIDE);
    expect(meta.exif).toBeUndefined();
  });

  it('turns a sideways phone photo upright', async () => {
    const sideways = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#fff' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const prepared = await preparePhoto(sideways);
    if (typeof prepared === 'string') throw new Error(prepared);
    expect([prepared.width, prepared.height]).toEqual([200, 300]);
  });

  it('refuses a file that is not an image', async () => {
    expect(typeof (await preparePhoto(Buffer.from('<html>not a photo</html>')))).toBe('string');
  });
});
