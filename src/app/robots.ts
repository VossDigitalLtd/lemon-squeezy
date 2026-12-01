import type { MetadataRoute } from 'next';

/**
 * The site isn't meant to be in search engines: crawlers are asked to stay
 * away, and every response also carries "noindex" (next.config.ts and the
 * root layout), so a page found through a link elsewhere still isn't listed.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', disallow: '/' }],
  };
}
