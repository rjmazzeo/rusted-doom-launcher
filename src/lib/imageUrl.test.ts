import { describe, it, expect } from "vitest";
import { displayImageUrl, handleImageError } from "./imageUrl";

const DOOMWIKI = "https://doomwiki.org/w/images/e/e9/1000_lines_3_Title.png";
const WAYBACK = `https://web.archive.org/web/9999id_/${DOOMWIKI}`;
const OTHER = "https://i.imgur.com/abc.png";

const errorFor = (src: string) => ({ target: { getAttribute: () => src } }) as unknown as Event;

// Order matters: the doomwiki-blocked flag is module state for the session.
describe("image fallback", () => {
  it("loads doomwiki images directly at first", () => {
    expect(displayImageUrl(DOOMWIKI)).toBe(DOOMWIKI);
  });

  it("reports a non-doomwiki failure as final", () => {
    expect(handleImageError(errorFor(OTHER))).toBe(OTHER);
    expect(displayImageUrl(DOOMWIKI)).toBe(DOOMWIKI);
  });

  it("switches doomwiki images to the newest Wayback capture after a direct failure", () => {
    expect(handleImageError(errorFor(DOOMWIKI))).toBeNull();
    expect(displayImageUrl(DOOMWIKI)).toBe(WAYBACK);
  });

  it("reports a failed Wayback load as final", () => {
    expect(handleImageError(errorFor(WAYBACK))).toBe(WAYBACK);
  });

  it("leaves other URLs alone", () => {
    for (const url of [OTHER, "data:image/png;base64,AAAA", "https://doomwiki.org/wiki/Sunlust"]) {
      expect(displayImageUrl(url)).toBe(url);
    }
  });
});
