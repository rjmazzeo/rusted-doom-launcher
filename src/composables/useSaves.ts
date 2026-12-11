import { exists, mkdir, readDir, rename } from "@tauri-apps/plugin-fs";
import { useLibrary } from "./useLibrary";
import { useSettings } from "./useSettings";
import { engineSaveKey, pickEngineForSave } from "../lib/engines";
import { readSaveEngine } from "../lib/saveParser";
import { isExistsError, isNotFoundError } from "../lib/errors";

// Saves live in saves/{slug}/{engineKey}/. Before per-engine folders they sat
// directly in saves/{slug}/; those are moved into the folder of the engine
// that wrote them (by the save's own "Engine" signature).
export function useSaves() {
  const lib = useLibrary();
  const { settings } = useSettings();

  async function ensureDir(dir: string): Promise<void> {
    try {
      await mkdir(dir, { recursive: true });
    } catch (e) {
      if (!isExistsError(e)) throw e;
    }
  }

  /** Move a WAD's pre-per-engine saves into engine folders. No-op once done. */
  async function migrateLegacySaves(slug: string): Promise<void> {
    const root = lib.savesDir(slug);
    let entries: Awaited<ReturnType<typeof readDir>>;
    try {
      entries = await readDir(root);
    } catch (e) {
      if (isNotFoundError(e)) return;
      throw e;
    }
    const saves = entries.filter(e => e.isFile && e.name?.toLowerCase().endsWith(".zds"));
    if (saves.length === 0) return;

    const conflicts: string[] = [];
    for (const save of saves) {
      const from = `${root}/${save.name}`;
      let signature: string | null = null;
      try {
        signature = await readSaveEngine(from);
      } catch (e) {
        // Unreadable saves still move, to the default engine's folder.
        console.warn(`[saves] Couldn't read engine of ${from}:`, e);
      }
      const engine = pickEngineForSave(signature, settings.value.engines, settings.value.gzdoomPath);
      if (!engine) {
        throw new Error(`Can't sort the saves in ${root} by engine: no Doom engine is configured.`);
      }
      const dir = lib.engineSavesDir(slug, engineSaveKey(engine));
      await ensureDir(dir);
      const to = `${dir}/${save.name}`;
      if (await exists(to)) {
        conflicts.push(`${save.name} (already in ${dir})`);
        continue;
      }
      await rename(from, to);
      console.log(`[saves] Moved ${from} -> ${to}`);
    }
    if (conflicts.length > 0) {
      throw new Error(
        `Some saves in ${root} weren't moved because a file with the same name already exists: ` +
        `${conflicts.join(", ")}. Move or rename them by hand, then launch again.`
      );
    }
  }

  /** Save folder for one WAD on one engine, created and migrated. */
  async function prepareSaveDir(slug: string, enginePath: string): Promise<string> {
    await migrateLegacySaves(slug);
    const dir = lib.engineSavesDir(slug, engineSaveKey(enginePath));
    await ensureDir(dir);
    return dir;
  }

  return { migrateLegacySaves, prepareSaveDir };
}
