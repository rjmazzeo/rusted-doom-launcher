import { describe, it, expect, vi } from "vitest";
import {
  parseWadOverrides,
  pruneOverrides,
  resolveEnginePath,
  resolveModSlugs,
  isEmptyOverride,
} from "./wadOverrides";
import { engineLabel, engineSaveKey, isEnginePath, pickEngineForSave, resolveEnginePick } from "./engines";

describe("resolveModSlugs", () => {
  it("uses the global set when the WAD has no mod choice", () => {
    expect(resolveModSlugs(undefined, ["a", "b"])).toEqual(["a", "b"]);
    expect(resolveModSlugs({ enginePath: "/x/gzdoom" }, ["a"])).toEqual(["a"]);
  });

  it("uses the WAD's own set, including an empty one", () => {
    expect(resolveModSlugs({ mods: ["c"] }, ["a", "b"])).toEqual(["c"]);
    expect(resolveModSlugs({ mods: [] }, ["a", "b"])).toEqual([]);
  });
});

describe("resolveEnginePath", () => {
  it("prefers the WAD's engine over the default", () => {
    expect(resolveEnginePath({ enginePath: "/b/uzdoom" }, "/a/gzdoom")).toBe("/b/uzdoom");
    expect(resolveEnginePath(undefined, "/a/gzdoom")).toBe("/a/gzdoom");
    expect(resolveEnginePath(undefined, null)).toBeNull();
  });
});

describe("isEmptyOverride", () => {
  it("treats empty extraArgs as nothing set, but an empty mod list as a choice", () => {
    expect(isEmptyOverride({})).toBe(true);
    expect(isEmptyOverride({ extraArgs: [] })).toBe(true);
    expect(isEmptyOverride({ mods: [] })).toBe(false);
  });
});

describe("parseWadOverrides", () => {
  it("keeps valid entries and drops invalid or empty ones", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const parsed = parseWadOverrides({
      good: { mods: ["m"], extraArgs: ["-fast"] },
      bad: { mods: "not-a-list" },
      empty: {},
    });
    expect(parsed).toEqual({ good: { mods: ["m"], extraArgs: ["-fast"] } });
    expect(err).toHaveBeenCalledTimes(1);
    err.mockRestore();
  });

  it("returns {} for a missing field", () => {
    expect(parseWadOverrides(undefined)).toEqual({});
  });
});

describe("pruneOverrides", () => {
  it("clears a removed engine and drops entries left empty", () => {
    const result = pruneOverrides(
      { a: { enginePath: "/old/gzdoom" }, b: { enginePath: "/old/gzdoom", extraArgs: ["-fast"] } },
      { engine: p => p !== "/old/gzdoom" },
    );
    expect(result).toEqual({ b: { extraArgs: ["-fast"] } });
  });

  it("filters mod lists but keeps an emptied list as an explicit choice", () => {
    const result = pruneOverrides({ a: { mods: ["gone"] } }, { mod: s => s !== "gone" });
    expect(result).toEqual({ a: { mods: [] } });
  });

  it("returns null when nothing changed", () => {
    expect(pruneOverrides({ a: { mods: ["m"] } }, { mod: () => true })).toBeNull();
  });
});

describe("engines", () => {
  it("recognizes the GZDoom family by file name only", () => {
    expect(isEnginePath("C:\\Games\\VKDoom\\vkdoom.exe")).toBe(true);
    expect(isEnginePath("/usr/bin/lzdoom")).toBe(true);
    expect(isEnginePath("/tmp/gzdoom/malware")).toBe(false);
    expect(isEnginePath("C:\\Apps\\gzdoom-rt\\gzdoom-remix.bat")).toBe(false);
    expect(engineLabel("/Applications/UZDoom.app/Contents/MacOS/uzdoom")).toBe("UZDoom");
  });

  it("names save folders after the install folder, not the executable", () => {
    expect(engineSaveKey("C:\\Users\\me\\Apps\\Uzdoom\\uzdoom.exe")).toBe("uzdoom");
    expect(engineSaveKey("C:\\Users\\me\\Apps\\gzdoom-rt\\gzdoom.exe")).toBe("gzdoom-rt");
    expect(engineSaveKey("C:\\Users\\me\\Apps\\gzdoom-rt\\gzdoom-mod.exe")).toBe("gzdoom-rt-gzdoom-mod");
    expect(engineSaveKey("C:\\Program Files\\GZDoom\\gzdoom.exe")).toBe("gzdoom");
    expect(engineSaveKey("/Applications/UZDoom.app/Contents/MacOS/uzdoom")).toBe("uzdoom");
    expect(engineSaveKey("/usr/bin/gzdoom")).toBe("gzdoom");
    expect(engineSaveKey("C:\\Users\\me\\scoop\\apps\\vkdoom\\current\\vkdoom.exe")).toBe("vkdoom");
  });

  it("matches a save's engine signature to a configured engine", () => {
    const uz = "C:\\a\\Uzdoom\\uzdoom.exe";
    const rt = "C:\\a\\gzdoom-rt\\gzdoom.exe";
    expect(pickEngineForSave("UZDOOM", [uz, rt], rt)).toBe(uz);
    expect(pickEngineForSave("GZDOOM", [uz, rt], uz)).toBe(rt);
    expect(pickEngineForSave("ZDOOM", [uz, rt], uz)).toBe(uz);
    expect(pickEngineForSave(null, [uz, rt], rt)).toBe(rt);
  });

  it("resolves a macOS .app pick to its executable", () => {
    expect(resolveEnginePick("/Applications/GZDoom.app")).toBe("/Applications/GZDoom.app/Contents/MacOS/gzdoom");
    expect(resolveEnginePick("C:\\x\\gzdoom.exe")).toBe("C:\\x\\gzdoom.exe");
  });
});
