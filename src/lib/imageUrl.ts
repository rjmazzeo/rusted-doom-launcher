import { ref } from "vue";

// doomwiki.org sometimes sits behind a Cloudflare bot challenge: an <img>
// request then gets a 403 HTML page with Cross-Origin-Resource-Policy:
// same-origin (logged as ERR_BLOCKED_BY_RESPONSE.NotSameOrigin). A backend
// proxy gets the same 403.
//
// So images load from doomwiki first, and the first failure switches every
// doomwiki image to the Wayback Machine's raw copy (`id_`) for the rest of the
// session. The flag is reactive, so images already rendered switch too. Each
// app start tries doomwiki again, so a lifted challenge is picked up.
//
// The Wayback timestamp isn't a fixed snapshot: it redirects to the capture
// closest to it, so a far-future one (9999) resolves to the newest successful
// capture and later crawls are picked up automatically.
const DOOMWIKI_IMAGE = /^https?:\/\/(www\.)?doomwiki\.org\/w\/images\//;
const WAYBACK_LATEST = "https://web.archive.org/web/9999id_/";

const doomwikiBlocked = ref(false);

export function displayImageUrl(url: string): string {
  return doomwikiBlocked.value && DOOMWIKI_IMAGE.test(url) ? WAYBACK_LATEST + url : url;
}

/**
 * `@error` handler for catalog images. An <img> can't see the HTTP status, so
 * any failure (4xx/5xx, network, cross-origin block) counts. A failed direct
 * doomwiki load switches doomwiki images to the Wayback Machine and returns
 * null (a retry is coming). Otherwise returns the src that failed for good.
 */
export function handleImageError(e: Event): string | null {
  // getAttribute, not .src: the raw value we set, not the normalized URL.
  const src = (e.target as HTMLImageElement).getAttribute("src");
  if (!src) return null;
  if (DOOMWIKI_IMAGE.test(src)) {
    doomwikiBlocked.value = true;
    return null;
  }
  return src;
}
