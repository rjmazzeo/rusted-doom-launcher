// GZDoom-family engines. They share one command line (-iwad, -file,
// -savedir, +map …), so any of them can launch any WAD the launcher builds a
// command for. Keep in sync with validate_engine_path in src-tauri/src/lib.rs.
const ENGINE_FAMILY: { stem: string; label: string }[] = [
  { stem: "uzdoom", label: "UZDoom" },
  { stem: "gzdoom", label: "GZDoom" },
  { stem: "vkdoom", label: "VKDoom" },
  { stem: "lzdoom", label: "LZDoom" },
];

function fileStem(path: string): string {
  const base = (path.split(/[\\/]/).pop() ?? path).toLowerCase();
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot) : base;
}

/** True when the file name (not a parent folder) names a supported engine. */
export function isEnginePath(path: string): boolean {
  if (isLauncherScript(path)) return false;
  const stem = fileStem(path);
  return ENGINE_FAMILY.some(e => stem.includes(e.stem));
}

/**
 * Batch/shell launchers shipped next to some engines (gzdoom-rt's
 * gzdoom-remix.bat). They usually `start` the game detached and drop or
 * rewrite our arguments, so the launcher can't pass WADs, the save folder,
 * or tell when the game ends. Keep in sync with validate_engine_path.
 */
export function isLauncherScript(path: string): boolean {
  return /\.(bat|cmd|ps1|sh|command)$/i.test(path);
}

/** Display name for an engine path: "UZDoom", "GZDoom", … */
export function engineLabel(path: string | null): string {
  if (!path) return "";
  const stem = fileStem(path);
  return ENGINE_FAMILY.find(e => stem.includes(e.stem))?.label ?? "Doom engine";
}

/** Lowercase command name for previews ("uzdoom"). */
export function engineCommand(path: string | null): string {
  return engineLabel(path).toLowerCase().replace(/\s+/g, "") || "gzdoom";
}

/** A macOS .app bundle pick resolves to the executable inside it. */
export function resolveEnginePick(path: string): string {
  if (!path.endsWith(".app")) return path;
  const appName = (path.split(/[\\/]/).pop() ?? "").replace(/\.app$/, "").toLowerCase();
  return `${path}/Contents/MacOS/${appName}`;
}

export const SUPPORTED_ENGINE_NAMES = ENGINE_FAMILY.map(e => e.label).join(", ");

// Folders that say nothing about which engine lives in them.
const GENERIC_DIRS = new Set([
  "bin", "sbin", "current", "macos", "contents", "app", "apps", "games",
  "program files", "program files (x86)",
]);

/**
 * Save-folder name for an engine. Engines can't read each other's saves
 * (and hide them from their load menu), so each gets its own folder per WAD.
 * Named after the install folder, not the executable: forks such as
 * gzdoom-rt ship as gzdoom.exe. Falls back to the executable name when the
 * folder is generic (/usr/bin, scoop's current/, a .app's MacOS/).
 */
export function engineSaveKey(path: string): string {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const parts = path.split(/[\\/]/).filter(Boolean);
  const bundle = parts.find(p => p.toLowerCase().endsWith(".app"));
  if (bundle) return slug(bundle.slice(0, -4)) || "engine";
  const folder = parts.length >= 2 ? parts[parts.length - 2] : "";
  const stem = slug(fileStem(path));
  if (folder === "" || GENERIC_DIRS.has(folder.toLowerCase())) return stem || "engine";
  // Several builds can share one install folder (gzdoom-rt ships gzdoom.exe
  // and gzdoom-mod.exe); name the executable too unless the folder already does.
  const key = slug(folder);
  if (!key) return stem || "engine";
  return key.includes(stem) ? key : `${key}-${stem}`;
}

/**
 * Which configured engine most likely wrote a save, from the "Engine"
 * signature in its info.json ("UZDOOM", "GZDOOM"). Prefers the default
 * engine when it matches; falls back to the default when nothing does.
 */
export function pickEngineForSave(
  signature: string | null,
  engines: string[],
  defaultEngine: string | null,
): string | null {
  if (signature) {
    const sig = signature.toLowerCase();
    const matches = (e: string) => fileStem(e).includes(sig);
    if (defaultEngine && matches(defaultEngine)) return defaultEngine;
    const found = engines.find(matches);
    if (found) return found;
  }
  return defaultEngine;
}
