import { describe, expect, test } from "bun:test";
import { classify, packagesFor } from "../src/core/classify.ts";
import { applyAll, assertPackageId, hideApp, parseSnapshot, readDevice, readMemory, restoreApp, SNAPSHOT_COMMAND } from "../src/core/engine.ts";
import { demoShell } from "../src/transport/demo.ts";
import type { Shell } from "../src/core/types.ts";

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("reading the device", () => {
  test("reads model, apps, home screen, keyboard and web engine in one command", async () => {
    const shell = demoShell(0);
    const snap = await readDevice(shell);
    expect(snap.model).toBe("X6");
    expect(snap.android).toBe("8.1.0");
    expect(snap.ramMb).toBe(940);
    expect(snap.homeApps).toEqual(["com.boyue.app.byreader"]);
    expect(snap.keyboard).toBe("com.android.inputmethod.latin");
    expect(snap.webview).toBe("com.android.webview");
    expect(snap.packages.find((p) => p.id === "org.koreader.launcher")?.system).toBe(false);
    expect(snap.withIcon).toContain("com.bia.tt");
  });

  test("an apk path containing '=' still gives the right id", () => {
    const out = SNAPSHOT_COMMAND.split("; ").filter((p) => p.startsWith("echo ")).map((p) => p.slice(5)).join("\n")
      .replace("@@cleanslate:all", "@@cleanslate:all\npackage:/data/app/x-a==/base.apk=com.example.app")
      .replace("@@cleanslate:installed", "@@cleanslate:installed\npackage:com.example.app");
    const snap = parseSnapshot(out);
    expect(snap.packages).toEqual([{ id: "com.example.app", apkPath: "/data/app/x-a==/base.apk", installed: true, system: false, disabled: false }]);
  });

  test("fails clearly when the e-reader returns nothing useful", () => {
    expect(() => parseSnapshot("")).toThrow(/list of apps/);
  });

  test("memory is attributed to the app that owns each process", async () => {
    const shell = demoShell(0);
    const snap = await readDevice(shell);
    const memory = await readMemory(shell, snap);
    expect(memory["com.google.android.gms"]).toBe(106171);
    expect(memory["com.boyue.app.byreader"]).toBe(88810);
  });
});

describe("sorting apps", () => {
  test("the X6 list is recognised and sorted into the right groups", async () => {
    const c = classify(await readDevice(demoShell(0)));
    expect(c.profile?.id).toBe("boyue-x6");
    expect(ids(c.remove)).toEqual(expect.arrayContaining(["com.bia.tt", "org.koboc.collect.android", "com.DeviceTest", "com.cghs.stresstest", "com.android.bips"]));
    expect(ids(c.optional)).toEqual(expect.arrayContaining(["bundle:google", "com.android.browser", "com.google.android.tts"]));
    expect(ids(c.unknown)).toEqual(["com.vendor.mystery.helper"]);
    expect(c.userApps).toBe(1);
    const google = c.optional.find((r) => r.id === "bundle:google")!;
    expect(google.members).toEqual(["com.android.vending", "com.google.android.gms", "com.google.android.gsf", "com.google.android.partnersetup"]);
  });

  test("the home screen, keyboard and web engine are always kept", async () => {
    const c = classify(await readDevice(demoShell(0)));
    for (const id of ["com.boyue.app.byreader", "com.android.inputmethod.latin", "com.android.webview", "com.android.shell", "com.android.settings"]) {
      expect(ids(c.keep)).toContain(id);
    }
  });

  test("an unknown home screen on an unknown device is still protected", async () => {
    const shell = demoShell(0);
    const raw = (await shell.run(SNAPSHOT_COMMAND)).replace("[X6]", "[Mystery Reader]").replaceAll("com.boyue.app.byreader", "com.mystery.launcher");
    const c = classify(parseSnapshot(raw));
    expect(c.profile).toBeNull();
    const home = c.keep.find((r) => r.id === "com.mystery.launcher")!;
    expect(home.verdict).toBe("keep");
    expect(home.note).toMatch(/home screen/);
    expect(home.name).toBe("Boyue Launcher");
  });

  test("protected apps can never end up in a hide request", async () => {
    const c = classify(await readDevice(demoShell(0)));
    expect(packagesFor([...c.keep, ...c.remove.slice(0, 1)], "hide")).toEqual([c.remove[0].id]);
  });
});

describe("hiding and restoring", () => {
  test("hide then restore round-trips and shows up in the hidden list", async () => {
    const shell = demoShell(0);
    let c = classify(await readDevice(shell));
    const chosen = [c.remove.find((r) => r.id === "com.bia.tt")!, c.optional.find((r) => r.id === "bundle:google")!];
    const toHide = packagesFor(chosen, "hide");
    expect(toHide).toHaveLength(5);
    const seen: number[] = [];
    const results = await applyAll(shell, toHide, "hide", (_r, done) => seen.push(done));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(seen).toEqual([1, 2, 3, 4, 5]);

    c = classify(await readDevice(shell));
    expect(ids(c.hidden).sort()).toEqual(["bundle:google", "com.bia.tt"]);
    expect(ids(c.remove)).not.toContain("com.bia.tt");
    expect(ids(c.optional)).not.toContain("bundle:google");

    const toRestore = packagesFor(c.hidden, "restore");
    expect(toRestore.sort()).toEqual([...toHide].sort());
    expect((await applyAll(shell, toRestore, "restore")).every((r) => r.ok)).toBe(true);
    expect(classify(await readDevice(shell)).hidden).toEqual([]);
  });

  test("a half-hidden bundle offers the rest to hide and the hidden part to restore", async () => {
    const shell = demoShell(0);
    await hideApp(shell, "com.android.vending");
    const c = classify(await readDevice(shell));
    const row = c.optional.find((r) => r.id === "bundle:google")!;
    expect(packagesFor([row], "hide")).not.toContain("com.android.vending");
    expect(packagesFor(c.hidden, "restore")).toEqual(["com.android.vending"]);
  });

  test("a refusal from the e-reader is explained, and the rest still runs", async () => {
    const shell = demoShell(0);
    const results = await applyAll(shell, ["com.vendor.mystery.helper", "com.bia.tt"], "hide");
    expect(results[0]).toMatchObject({ ok: false, detail: expect.stringMatching(/locked this app/) });
    expect(results[1].ok).toBe(true);
  });

  test("restore falls back to the older command spelling", async () => {
    const calls: string[] = [];
    const shell: Shell = {
      kind: "demo", close: async () => {}, push: async () => {}, pull: async () => new Uint8Array(),
      run: async (cmd) => (calls.push(cmd), cmd.startsWith("pm install-existing") ? "Package com.a.b installed for user: 0" : "Unknown command: install-existing"),
    };
    expect((await restoreApp(shell, "com.a.b")).ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  test("anything that is not a plain app id is refused before reaching the shell", async () => {
    for (const bad of ["com.a; reboot", "com.a && rm -rf /", "$(id)", "", "com.a b", "-f"]) {
      expect(() => assertPackageId(bad)).toThrow();
    }
    const shell = demoShell(0);
    const results = await applyAll(shell, ["com.a;reboot"], "hide");
    expect(results[0].ok).toBe(false);
  });
});

import { describeAbi, installApk } from "../src/core/engine.ts";
import { fileHint, RECOMMENDED, recommendedFor } from "../src/core/recommended.ts";

describe("adding apps", () => {
  const apk = (name: string, bytes = 2048) => Object.assign(new Blob([new Uint8Array(bytes)]), { name });

  test("installs an app file, reports progress, and cleans up the copy", async () => {
    const shell = demoShell(0);
    const commands: string[] = [];
    const run = shell.run.bind(shell);
    shell.run = (c) => (commands.push(c), run(c));
    const progress: number[] = [];
    const result = await installApk(shell, apk("EinkBro.apk"), (f) => progress.push(f));
    expect(result).toMatchObject({ ok: true, detail: "Installed" });
    expect(progress.at(-1)).toBe(1);
    expect(commands[0]).toMatch(/^pm install -r \/data\/local\/tmp\/cleanslate-\d+\.apk/);
    expect(commands[1]).toMatch(/^rm -f \/data\/local\/tmp\/cleanslate-\d+\.apk$/);
    const row = recommendedFor(await readDevice(shell)).find((r) => r.name === "EinkBro")!;
    expect(row.installed).toBe(true);
  });

  test("refuses files that aren't .apk before touching the e-reader", async () => {
    const shell = demoShell(0);
    let touched = false;
    shell.push = async () => { touched = true; };
    expect((await installApk(shell, apk("book.epub"))).ok).toBe(false);
    expect((await installApk(shell, apk("bundle.xapk"))).detail).toMatch(/\.xapk/);
    expect((await installApk(shell, apk("empty.apk", 0))).detail).toMatch(/empty/);
    expect(touched).toBe(false);
  });

  test("explains the e-reader's refusals and still removes the copy", async () => {
    const cases: [string, RegExp][] = [
      ["Failure [INSTALL_FAILED_OLDER_SDK: Requires newer sdk version #29]", /newer Android/],
      ["Failure [INSTALL_FAILED_NO_MATCHING_ABIS: Failed to extract native libraries]", /different processor/],
      ["Failure [INSTALL_PARSE_FAILED_NOT_APK]", /complete app file/],
      ["Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures do not match]", /different build/],
      ["Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]", /free space/],
    ];
    for (const [output, expected] of cases) {
      const commands: string[] = [];
      const shell: Shell = {
        kind: "demo", close: async () => {}, push: async () => {}, pull: async () => new Uint8Array(),
        run: async (c) => (commands.push(c), c.startsWith("pm install") ? output : ""),
      };
      const result = await installApk(shell, apk("x.apk"));
      expect(result.ok).toBe(false);
      expect(result.detail).toMatch(expected);
      expect(commands.at(-1)).toMatch(/^rm -f /);
    }
  });

  test("a failed copy is reported and the leftover is still removed", async () => {
    const commands: string[] = [];
    const shell: Shell = {
      kind: "demo", close: async () => {}, pull: async () => new Uint8Array(), run: async (c) => (commands.push(c), ""),
      push: async () => { throw new Error("cable pulled"); },
    };
    expect(await installApk(shell, apk("x.apk"))).toMatchObject({ ok: false, detail: "cable pulled" });
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatch(/^rm -f /);
  });

  test("names the processor type the way download pages do", async () => {
    expect(describeAbi(await readDevice(demoShell(0)))).toEqual({ abi: "armeabi-v7a", plain: "32-bit ARM", label: "32-bit ARM (armeabi-v7a)", all: ["armeabi-v7a", "armeabi"] });
    expect(describeAbi({ props: { "ro.product.cpu.abilist": "arm64-v8a,armeabi-v7a" } }).label).toMatch(/64-bit ARM/);
  });

  test("the recommended list is well formed", () => {
    for (const app of RECOMMENDED) {
      expect(app.url).toMatch(/^https:\/\/(f-droid\.org|github\.com)\//);
      expect(app.ids.length).toBeGreaterThan(0);
      for (const id of app.ids) expect(id).toMatch(/^[a-z0-9_]+(\.[a-z0-9_]+)+$/i);
    }
    expect(new Set(RECOMMENDED.flatMap((a) => a.ids)).size).toBe(RECOMMENDED.flatMap((a) => a.ids).length);
    expect(recommendedFor(parseSnapshot("@@cleanslate:all\npackage:/data/app/a/base.apk=org.koreader.launcher\n@@cleanslate:installed\npackage:org.koreader.launcher")).find((r) => r.name === "KOReader")!.installed).toBe(true);
  });
});

import { readApkAbis } from "../src/core/engine.ts";

/** Builds the smallest zip that lists the given file names, the way an .apk does. */
function fakeApk(names: string[], name = "app.apk") {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [], centrals: Uint8Array[] = [];
  let offset = 0;
  for (const n of names) {
    const nb = enc.encode(n);
    const local = new Uint8Array(30 + nb.length); const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(26, nb.length, true); local.set(nb, 30);
    const central = new Uint8Array(46 + nb.length); const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(28, nb.length, true); cv.setUint32(42, offset, true); central.set(nb, 46);
    locals.push(local); centrals.push(central); offset += local.length;
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22); const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, names.length, true); ev.setUint16(10, names.length, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  return Object.assign(new Blob([...locals, ...centrals, end] as BlobPart[]), { name });
}

describe("checking an app file's processor type", () => {
  test("reads the processor types out of an app file", async () => {
    expect(await readApkAbis(fakeApk(["AndroidManifest.xml", "classes.dex", "lib/arm64-v8a/libkoreader.so", "lib/arm64-v8a/libluajit.so"]))).toEqual(["arm64-v8a"]);
    expect((await readApkAbis(fakeApk(["AndroidManifest.xml", "lib/armeabi-v7a/a.so", "lib/x86/a.so"])))!.sort()).toEqual(["armeabi-v7a", "x86"]);
    expect(await readApkAbis(fakeApk(["AndroidManifest.xml", "classes.dex", "res/lib/notes.txt"]))).toEqual([]);
    expect(await readApkAbis(new Blob([new Uint8Array(4000)]))).toBeNull();
    expect(await readApkAbis(fakeApk(["book.txt"]))).toBeNull();
  });

  test("a file for the wrong processor is refused before anything is copied", async () => {
    const shell = demoShell(0);
    let copied = false;
    shell.push = async () => { copied = true; };
    const result = await installApk(shell, fakeApk(["AndroidManifest.xml", "lib/arm64-v8a/libapp.so"], "koreader-arm64.apk"), undefined, ["armeabi-v7a", "armeabi"]);
    expect(result.ok).toBe(false);
    expect(result.detail).toMatch(/built for 64-bit ARM \(arm64-v8a\)/);
    expect(result.detail).toMatch(/needs 32-bit ARM \(armeabi-v7a\)/);
    expect(copied).toBe(false);
  });

  test("matching, universal and processor-free files go ahead", async () => {
    const abis = ["armeabi-v7a", "armeabi"];
    for (const names of [
      ["AndroidManifest.xml", "lib/armeabi-v7a/a.so"],
      ["AndroidManifest.xml", "lib/arm64-v8a/a.so", "lib/armeabi-v7a/a.so"],
      ["AndroidManifest.xml", "classes.dex"],
    ]) {
      expect((await installApk(demoShell(0), fakeApk(names), undefined, abis)).ok).toBe(true);
    }
  });
});

describe("which file to pick", () => {
  test("every recommended app says which file to pick", () => {
    for (const app of RECOMMENDED) {
      expect(app.pick).toBeDefined();
      const keys = Object.keys(app.pick!);
      // Either one file fits all, or the two ARM types every e-reader uses are both covered.
      expect(keys.includes("*") || (keys.includes("armeabi-v7a") && keys.includes("arm64-v8a"))).toBe(true);
    }
  });

  test("the hint follows the e-reader's processor", () => {
    const koreader = RECOMMENDED.find((a) => a.name === "KOReader")!;
    expect(fileHint(koreader, ["armeabi-v7a", "armeabi"])).toMatch(/android-arm-.*not arm64/);
    expect(fileHint(koreader, ["arm64-v8a", "armeabi-v7a"])).toMatch(/android-arm64-/);
    const einkbro = RECOMMENDED.find((a) => a.name === "EinkBro")!;
    expect(fileHint(einkbro, ["armeabi-v7a"])).toMatch(/any e-reader/);
  });

  test("a 64-bit e-reader that also runs 32-bit apps gets the 64-bit file, and an unsupported processor is told so", () => {
    const obtainium = RECOMMENDED.find((a) => a.name === "Obtainium")!;
    expect(fileHint(obtainium, ["arm64-v8a", "armeabi-v7a"])).toBe("app-arm64-v8a-release.apk");
    expect(fileHint(obtainium, ["x86"])).toBeNull();
  });
});

import { GENERIC_USB_DEBUGGING, PROFILES } from "../src/core/devices.ts";

describe("USB debugging instructions", () => {
  test("every model explains unlocking Developer options, or says why it isn't needed", () => {
    for (const guide of [GENERIC_USB_DEBUGGING, ...PROFILES.map((p) => p.usbDebugging)]) {
      expect(guide.enable.length).toBeGreaterThan(0);
      expect(guide.enable.join(" ")).toMatch(/USB debug/i);
      if (guide.unlock) {
        expect(guide.unlock.join(" ")).toMatch(/Build number/);
        expect(guide.unlock.join(" ")).toMatch(/seven times/);
        expect(guide.enable.join(" ")).toMatch(/Developer options/);
      }
    }
    expect(GENERIC_USB_DEBUGGING.unlock).not.toBeNull();
  });
});
