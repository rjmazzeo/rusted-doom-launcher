import { z } from "zod";

// Per-WAD launch options the user sets on top of the catalog entry. Every
// field is optional; an absent field means "use the global default".
export const WadOverrideSchema = z.object({
  // Absolute engine path; absent = the default engine from Settings.
  enginePath: z.string().min(1).optional(),
  // Exact gameplay-mod slugs for this WAD; absent = the Mods tab's active set.
  // An empty array is meaningful: "no mods for this WAD".
  mods: z.array(z.string()).optional(),
  // Appended after the entry's own extraArgs, one argv token per element.
  extraArgs: z.array(z.string()).optional(),
});

export type WadOverride = z.infer<typeof WadOverrideSchema>;
export type WadOverrides = Record<string, WadOverride>;

export function isEmptyOverride(o: WadOverride): boolean {
  return o.enginePath === undefined
    && o.mods === undefined
    && (o.extraArgs === undefined || o.extraArgs.length === 0);
}

/** Validate the stored map, dropping (and logging) malformed entries so one
 * bad record can't wipe every other WAD's options. */
export function parseWadOverrides(raw: unknown): WadOverrides {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    console.error("[wadOverrides] Expected an object, got:", raw);
    return {};
  }
  const out: WadOverrides = {};
  for (const [slug, value] of Object.entries(raw)) {
    const result = WadOverrideSchema.safeParse(value);
    if (result.success) {
      if (!isEmptyOverride(result.data)) out[slug] = result.data;
    } else {
      console.error(`[wadOverrides] Invalid options for ${slug}:`, result.error.issues, value);
    }
  }
  return out;
}

/** Mod slugs to layer into a launch of `slug`. */
export function resolveModSlugs(override: WadOverride | undefined, activeMods: string[]): string[] {
  return override?.mods ?? activeMods;
}

/** Engine to launch `slug` with, or null when nothing is configured. */
export function resolveEnginePath(override: WadOverride | undefined, defaultEngine: string | null): string | null {
  return override?.enginePath ?? defaultEngine;
}

/** Drop references the predicates reject. Returns a new map, or null when
 * nothing changed (so callers can skip a save). */
export function pruneOverrides(
  overrides: WadOverrides,
  keep: { engine?: (path: string) => boolean; mod?: (slug: string) => boolean },
): WadOverrides | null {
  let changed = false;
  const out: WadOverrides = {};
  for (const [slug, o] of Object.entries(overrides)) {
    const next: WadOverride = { ...o };
    if (next.enginePath !== undefined && keep.engine && !keep.engine(next.enginePath)) {
      delete next.enginePath;
      changed = true;
    }
    if (next.mods !== undefined && keep.mod) {
      const mods = next.mods.filter(keep.mod);
      if (mods.length !== next.mods.length) {
        next.mods = mods;
        changed = true;
      }
    }
    if (isEmptyOverride(next)) {
      changed = true;
      continue;
    }
    out[slug] = next;
  }
  return changed ? out : null;
}
