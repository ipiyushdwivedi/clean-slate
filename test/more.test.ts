import { describe, expect, test } from "bun:test";
import { deflateRawSync } from "node:zlib";
import {
  clockProblem, deleteBook, describeDrift, listBooks, parseClock, pickTypingKeyboard, readClock, tap, typeCommands, typeText,
} from "../src/core/extras.ts";
import { belongsInBackup, makeBackup, openBackup, planBackup, readBackupPlan, restoreBackup } from "../src/core/koreader.ts";
import type { Shell } from "../src/core/types.ts";
import { crc32, readZip, writeZip } from "../src/core/zip.ts";
import { demoShell } from "../src/transport/demo.ts";

const enc = new TextEncoder();
const dec = new TextDecoder();

describe("zip files", () => {
  test("checksums match the standard", () => {
    expect(crc32(enc.encode("123456789"))).toBe(0xcbf43926);
  });
  test("what is written reads back the same, including accented names", async () => {
    const entries = [
      { path: "koreader/settings.reader.lua", data: enc.encode("return {}") },
      { path: "Books/Les Misérables.sdr/metadata.epub.lua", data: new Uint8Array([0, 1, 2, 255]) },
      { path: "empty.txt", data: new Uint8Array() },
    ];
    const back = await readZip(writeZip(entries));
    expect(back.map((e) => e.path)).toEqual(entries.map((e) => e.path));
    expect(back.map((e) => [...e.data])).toEqual(entries.map((e) => [...e.data]));
  });
  test("ordinary compressed zips from other tools can be read too", async () => {
    const body = enc.encode("hello hello hello hello");
    const packed = new Uint8Array(deflateRawSync(body));
    // Build a one-file deflate zip by hand, the way other zip programs do.
    const name = enc.encode("a.txt");
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(8, 8, true); local.setUint32(14, crc32(body), true);
    local.setUint32(18, packed.length, true); local.setUint32(22, body.length, true); local.setUint16(26, name.length, true);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true); dir.setUint16(10, 8, true); dir.setUint32(16, crc32(body), true);
    dir.setUint32(20, packed.length, true); dir.setUint32(24, body.length, true); dir.setUint16(28, name.length, true);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, 1, true); end.setUint16(10, 1, true);
    end.setUint32(12, 46 + name.length, true); end.setUint32(16, 30 + name.length + packed.length, true);
    const zip = new Blob([new Uint8Array(local.buffer), name, packed, new Uint8Array(dir.buffer), name, new Uint8Array(end.buffer)]);
    const [entry] = await readZip(zip);
    expect(dec.decode(entry.data)).toBe("hello hello hello hello");
  });
  test("non-zips are refused", async () => {
    await expect(readZip(new Blob(["not a zip"]))).rejects.toThrow(/isn't a zip/);
  });
});

describe("KOReader backup", () => {
  test("keeps settings, history and highlights; leaves out caches, help and anything outside", () => {
    for (const yes of ["koreader/settings.reader.lua", "koreader/history.lua", "koreader/settings/statistics.sqlite3", "koreader/settings/wallabag.lua", "Books/A b.sdr/metadata.epub.lua", "Download/x/Moby.sdr/metadata.pdf.lua"]) {
      expect(belongsInBackup(yes)).toBe(true);
    }
    // "metadata.pdf.lua.old" beside a book: KOReader's previous copy, found on the Boox C69.
    for (const no of ["koreader/cache/cr3cache.inx", "koreader/ota/x", "koreader/help/q.sdr/metadata.html.lua", "koreader/settings.reader.lua.old",
      "Download/Practice Lessons (TC).sdr/metadata.pdf.lua.old",
      "Books/book.epub", "../etc/passwd", "/sdcard/koreader/x", "koreader/../../x", "Android/data/a.sdr/b", "koreader//x", "koreader/a\nb"]) {
      expect(belongsInBackup(no)).toBe(false);
    }
  });
  test("plans the X6's real files", () => {
    // Trimmed from the real listing on a Boyue X6.
    const listing = `57|/sdcard/koreader/cache/cr3cache/cr3cache.inx
40960|/sdcard/koreader/settings/statistics.sqlite3
930|/sdcard/koreader/settings/wallabag.lua
62|/sdcard/koreader/defaults.custom.lua
2618|/sdcard/koreader/help/quickstart-en-v2026.07.1.sdr/metadata.html.lua
191|/sdcard/koreader/history.lua
6490|/sdcard/koreader/settings.reader.lua
6490|/sdcard/koreader/settings.reader.lua.old
2|/sdcard/Books/A b.sdr/metadata.epub.lua`;
    const plan = planBackup(listing);
    expect(plan.found).toBe(true);
    expect(plan.files.map((f) => f.path)).toEqual([
      "Books/A b.sdr/metadata.epub.lua", "koreader/defaults.custom.lua", "koreader/history.lua",
      "koreader/settings.reader.lua", "koreader/settings/statistics.sqlite3", "koreader/settings/wallabag.lua",
    ]);
    expect(plan.bytes).toBe(2 + 62 + 191 + 6490 + 40960 + 930);
    expect(planBackup("").found).toBe(false);
  });
  test("back up, change something, restore: the file comes back exactly", async () => {
    const shell = demoShell(0);
    const plan = await readBackupPlan(shell);
    expect(plan.files.map((f) => f.path)).toContain("Books/The Odyssey.sdr/metadata.epub.lua");
    const zip = await makeBackup(shell, plan, "EBOOK X6");
    const original = dec.decode(await shell.pull("/sdcard/koreader/settings.reader.lua"));
    await shell.push("/sdcard/koreader/settings.reader.lua", new Blob(["broken"]));
    const backup = await openBackup(zip);
    expect(backup.model).toBe("EBOOK X6");
    const result = await restoreBackup(shell, backup, ["org.koreader.launcher"]);
    expect(result).toEqual({ restored: plan.files.length, failed: [] });
    expect(dec.decode(await shell.pull("/sdcard/koreader/settings.reader.lua"))).toBe(original);
  });
  test("KOReader is closed before anything is written, and folders are made first", async () => {
    const steps: string[] = [];
    const shell: Shell = {
      kind: "demo", close: async () => {}, pull: async () => new Uint8Array(),
      run: async (c) => (steps.push(c), ""),
      push: async (p) => void steps.push(`push ${p}`),
    };
    const backup = { model: "", created: "", entries: [{ path: "Books/It's.sdr/m.lua", data: enc.encode("x") }] };
    await restoreBackup(shell, backup, ["org.koreader.launcher.fdroid", "bad; id"]);
    expect(steps).toEqual([
      "am force-stop org.koreader.launcher.fdroid",
      "mkdir -p '/sdcard/Books/It'\\''s.sdr'",
      "push /sdcard/Books/It's.sdr/m.lua",
    ]);
  });
  test("a zip without Clean Slate's label, or with paths that escape, restores nothing unsafe", async () => {
    await expect(openBackup(writeZip([{ path: "koreader/settings.reader.lua", data: enc.encode("x") }]))).rejects.toThrow(/wasn't made by Clean Slate/);
    const sneaky = writeZip([
      { path: "clean-slate-koreader.json", data: enc.encode("{}") },
      { path: "../../system/build.prop", data: enc.encode("x") },
      { path: "Books/a.epub", data: enc.encode("x") },
      { path: "koreader/history.lua", data: enc.encode("ok") },
    ]);
    expect((await openBackup(sneaky)).entries.map((e) => e.path)).toEqual(["koreader/history.lua"]);
    await expect(openBackup(new Blob(["nope"]))).rejects.toThrow(/isn't a KOReader backup/);
  });
});

describe("clock", () => {
  // Real reading from the X6, against the computer's clock at the same moment.
  const X6 = "1658146518+0800\nAsia/Shanghai\n1\n";
  const NOW = 1795885518_000;
  test("reads the X6: about four years behind, on Shanghai time", () => {
    const clock = parseClock(X6, NOW)!;
    expect(clock.offsetMin).toBe(480);
    expect(clock.zone).toBe("Asia/Shanghai");
    expect(clock.automatic).toBe(true);
    expect(describeDrift(clock.driftMs)).toBe("4 years");
    const problem = clockProblem(clock, 330)!; // a computer in India
    expect(problem.wrongTime).toBe(true);
    expect(problem.wrongZone).toBe(true);
    expect(problem.shows).toMatch(/18 July 2022.*20:15/);
  });
  test("a right clock in the same zone is no problem; a minute or two out doesn't count", () => {
    const right = parseClock(`${Math.floor(NOW / 1000) + 90}+0530\nAsia/Kolkata\n1`, NOW)!;
    expect(clockProblem(right, 330)).toBeNull();
    expect(clockProblem(right, 0)!.wrongZone).toBe(true);
    expect(clockProblem(right, 0)!.wrongTime).toBe(false);
  });
  test("unreadable output is ignored, not guessed", () => {
    expect(parseClock("date: bad format", NOW)).toBeNull();
    expect(clockProblem(null, 0)).toBeNull();
  });
  test("the demo clock is wrong like the X6's", async () => {
    const clock = await readClock(demoShell(0));
    expect(describeDrift(clock!.driftMs)).toBe("4 years");
  });
});

describe("typing and tapping", () => {
  test("spaces, quotes and symbols reach the e-reader as typed", () => {
    expect(typeCommands("hello world")).toEqual(["input text 'hello%sworld'"]);
    expect(typeCommands("it's $HOME; rm -rf *")).toEqual(["input text 'it'\\''s%s$HOME;%srm%s-rf%s*'"]);
  });
  test("new lines press Enter, and Enter can be added at the end", () => {
    expect(typeCommands("a\nb", true)).toEqual(["input text 'a'", "input keyevent 66", "input text 'b'", "input keyevent 66"]);
  });
  test("long text is sent in pieces", () => {
    expect(typeCommands("x".repeat(200)).length).toBe(3);
  });
  test("characters Android can't type are named, before anything is sent", () => {
    expect(() => typeCommands("café ☕")).toThrow(/"é", "☕"/);
  });
  test("taps off the screen are refused", async () => {
    const sent: string[] = [];
    const shell = { run: async (c: string) => (sent.push(c), "") } as unknown as Shell;
    await tap(shell, 100.4, 200.6);
    await expect(tap(shell, Number.NaN, 1)).rejects.toThrow();
    await expect(tap(shell, -1, 1)).rejects.toThrow();
    expect(sent).toEqual(["input tap 100 201"]);
  });
});

describe("deleting books", () => {
  test("deletes from the demo and refuses anything outside the Books folder", async () => {
    const shell = demoShell(0);
    expect((await deleteBook(shell, "Field notes.pdf")).ok).toBe(true);
    expect((await listBooks(shell)).map((b) => b.name)).toEqual(["The Odyssey.epub", "Comics/The Moon Tide 01.cbz"]);
    // A book inside a folder can be deleted too; a path that climbs out cannot.
    expect((await deleteBook(shell, "Comics/The Moon Tide 01.cbz")).ok).toBe(true);
    expect((await deleteBook(shell, "Comics/../../etc/hosts")).ok).toBe(false);
    expect((await deleteBook(shell, "AI/x.sdr/metadata.pdf.lua")).ok).toBe(false);
    for (const bad of ["../koreader/history.lua", "..", "", "a/b.epub"]) expect((await deleteBook(shell, bad)).ok).toBe(false);
  });
  test("names with quotes are deleted safely", async () => {
    const sent: string[] = [];
    // The e-reader lists the book, so Delete goes ahead.
    const shell = { run: async (c: string) => (sent.push(c), c.includes("find ") ? "4|/sdcard/Books/It's here.epub" : "") } as unknown as Shell;
    await deleteBook(shell, "It's here.epub");
    expect(sent.find((c) => c.startsWith("rm "))).toBe("rm -f '/sdcard/Books/It'\\''s here.epub'");
  });
});

describe("typing through a word-composing keyboard", () => {
  // What the Boox C69 answered: Onyx's Kime is in use, and Onyx's Latin keyboard is also enabled.
  const C69 = "com.onyx.kime/.TrimeImeService\r\n@@\r\ncom.onyx.kime/.TrimeImeService\r\ncom.onyx.latinime/.latin.LatinIME\r\n";
  test("borrows a plain keyboard only when the current one composes words", () => {
    expect(pickTypingKeyboard(C69)).toEqual({ current: "com.onyx.kime/.TrimeImeService", borrow: "com.onyx.latinime/.latin.LatinIME" });
    expect(pickTypingKeyboard("com.android.inputmethod.latin/.LatinIME\n@@\n").borrow).toBeNull();
    expect(pickTypingKeyboard("com.onyx.kime/.TrimeImeService\n@@\ncom.onyx.kime/.TrimeImeService\n").borrow).toBeNull();
    expect(pickTypingKeyboard("x; reboot\n@@\ncom.onyx.latinime/.latin.LatinIME").borrow).toBeNull();
  });
  test("switches, types, and puts the e-reader's keyboard back", async () => {
    const sent: string[] = [];
    const shell: Shell = {
      kind: "demo",
      async run(command) { sent.push(command); return command.startsWith("settings get secure default_input_method") ? C69 : ""; },
      async push() {}, async pull() { return new Uint8Array(); }, async close() {},
    };
    await typeText(shell, "a b");
    expect(sent.slice(1)).toEqual([
      "ime set com.onyx.latinime/.latin.LatinIME >/dev/null 2>&1",
      "input text 'a%sb'",
      "ime set com.onyx.kime/.TrimeImeService >/dev/null 2>&1",
    ]);
  });
});
