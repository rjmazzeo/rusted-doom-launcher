<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from "vue";
import type { WadEntry } from "../lib/schema";
import { useSettings } from "../composables/useSettings";
import { useWads } from "../composables/useWads";
import { useDownload } from "../composables/useDownload";
import { useLevelNames } from "../composables/useLevelNames";
import { rowsFromTokens, rowsToTokens, type ArgRow } from "../lib/extraArgs";
import { engineCommand, engineLabel } from "../lib/engines";
import { basenameOf, shortenPath } from "../lib/platform";
import type { WadOverride } from "../lib/wadOverrides";
import ExtraArgsEditor from "./ExtraArgsEditor.vue";

// Per-WAD launch options: which engine, which gameplay mods, and extra args.
// Everything here is stored as a user override in settings, so catalog
// updates never touch it.
const props = defineProps<{ wad: WadEntry }>();
const emit = defineEmits<{ close: [] }>();

const { settings, getWadOverride, setWadOverride } = useSettings();
const { wads } = useWads();
const { isDownloaded, getDownloadInfo, recordPaths } = useDownload();
const { loadLevelNames, getCachedLevelNames } = useLevelNames();

const existing = getWadOverride(props.wad.slug);

// "" = the default engine from Settings.
const engineChoice = ref<string>(existing?.enginePath ?? "");
const modMode = ref<"global" | "custom">(existing?.mods !== undefined ? "custom" : "global");
// Starts from the global set so switching to "custom" is a tweak, not a rebuild.
const selectedMods = ref<string[]>([...(existing?.mods ?? settings.value.activeMods)]);
const rows = ref<ArgRow[]>(rowsFromTokens(existing?.extraArgs ?? []));
const errorMsg = ref("");
const saving = ref(false);

const engines = computed(() => settings.value.engines);
const defaultEngine = computed(() => settings.value.gzdoomPath);
// An override can name an engine that's since been removed from Settings
// only if settings were edited by hand; show it so the choice isn't hidden.
const engineMissing = computed(() => engineChoice.value !== "" && !engines.value.includes(engineChoice.value));

const availableMods = computed(() =>
  wads.value
    .filter(w => w.type === "gameplay-mod" && w.slug !== props.wad.slug && isDownloaded(w.slug))
    .toSorted((a, b) => a.title.localeCompare(b.title))
);
const globalModTitles = computed(() =>
  availableMods.value.filter(m => settings.value.activeMods.includes(m.slug)).map(m => m.title)
);

const mapNames = computed(() => {
  const names = getCachedLevelNames(props.wad.slug);
  return names ? [...names.keys()].sort() : [];
});

function toggleMod(slug: string) {
  selectedMods.value = selectedMods.value.includes(slug)
    ? selectedMods.value.filter(s => s !== slug)
    : [...selectedMods.value, slug];
}

// Every file a launch loads for this slug (multi-file releases have several).
function fileArgs(slug: string): string[] {
  const info = getDownloadInfo(slug);
  const names = info ? recordPaths(info).map(basenameOf) : [`<${slug}>`];
  return names.flatMap(n => ["-file", n]);
}

const effectiveMods = computed(() =>
  modMode.value === "custom" ? selectedMods.value : settings.value.activeMods
);

const commandPreview = computed(() => {
  // The real executable, so forks that share a file name (gzdoom-rt ships
  // gzdoom.exe) are told apart by their folder.
  const enginePath = engineChoice.value || defaultEngine.value;
  const engine = enginePath ? shortenPath(enginePath) : engineCommand(null);
  const parts = [/\s/.test(engine) ? `"${engine}"` : engine, "-iwad", `${props.wad.iwad}.wad`];
  if (props.wad.type !== "iwad") parts.push(...fileArgs(props.wad.slug));
  const modSlugs = new Set(availableMods.value.map(m => m.slug));
  for (const s of effectiveMods.value) {
    if (modSlugs.has(s)) parts.push(...fileArgs(s));
  }
  parts.push(...props.wad.extraArgs, ...rowsToTokens(rows.value));
  return parts.join(" ");
});

function buildOverride(): WadOverride {
  const args = rowsToTokens(rows.value);
  return {
    ...(engineChoice.value ? { enginePath: engineChoice.value } : {}),
    // Keep only mods that are still installed, in a stable order.
    ...(modMode.value === "custom"
      ? { mods: availableMods.value.map(m => m.slug).filter(s => selectedMods.value.includes(s)) }
      : {}),
    ...(args.length > 0 ? { extraArgs: args } : {}),
  };
}

async function save(override: WadOverride | null) {
  errorMsg.value = "";
  saving.value = true;
  try {
    await setWadOverride(props.wad.slug, override);
    emit("close");
  } catch (e) {
    console.error(`[LaunchOptions] Failed to save options for ${props.wad.slug}:`, e);
    errorMsg.value = e instanceof Error ? e.message : String(e);
  } finally {
    saving.value = false;
  }
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === "Escape") emit("close");
}
onMounted(() => {
  document.addEventListener("keydown", onKeyDown);
  // For the -warp map dropdown; loadLevelNames logs its own failures.
  if (props.wad.type !== "iwad") void loadLevelNames(props.wad.slug);
});
onUnmounted(() => document.removeEventListener("keydown", onKeyDown));
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
      @click.self="emit('close')"
    >
      <div
        class="bg-zinc-800 rounded-lg shadow-xl max-w-2xl w-full mx-4 max-h-[85vh] flex flex-col"
        role="dialog"
        aria-modal="true"
        :aria-label="`Launch options for ${wad.title}`"
      >
        <div class="flex items-center justify-between p-4 border-b border-zinc-700">
          <div>
            <h2 class="text-lg font-semibold text-zinc-100">Launch options</h2>
            <p class="text-sm text-zinc-400">{{ wad.title }}</p>
          </div>
          <button class="text-zinc-400 hover:text-zinc-200 transition-colors" title="Close" @click="emit('close')">
            <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M6 6l12 12M6 18L18 6"/>
            </svg>
          </button>
        </div>

        <div class="overflow-y-auto flex-1 p-4 space-y-6">
          <div v-if="errorMsg" class="rounded bg-red-900/50 p-3 text-sm text-red-200">{{ errorMsg }}</div>

          <!-- Engine -->
          <section class="space-y-1.5">
            <label class="text-sm font-medium text-zinc-300" for="launch-engine">Engine</label>
            <div class="relative">
              <select
                id="launch-engine"
                v-model="engineChoice"
                class="w-full appearance-none rounded border border-zinc-700 bg-zinc-900 pl-3 pr-9 py-2 text-sm text-zinc-100 focus:border-red-600 focus:outline-none"
              >
                <option value="">Default<template v-if="defaultEngine"> ({{ engineLabel(defaultEngine) }} · {{ shortenPath(defaultEngine) }})</template></option>
                <option v-for="e in engines" :key="e" :value="e">{{ engineLabel(e) }} · {{ shortenPath(e) }}</option>
                <option v-if="engineMissing" :value="engineChoice">{{ engineLabel(engineChoice) }} · {{ shortenPath(engineChoice) }} (not in Settings)</option>
              </select>
              <svg class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                <path d="M3 4.5L6 7.5L9 4.5"/>
              </svg>
            </div>
            <p v-if="engines.length < 2" class="text-xs text-zinc-500">Add more engines in Settings to choose between them.</p>
          </section>

          <!-- Mods -->
          <section class="space-y-2">
            <span class="text-sm font-medium text-zinc-300">Gameplay mods</span>
            <label class="flex items-start gap-2 text-sm text-zinc-300">
              <input v-model="modMode" type="radio" value="global" class="mt-0.5 h-4 w-4 border-zinc-600 bg-zinc-800 text-red-600 focus:ring-red-600" />
              <span>
                Use the mods turned on in the Mods tab
                <span class="block text-xs text-zinc-500">
                  {{ globalModTitles.length > 0 ? globalModTitles.join(", ") : "None turned on right now" }}
                </span>
              </span>
            </label>
            <label class="flex items-start gap-2 text-sm text-zinc-300">
              <input v-model="modMode" type="radio" value="custom" class="mt-0.5 h-4 w-4 border-zinc-600 bg-zinc-800 text-red-600 focus:ring-red-600" />
              <span>Choose mods for this WAD only</span>
            </label>

            <div v-if="modMode === 'custom'" class="ml-6 space-y-1">
              <p v-if="availableMods.length === 0" class="text-xs text-zinc-500">
                No mods downloaded. Get some from the Mods or Explore tab; with none picked this WAD launches without mods.
              </p>
              <label
                v-for="m in availableMods"
                :key="m.slug"
                class="flex items-center gap-2 rounded px-2 py-1.5 text-sm text-zinc-200 hover:bg-zinc-700/50"
              >
                <input
                  type="checkbox"
                  :checked="selectedMods.includes(m.slug)"
                  class="h-4 w-4 rounded border-zinc-600 bg-zinc-800 text-red-600 focus:ring-red-600"
                  @change="toggleMod(m.slug)"
                />
                {{ m.title }}
              </label>
            </div>
          </section>

          <!-- Extra args -->
          <section class="space-y-1.5">
            <span class="text-sm font-medium text-zinc-300">Extra args</span>
            <p v-if="wad.extraArgs.length > 0" class="text-xs text-zinc-500">
              Always included<template v-if="wad._source === 'custom'"> (edit them with the pencil button)</template>:
              <code class="rounded bg-zinc-900 px-1 font-mono text-zinc-400">{{ wad.extraArgs.join(" ") }}</code>
            </p>
            <ExtraArgsEditor v-model="rows" :map-names="mapNames" picker-direction="down" />
          </section>

          <section class="space-y-1.5">
            <span class="text-sm font-medium text-zinc-300">Command preview</span>
            <pre class="overflow-x-auto rounded border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-300">{{ commandPreview }}</pre>
          </section>
        </div>

        <div class="flex items-center justify-between gap-2 p-4 border-t border-zinc-700">
          <button
            type="button"
            class="rounded px-3 py-2 text-sm text-zinc-400 hover:text-zinc-100 disabled:opacity-50"
            :disabled="saving || !existing"
            title="Go back to the default engine, the Mods tab's mods and no extra args"
            @click="save(null)"
          >Reset to defaults</button>
          <div class="flex gap-2">
            <button
              type="button"
              class="rounded bg-zinc-700 px-4 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-600"
              @click="emit('close')"
            >Cancel</button>
            <button
              type="button"
              class="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:bg-zinc-700 disabled:text-zinc-500"
              :disabled="saving"
              @click="save(buildOverride())"
            >{{ saving ? "Saving…" : "Save" }}</button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
