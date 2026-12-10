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
  const stem = fileStem(path);
  return ENGINE_FAMILY.some(e => stem.includes(e.stem));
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
