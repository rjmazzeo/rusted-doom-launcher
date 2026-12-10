<script setup lang="ts">
import { ref, onMounted, onUnmounted, useTemplateRef } from "vue";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  KNOWN_FLAGS,
  SKILL_OPTIONS,
  flagDefFor,
  defaultValuesFor,
  type ArgRow,
} from "../lib/extraArgs";

// Row editor for launch args: known flags get typed value slots, anything
// else is a free-form custom row. Shared by the custom-WAD importer and the
// per-WAD Launch Options dialog.
const rows = defineModel<ArgRow[]>({ required: true });

const props = withDefaults(defineProps<{
  // Map lumps offered as a dropdown for -warp; free text when empty.
  mapNames?: string[];
  // Which way the flag picker opens; "up" suits forms that end near the
  // bottom of the screen, "down" suits dialogs.
  pickerDirection?: "up" | "down";
}>(), { mapNames: () => [], pickerDirection: "up" });

const pickerOpen = ref(false);
const pickerRef = useTemplateRef("pickerRef");

function handleDocClick(e: MouseEvent) {
  if (!pickerOpen.value) return;
  const t = e.target as Node | null;
  if (pickerRef.value && t && !pickerRef.value.contains(t)) {
    pickerOpen.value = false;
  }
}
function handleKeyDown(e: KeyboardEvent) {
  if (e.key === "Escape" && pickerOpen.value) {
    pickerOpen.value = false;
    // Don't let a surrounding dialog close on the same keypress.
    e.stopPropagation();
  }
}
onMounted(() => {
  document.addEventListener("mousedown", handleDocClick);
  document.addEventListener("keydown", handleKeyDown, true);
});
onUnmounted(() => {
  document.removeEventListener("mousedown", handleDocClick);
  document.removeEventListener("keydown", handleKeyDown, true);
});

function addKnownRow(flag: string) {
  const def = flagDefFor(flag);
  if (!def) return;
  rows.value = [...rows.value, { kind: "known", flag, values: defaultValuesFor(def.valueKind) }];
  pickerOpen.value = false;
}

function addCustomRow() {
  rows.value = [...rows.value, { kind: "custom", raw: "" }];
  pickerOpen.value = false;
}

function removeRow(idx: number) {
  const next = [...rows.value];
  next.splice(idx, 1);
  rows.value = next;
}

function setKnownValue(idx: number, n: number, value: string) {
  const next = [...rows.value];
  const row = next[idx];
  if (row.kind !== "known") return;
  const values = [...row.values];
  while (values.length <= n) values.push("");
  values[n] = value;
  next[idx] = { ...row, values };
  rows.value = next;
}

function setCustomValue(idx: number, value: string) {
  const next = [...rows.value];
  const row = next[idx];
  if (row.kind !== "custom") return;
  next[idx] = { ...row, raw: value };
  rows.value = next;
}

async function pickArgFile(idx: number) {
  const picked = await openDialog({
    multiple: false,
    directory: false,
    filters: [{ name: "Doom files", extensions: ["wad", "pk3"] }],
  });
  if (typeof picked !== "string") return;
  setKnownValue(idx, 0, picked);
}
</script>

<template>
  <div class="space-y-2">
    <div
      v-for="(row, idx) in rows"
      :key="idx"
      class="flex items-center gap-2"
    >
      <template v-if="row.kind === 'known'">
        <span class="inline-flex items-center rounded bg-zinc-800 px-2.5 py-1.5 font-mono text-sm font-medium text-zinc-100 whitespace-nowrap">
          {{ row.flag }}
        </span>

        <template v-if="flagDefFor(row.flag)?.valueKind === 'none'">
          <span class="flex-1 text-sm text-zinc-500">{{ flagDefFor(row.flag)?.description }}</span>
        </template>

        <template v-else-if="flagDefFor(row.flag)?.valueKind === 'skill'">
          <div class="relative flex-1">
            <select
              :value="row.values[0] ?? ''"
              class="w-full appearance-none rounded border border-zinc-700 bg-zinc-900 pl-3 pr-9 py-2 text-sm text-zinc-100 focus:border-red-600 focus:outline-none"
              @change="setKnownValue(idx, 0, ($event.target as HTMLSelectElement).value)"
            >
              <option v-for="s in SKILL_OPTIONS" :key="s.value" :value="s.value">{{ s.label }}</option>
            </select>
            <svg
              class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500"
              width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"
              aria-hidden="true"
            >
              <path d="M3 4.5L6 7.5L9 4.5"/>
            </svg>
          </div>
        </template>

        <template v-else-if="flagDefFor(row.flag)?.valueKind === 'map'">
          <template v-if="props.mapNames.length > 0">
            <div class="relative flex-1">
              <select
                :value="row.values[0] ?? ''"
                class="w-full appearance-none rounded border border-zinc-700 bg-zinc-900 pl-3 pr-9 py-2 font-mono text-sm text-zinc-100 focus:border-red-600 focus:outline-none"
                @change="setKnownValue(idx, 0, ($event.target as HTMLSelectElement).value)"
              >
                <option value="">Pick a map…</option>
                <option v-for="m in props.mapNames" :key="m" :value="m">{{ m }}</option>
              </select>
              <svg
                class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500"
                width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"
                aria-hidden="true"
              >
                <path d="M3 4.5L6 7.5L9 4.5"/>
              </svg>
            </div>
          </template>
          <template v-else>
            <input
              :value="row.values[0] ?? ''"
              type="text"
              class="flex-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
              placeholder="MAP01"
              @input="setKnownValue(idx, 0, ($event.target as HTMLInputElement).value)"
            />
          </template>
        </template>

        <template v-else-if="flagDefFor(row.flag)?.valueKind === 'file'">
          <input
            :value="row.values[0] ?? ''"
            type="text"
            class="flex-1 min-w-0 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
            placeholder="path to .wad / .pk3"
            @input="setKnownValue(idx, 0, ($event.target as HTMLInputElement).value)"
          />
          <button
            type="button"
            class="rounded bg-zinc-700 px-3 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-600"
            @click="pickArgFile(idx)"
          >Browse…</button>
        </template>

        <template v-else-if="flagDefFor(row.flag)?.valueKind === 'int'">
          <input
            :value="row.values[0] ?? ''"
            type="number"
            class="w-32 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
            @input="setKnownValue(idx, 0, ($event.target as HTMLInputElement).value)"
          />
          <span class="flex-1 text-xs text-zinc-500">{{ flagDefFor(row.flag)?.description }}</span>
        </template>

        <template v-else-if="flagDefFor(row.flag)?.valueKind === 'cvar'">
          <input
            :value="row.values[0] ?? ''"
            type="text"
            class="flex-1 min-w-0 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
            placeholder="cvar name (e.g. sv_cheats)"
            @input="setKnownValue(idx, 0, ($event.target as HTMLInputElement).value)"
          />
          <input
            :value="row.values[1] ?? ''"
            type="text"
            class="w-28 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
            placeholder="value"
            @input="setKnownValue(idx, 1, ($event.target as HTMLInputElement).value)"
          />
        </template>
      </template>

      <template v-else>
        <input
          :value="row.raw"
          type="text"
          class="flex-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
          placeholder="e.g. +sv_friction 0.5"
          @input="setCustomValue(idx, ($event.target as HTMLInputElement).value)"
        />
      </template>

      <button
        type="button"
        class="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-zinc-800 text-lg leading-none text-zinc-400 hover:bg-zinc-700 hover:text-zinc-100"
        :aria-label="`Remove row ${idx + 1}`"
        title="Remove arg"
        @click="removeRow(idx)"
      >&minus;</button>
    </div>

    <!-- Add-arg button + picker popover, directly below the last row. -->
    <div ref="pickerRef" class="relative">
      <button
        type="button"
        class="flex w-full items-center justify-center rounded border border-dashed border-zinc-700 bg-zinc-900/40 px-3 py-2 text-sm font-medium text-zinc-400 hover:border-zinc-500 hover:bg-zinc-800/60 hover:text-zinc-100"
        @click="pickerOpen = !pickerOpen"
      >+ Add arg</button>

      <div
        v-if="pickerOpen"
        class="absolute left-0 z-20 max-h-96 w-[28rem] max-w-[90vw] overflow-y-auto rounded border border-zinc-700 bg-zinc-900 shadow-xl"
        :class="props.pickerDirection === 'up' ? 'bottom-full mb-1' : 'top-full mt-1'"
        role="menu"
      >
        <button
          v-for="f in KNOWN_FLAGS"
          :key="f.flag"
          type="button"
          class="flex w-full items-baseline gap-3 px-3 py-2 text-left text-sm hover:bg-zinc-800"
          role="menuitem"
          @click="addKnownRow(f.flag)"
        >
          <span class="w-28 shrink-0 font-mono font-medium text-zinc-100">{{ f.flag }}</span>
          <span class="text-zinc-400">{{ f.description }}</span>
        </button>
        <div class="border-t border-zinc-800"></div>
        <button
          type="button"
          class="flex w-full items-baseline gap-3 px-3 py-2 text-left text-sm hover:bg-zinc-800"
          role="menuitem"
          @click="addCustomRow"
        >
          <span class="w-28 shrink-0 font-mono font-medium text-zinc-100">Custom…</span>
          <span class="text-zinc-400">type any flag or args manually</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
input[type="number"]::-webkit-inner-spin-button,
input[type="number"]::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}
input[type="number"] {
  -moz-appearance: textfield;
  appearance: textfield;
}
</style>
