import { describe, expect, test } from "bun:test";
import { classify } from "../src/core/classify.ts";
import { readDevice } from "../src/core/engine.ts";
import {
  formatSize, listBooks, makeSavedList, matchSavedList, parseBooks, parseHealth, parseSavedList, parseTweaks,
  readHealth, readTweaks, safeBookName, sendBook, setAnimations, setSleep, takeScreenshot, uniqueName,
} from "../src/core/extras.ts";
import type { Shell } from "../src/core/types.ts";
import { demoShell } from "../src/transport/demo.ts";

// Real output from a Boyue X6, plugged in and full.
const X6_HEALTH = `@@cleanslate:battery
Current Battery Service state:
  AC powered: false
  USB powered: true
  Wireless powered: false
  status: 5
  health: 2
  present: true
  level: 100
  scale: 100
  temperature: 188
@@cleanslate:storage
Filesystem     1K-blocks    Used Available Use% Mounted on
/data/media     11976684 1056956  10919728   9% /storage/emulated`;

describe("battery and storage", () => {
  test("reads the X6's battery and free space", () => {
    expect(parseHealth(X6_HEALTH)).toEqual({ battery: 100, charging: true, freeMb: 10663, totalMb: 11695 });
  });
  test("on battery, not charging", () => {
    const h = parseHealth(X6_HEALTH.replace("USB powered: true", "USB powered: false").replace("status: 5", "status: 3").replace("level: 100", "level: 41"));
    expect(h.battery).toBe(41);
    expect(h.charging).toBe(false);
  });
  test("missing figures come back empty rather than wrong", () => {
    expect(parseHealth("@@cleanslate:battery\n@@cleanslate:storage\ndf: /sdcard: Permission denied")).toEqual({ battery: null, charging: false, freeMb: null, totalMb: null });
  });
  test("sizes read the way people say them", () => {
    expect(formatSize(10663)).toBe("10 GB");
    expect(formatSize(1600)).toBe("1.6 GB");
    expect(formatSize(640)).toBe("640 MB");
  });
});

describe("e-ink settings", () => {
  test("untouched animation settings read as on", () => {
    expect(parseTweaks("null\nnull\nnull\n1800000\n")).toEqual({ animationsOff: false, sleepMs: 1800000 });
  });
  test("all three at zero read as off", () => {
    expect(parseTweaks("0.0\n0\n0.0\n120000").animationsOff).toBe(true);
    expect(parseTweaks("0.0\n1.0\n0.0\n120000").animationsOff).toBe(false);
  });
  test("turning animations off and back on, and changing sleep, round-trips on the demo", async () => {
    const shell = demoShell(0);
    expect(await readTweaks(shell)).toEqual({ animationsOff: false, sleepMs: 1800000 });
    await setAnimations(shell, true);
    await setSleep(shell, 300000);
    expect(await readTweaks(shell)).toEqual({ animationsOff: true, sleepMs: 300000 });
    await setAnimations(shell, false);
    expect((await readTweaks(shell)).animationsOff).toBe(false);
  });
  test("nonsense sleep times are refused before anything is sent", async () => {
    const sent: string[] = [];
    const shell = { run: async (c: string) => (sent.push(c), "") } as unknown as Shell;
    await expect(setSleep(shell, 0)).rejects.toThrow();
    await expect(setSleep(shell, 1.5)).rejects.toThrow();
    expect(sent).toEqual([]);
  });
});

describe("books", () => {
  test("file names keep spaces and accents but lose anything that could escape the folder", () => {
    expect(safeBookName("Les Misérables (Vol 1).epub")).toBe("Les Misérables (Vol 1).epub");
    expect(safeBookName("../../etc/passwd.pdf")).toBe("_.._etc_passwd.pdf");
    expect(safeBookName(".hidden.epub")).toBe("hidden.epub");
    expect(safeBookName("a\nb.txt")).toBe("a_b.txt");
    expect(new TextEncoder().encode(safeBookName("x".repeat(400) + ".epub")).length).toBeLessThanOrEqual(200);
  });
  test("an existing book is never overwritten, whatever the case", () => {
    expect(uniqueName("Odyssey.epub", ["odyssey.EPUB"])).toBe("Odyssey (2).epub");
    expect(uniqueName("Odyssey.epub", ["Odyssey.epub", "Odyssey (2).epub"])).toBe("Odyssey (3).epub");
    expect(uniqueName("New.pdf", ["Odyssey.epub"])).toBe("New.pdf");
  });
  test("reads the folder listing, skipping hidden files and junk lines", () => {
    expect(parseBooks("3|/sdcard/Books/Test book (1).txt\n10|/sdcard/Books/.nomedia\nstat: oops\n")).toEqual([{ name: "Test book (1).txt", bytes: 3, file: "Test book (1).txt", folder: "" }]);
    // The Boox C69 keeps books in folders; KOReader's notes folders and hidden files are not books.
    const c69 = [
      "7|/sdcard/Books/AI/The Little Book of Deep Learning.pdf",
      "3|/sdcard/Books/AI/The Little Book of Deep Learning.sdr/metadata.pdf.lua",
      "9|/sdcard/Books/Comics/Batman.cbz",
      "2|/sdcard/Books/Comics/.thumbs/x.jpg",
      "5|/sdcard/Books/Moby Dick.epub",
    ].join("\r\n");
    expect(parseBooks(c69).map((b) => [b.folder, b.file])).toEqual([["", "Moby Dick.epub"], ["AI", "The Little Book of Deep Learning.pdf"], ["Comics", "Batman.cbz"]]);
  });
  test("sending a book copies it, avoids a clash and asks the library to look", async () => {
    const commands: string[] = [];
    const pushed: string[] = [];
    const shell: Shell = {
      kind: "demo", close: async () => {}, pull: async () => new Uint8Array(),
      run: async (c) => (commands.push(c), ""),
      push: async (path) => void pushed.push(path),
    };
    const file = Object.assign(new Blob(["epub"]), { name: "It's (here).epub" });
    const result = await sendBook(shell, file, ["It's (here).epub"], 10000);
    expect(result).toMatchObject({ file: "It's (here).epub", name: "It's (here) (2).epub", ok: true });
    expect(result.detail).toContain('saved as "It\'s (here) (2).epub"');
    expect(pushed).toEqual(["/sdcard/Books/It's (here) (2).epub"]);
    const scan = commands.find((c) => c.startsWith("am broadcast"))!;
    expect(scan).toContain("'file:///sdcard/Books/It%27s%20%28here%29%20%282%29.epub'");
    expect(scan.match(/'/g)!.length).toBe(2);
  });
  test("non-books, empty files and full e-readers are refused before copying", async () => {
    const pushed: string[] = [];
    const shell = { run: async () => "", push: async (p: string) => void pushed.push(p) } as unknown as Shell;
    expect((await sendBook(shell, Object.assign(new Blob(["x"]), { name: "app.apk" }), [], 1000)).ok).toBe(false);
    expect((await sendBook(shell, Object.assign(new Blob([]), { name: "a.epub" }), [], 1000)).ok).toBe(false);
    expect((await sendBook(shell, Object.assign(new Blob(["x"]), { name: "a.epub" }), [], 20)).detail).toMatch(/free space/);
    expect(pushed).toEqual([]);
  });
  test("the demo e-reader lists books and picks up new ones", async () => {
    const shell = demoShell(0);
    expect((await listBooks(shell)).map((b) => b.name)).toEqual(["Field notes.pdf", "The Odyssey.epub", "Comics/The Moon Tide 01.cbz"]);
    await sendBook(shell, Object.assign(new Blob(["x"]), { name: "Moby Dick.epub" }), [], 10000);
    expect((await listBooks(shell)).map((b) => b.name)).toContain("Moby Dick.epub");
  });
});

describe("screenshot", () => {
  test("takes, copies back and removes the temporary picture", async () => {
    const commands: string[] = [];
    const shell: Shell = {
      kind: "demo", close: async () => {}, push: async () => {},
      run: async (c) => (commands.push(c), c.startsWith("screencap") ? c.match(/\/data\S+png/)![0] : ""),
      pull: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    };
    const blob = await takeScreenshot(shell);
    expect(blob.type).toBe("image/png");
    expect(commands.at(-1)).toMatch(/^rm -f \/data\/local\/tmp\/cleanslate-screen-\d+\.png$/);
  });
  test("a failed capture says so and still cleans up", async () => {
    const commands: string[] = [];
    const shell = { run: async (c: string) => (commands.push(c), c.startsWith("screencap") ? "ls: x: No such file or directory" : "") } as unknown as Shell;
    await expect(takeScreenshot(shell)).rejects.toThrow(/couldn't take a screenshot/);
    expect(commands.at(-1)).toMatch(/^rm -f /);
  });
});

describe("saved cleanup lists", () => {
  test("save on one e-reader, load on a fresh one: the same apps get ticked, never a kept one", async () => {
    const first = demoShell(0);
    for (const id of ["com.bia.tt", "com.android.musicfx", "com.vendor.mystery.helper2"]) await first.run(`pm uninstall --user 0 ${id}`);
    const firstLists = classify(await readDevice(first));
    const file = makeSavedList({ maker: "EBOOK", model: "X6" }, firstLists);
    expect(file.hidden).toEqual(["com.android.musicfx", "com.bia.tt"]);
    // A hand-edited file: a kept app and something that isn't an app id.
    const saved = parseSavedList(JSON.stringify({ ...file, hidden: [...file.hidden, "com.android.settings", "bad id; rm -rf /"] }));
    expect(saved.hidden).toEqual(["com.android.musicfx", "com.bia.tt", "com.android.settings"]);

    const fresh = classify(await readDevice(demoShell(0)));
    const match = matchSavedList(saved, fresh);
    expect(match.rows.sort()).toEqual(["com.android.musicfx", "com.bia.tt"]);
    expect(match.skipped).toBe(1); // Settings is kept for safety
    expect(match.needsAdvanced).toBe(false);
  });
  test("apps already hidden are counted, not ticked again", async () => {
    const shell = demoShell(0);
    await shell.run("pm uninstall --user 0 com.bia.tt");
    const lists = classify(await readDevice(shell));
    const match = matchSavedList({ format: "clean-slate", version: 1, model: "", saved: "", hidden: ["com.bia.tt"] }, lists);
    expect(match).toEqual({ rows: [], needsAdvanced: false, alreadyHidden: 1, skipped: 0 });
  });
  test("files that aren't Clean Slate lists are refused with a plain reason", () => {
    expect(() => parseSavedList("not json")).toThrow(/isn't a Clean Slate list/);
    expect(() => parseSavedList('{"hidden": ["a.b"]}')).toThrow(/isn't a Clean Slate list/);
  });
});

test("the demo answers battery and storage", async () => {
  expect(await readHealth(demoShell(0))).toEqual({ battery: 78, charging: true, freeMb: 10663, totalMb: 11695 });
});
