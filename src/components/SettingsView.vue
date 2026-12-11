<script setup lang="ts">
import { ref, watch, onMounted, computed } from "vue";
import { open as openDialog, confirm } from "@tauri-apps/plugin-dialog";
import { open as openShell } from "@tauri-apps/plugin-shell";
import { invoke } from "@tauri-apps/api/core";
import { mkdir } from "@tauri-apps/plugin-fs";
import { join } from "@tauri-apps/api/path";
import { Check, X } from "@lucide/vue";
import { useSettings } from "../composables/useSettings";
import { useGogImport } from "../composables/useGogImport";
import { useGZDoom } from "../composables/useGZDoom";
import { useLibrary } from "../composables/useLibrary";
import { useDownload } from "../composables/useDownload";
import { useWads } from "../composables/useWads";
import type { Iwad } from "../lib/schema";
import { shortenPath, getOs, basenameOf } from "../lib/platform";
import { engineLabel, isEnginePath, isLauncherScript, resolveEnginePick, SUPPORTED_ENGINE_NAMES } from "../lib/engines";

const { settings, isFirstRun, migratedIwads, addEngine, setDefaultEngine, removeEngine, setLibraryPath } = useSettings();
const { checkInnoextract, importFromGOG, innoextractInstallHint } = useGogImport();
const { availableIwads, detectIwads } = useGZDoom();
const { wads } = useWads();
const { iwadsDir } = useLibrary();
const { registerOwnedExpansions } = useDownload();

// IWADs required by games in the catalog
const requiredIwads = computed<Iwad[]>(() => {
  const iwadSet = new Set<Iwad>();
  for (const wad of wads.value) {
    iwadSet.add(wad.iwad);
  }
  // Sort by importance: doom2, doom, then others alphabetically
  const priority: Iwad[] = ["doom2", "doom", "plutonia", "tnt", "heretic", "hexen", "freedoom1", "freedoom2"];
  return priority.filter(iwad => iwadSet.has(iwad));
});

const hasAnyIwad = computed(() => requiredIwads.value.some(iwad => availableIwads.value.includes(iwad)));

// Group migrated IWADs by source path for display
const migratedIwadsBySource = computed(() => {
  const groups = new Map<string, string[]>();
  for (const iwad of migratedIwads.value) {
    const existing = groups.get(iwad.from) || [];
    existing.push(iwad.name);
    groups.set(iwad.from, existing);
  }
  return Array.from(groups.entries()).map(([from, names]) => ({
    from: shortenPath(from),
    names: names.join(", "),
  }));
});

const errorMsg = ref("");
// Version string per engine path; null = couldn't be read.
const engineVersions = ref<Record<string, string | null>>({});
const hasInnoextract = ref(false);
const gogImporting = ref(false);
const gogImportResult = ref<{ success: boolean; message: string } | null>(null);
const refreshingIwads = ref(false);

async function fetchEngineVersions() {
  const next: Record<string, string | null> = {};
  for (const path of settings.value.engines) {
    try {
      next[path] = await invoke<string>("get_engine_version", { enginePath: path });
    } catch (e) {
      // Version is cosmetic; a missing one just isn't shown.
      console.warn(`[Settings] No version for ${path}:`, e);
      next[path] = null;
    }
  }
  engineVersions.value = next;
}

onMounted(fetchEngineVersions);
watch(() => settings.value.engines, fetchEngineVersions);

// How many WADs pin each engine, so removing one can say what it affects.
function wadsUsingEngine(path: string): number {
  return Object.values(settings.value.wadOverrides).filter(o => o.enginePath === path).length;
}

// Check innoextract availability
async function checkInnoextractAvailability() {
  hasInnoextract.value = await checkInnoextract();
}
onMounted(checkInnoextractAvailability);

// Handle GOG import button click
async function handleGOGButtonClick() {
  // If innoextract not found, re-check
  if (!hasInnoextract.value) {
    hasInnoextract.value = await checkInnoextract();
    if (!hasInnoextract.value) {
      gogImportResult.value = {
        success: false,
        message: `innoextract not found. Install with: ${innoextractInstallHint()}`,
      };
    }
    return;
  }

  // Proceed with import
  await browseAndImportGOG();
}

// Import from GOG installer
async function browseAndImportGOG() {
  gogImportResult.value = null;
  const selected = await openDialog({
    title: "Select GOG Doom Installer",
    filters: [{ name: "Installer", extensions: ["exe"] }],
    directory: false,
    multiple: false,
  });
  if (!selected) return;

  const installerPath = typeof selected === "string" ? selected : selected[0];
  gogImporting.value = true;
  try {
    const result = await importFromGOG(installerPath);
    await detectIwads();
    const playable = await registerOwnedExpansions();
    if (result.extractedWads.length > 0) {
      const expansionNote = playable.length > 0 ? ` — now playable: ${playable.join(", ")}` : "";
      gogImportResult.value = {
        success: true,
        message: `Extracted: ${result.extractedWads.join(", ")}${expansionNote}`,
      };
    } else {
      gogImportResult.value = {
        success: false,
        message: "No WAD files were extracted",
      };
    }
  } catch (e) {
    gogImportResult.value = {
      success: false,
      message: e instanceof Error ? e.message : String(e),
    };
  } finally {
    gogImporting.value = false;
  }
}

async function browseEngine() {
  const os = getOs();
  const macFilter = { name: "Mac Application", extensions: ["app"] };
  const winFilter = { name: "Windows Executable", extensions: ["exe"] };
  const anyFilter = { name: "Any", extensions: ["*"] };
  const filters = os === "mac"
    ? [macFilter, winFilter, anyFilter]
    : os === "win"
      ? [winFilter, macFilter, anyFilter]
      : [anyFilter, macFilter, winFilter];
  const selected = await openDialog({
    title: `Select a Doom engine (${SUPPORTED_ENGINE_NAMES})`,
    filters,
    directory: false,
    multiple: false,
  });
  if (selected) {
    const path = typeof selected === "string" ? selected : selected[0];
    if (isLauncherScript(path)) {
      errorMsg.value = `"${basenameOf(path)}" is a launch script, not the engine. Add the .exe it runs instead, and put any extra options from the script into a WAD's launch options.`;
      return;
    }
    if (!isEnginePath(path)) {
      errorMsg.value = `"${basenameOf(path)}" doesn't appear to be a Doom engine. Supported: ${SUPPORTED_ENGINE_NAMES}.`;
      return;
    }
    try {
      await addEngine(resolveEnginePick(path));
      errorMsg.value = "";
    } catch (e) {
      console.error("[Settings] Failed to add engine:", e);
      errorMsg.value = e instanceof Error ? e.message : String(e);
    }
  }
}

async function makeDefault(path: string) {
  try {
    await setDefaultEngine(path);
    errorMsg.value = "";
  } catch (e) {
    console.error("[Settings] Failed to set default engine:", e);
    errorMsg.value = e instanceof Error ? e.message : String(e);
  }
}

async function confirmRemoveEngine(path: string) {
  const pinned = wadsUsingEngine(path);
  const note = pinned > 0
    ? ` ${pinned} WAD${pinned === 1 ? " is" : "s are"} set to use it and will switch to the default engine.`
    : "";
  const ok = await confirm(`Remove ${engineLabel(path)} at ${shortenPath(path)} from the launcher? The program itself stays installed.${note}`, {
    title: "Remove engine",
    kind: "warning",
  });
  if (!ok) return;
  try {
    await removeEngine(path);
    errorMsg.value = "";
  } catch (e) {
    console.error("[Settings] Failed to remove engine:", e);
    errorMsg.value = e instanceof Error ? e.message : String(e);
  }
}

async function browseLibrary() {
  const selected = await openDialog({
    title: "Select Data Folder",
    directory: true,
    // Grant subfolders (iwads/, mods) in the fs scope too; without this the
    // dialog only allows the folder's direct children.
    recursive: true,
    multiple: false,
  });
  if (selected) {
    const path = typeof selected === "string" ? selected : selected[0];
    // The folder must be usable before we store it: creating iwads/ here
    // rejects unwritable picks (e.g. system /Library) at dialog time.
    try {
      await mkdir(await join(path, "iwads"), { recursive: true });
    } catch (e) {
      errorMsg.value = `Cannot use "${path}" as Data Folder: ${e instanceof Error ? e.message : String(e)}`;
      return;
    }
    await setLibraryPath(path);
    errorMsg.value = "";
    await detectIwads();
  }
}

async function openIwadsDirectory() {
  try {
    const dir = iwadsDir();
    await mkdir(dir, { recursive: true });
    await openShell(dir);
  } catch (e) {
    errorMsg.value = e instanceof Error ? e.message : String(e);
  }
}

async function refreshIwads() {
  refreshingIwads.value = true;
  try {
    await detectIwads();
  } finally {
    refreshingIwads.value = false;
  }
}



</script>

<template>
  <div class="space-y-6">
    <h1 class="text-2xl font-bold tracking-tight">Settings</h1>

    <div v-if="errorMsg" class="rounded bg-red-900/50 p-3 text-red-200 text-sm">{{ errorMsg }}</div>

    <div class="space-y-4">
      <!-- Doom Engines -->
      <div class="rounded-lg bg-zinc-800/50 p-4">
        <div class="flex items-center justify-between gap-4">
          <div>
            <label class="text-sm font-medium text-zinc-300">Doom Engines</label>
            <p class="text-xs text-zinc-500 mt-1">WADs launch with the default engine unless their launch options pick another.</p>
          </div>
          <button
            class="rounded bg-zinc-700 px-4 py-2 text-sm text-zinc-300 transition-colors hover:bg-zinc-600 shrink-0"
            @click="browseEngine"
          >
            Add engine
          </button>
        </div>
        <p v-if="settings.engines.length === 0" class="text-xs text-red-400 mt-3">
          No engine found. Install one ({{ SUPPORTED_ENGINE_NAMES }}) or add it with the button above.
        </p>
        <ul v-else class="mt-3 divide-y divide-zinc-700/60">
          <li v-for="path in settings.engines" :key="path" class="flex items-center justify-between gap-4 py-2">
            <div class="min-w-0">
              <p class="text-sm text-zinc-200">
                {{ engineLabel(path) }}
                <span v-if="engineVersions[path]" class="text-zinc-400">{{ engineVersions[path] }}</span>
                <span
                  v-if="path === settings.gzdoomPath"
                  class="ml-2 rounded border border-zinc-600 px-1.5 py-0.5 text-[11px] text-zinc-300"
                >Default</span>
                <span v-if="isFirstRun" class="ml-2 text-xs text-green-400">Detected</span>
              </p>
              <p class="truncate text-xs text-zinc-500" :title="path">{{ shortenPath(path) }}</p>
              <p v-if="isLauncherScript(path)" class="text-xs text-red-400">
                Launch script, not the engine: it can't receive WADs or the save folder. Remove it and add the .exe it runs.
              </p>
              <p v-if="wadsUsingEngine(path) > 0" class="text-xs text-zinc-500">
                Used by {{ wadsUsingEngine(path) }} WAD{{ wadsUsingEngine(path) === 1 ? "" : "s" }}
              </p>
            </div>
            <div class="flex shrink-0 gap-2">
              <button
                v-if="path !== settings.gzdoomPath"
                class="rounded bg-zinc-700 px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-zinc-600"
                @click="makeDefault(path)"
              >Make default</button>
              <button
                class="rounded bg-zinc-700 px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-red-900 hover:text-red-300"
                @click="confirmRemoveEngine(path)"
              >Remove</button>
            </div>
          </li>
        </ul>
      </div>

      <!-- Data Folder -->
      <div class="rounded-lg bg-zinc-800/50 p-4">
        <div class="flex items-center justify-between">
          <div>
            <label class="text-sm font-medium text-zinc-300">Data Folder</label>
            <p class="text-sm text-zinc-500 mt-1">{{ shortenPath(settings.libraryPath) }}</p>
            <p class="text-xs text-zinc-500 mt-1">Place IWADs in the <code class="bg-zinc-700 px-1 rounded">iwads</code> subfolder. Saves and statistics will also be stored here.</p>
            <p v-for="group in migratedIwadsBySource" :key="group.from" class="text-xs text-green-400 mt-1">
              Copied {{ group.names }} from {{ group.from }}
            </p>
          </div>
          <button
            class="rounded bg-zinc-700 px-4 py-2 text-sm text-zinc-300 transition-colors hover:bg-zinc-600"
            @click="browseLibrary"
          >
            Browse
          </button>
        </div>
      </div>

      <!-- Available IWADs -->
      <div class="rounded-lg bg-zinc-800/50 p-4">
        <div class="flex items-center justify-between gap-4">
          <label class="text-sm font-medium text-zinc-300">Available IWADs</label>
          <div class="flex items-center gap-2">
            <button
              class="rounded bg-zinc-700 px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-zinc-600"
              @click="openIwadsDirectory"
            >
              Open IWAD Folder
            </button>
            <button
              class="rounded bg-zinc-700 px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-zinc-600 disabled:opacity-50 disabled:cursor-not-allowed"
              :disabled="refreshingIwads"
              @click="refreshIwads"
            >
              {{ refreshingIwads ? "Refreshing..." : "Refresh" }}
            </button>
          </div>
        </div>
        <p class="text-sm text-zinc-400 mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <span v-for="iwad in requiredIwads" :key="iwad" class="whitespace-nowrap inline-flex items-center gap-1">
            <Check v-if="availableIwads.includes(iwad)" class="w-4 h-4 text-green-400" />
            <X v-else class="w-4 h-4 text-red-400" />
            {{ iwad }}.wad
          </span>
        </p>
        <p v-if="!hasAnyIwad" class="text-xs text-red-400 mt-2">
          No IWADs found. Place WAD files in {{ shortenPath(settings.libraryPath) }}/iwads/.
        </p>
      </div>

      <!-- Import from GOG -->
      <div class="rounded-lg bg-zinc-800/50 p-4">
        <div class="flex items-center justify-between">
          <div>
            <label class="text-sm font-medium text-zinc-300">Import IWADs from GOG</label>
            <p class="text-sm text-zinc-500 mt-1">Select installer, e.g. <code class="text-zinc-400">setup_doom_plus_doom_ii_...exe</code></p>
            <p v-if="gogImportResult" class="text-xs mt-1" :class="gogImportResult.success ? 'text-green-400' : 'text-red-400'">
              {{ gogImportResult.message }}
            </p>
          </div>
          <button
            class="rounded bg-zinc-700 px-4 py-2 text-sm text-zinc-300 transition-colors hover:bg-zinc-600 disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="gogImporting"
            @click="handleGOGButtonClick"
          >
            {{ gogImporting ? "Extracting..." : (hasInnoextract ? "Import" : "Check innoextract") }}
          </button>
        </div>
      </div>

    </div>
  </div>
</template>
