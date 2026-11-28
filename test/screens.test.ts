import { describe, expect, test } from "bun:test";
import {
  andList, fitRect, parseScreens, pictureName, previewPath, readScreens, restoreScreens, SCREENS_COMMAND, setScreenPicture, setShuffle,
} from "../src/core/screens.ts";
import type { Shell } from "../src/core/types.ts";
import { demoShell } from "../src/transport/demo.ts";

// What the Boyue X6 answered to SCREENS_COMMAND, before anything was changed.
const X6 = [
  "@@cleanslate:receiver", "Receiver #0:", "  priority=0 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=false",
  "  com.android.settings/.boyue.BoyueReceiver",
  "@@cleanslate:sleep", "null",
  "@@cleanslate:off", "null",
  "@@cleanslate:shuffle", "1",
  "@@cleanslate:folder",
  "@@cleanslate:size", "Physical size: 1072x1448",
].join("\r\n");

describe("sleep and power-off pictures", () => {
  test("reads a Boyue e-reader showing its original pictures", () => {
    const state = parseScreens(X6);
    expect(state).toEqual({ supported: true, sleepPath: null, offPath: null, shuffle: true, pictures: [], width: 1072, height: 1448 });
    expect(previewPath(state, "sleep")).toBe("/system/vendor/media/standby.jpg");
  });

  test("reads custom pictures, and a changed screen size over the physical one", () => {
    const state = parseScreens(X6
      .replace("@@cleanslate:sleep\r\nnull", "@@cleanslate:sleep\r\n/mnt/sdcard/Wallpaper/Moon.jpg")
      .replace("@@cleanslate:off\r\nnull", "@@cleanslate:off\r\n/system/vendor/media/poweroff.jpg")
      .replace("@@cleanslate:folder", "@@cleanslate:folder\r\nnotes.txt\r\nMoon.jpg\r\nb.PNG")
      .replace("Physical size: 1072x1448", "Physical size: 1072x1448\r\nOverride size: 758x1024"));
    expect(state.sleepPath).toBe("/mnt/sdcard/Wallpaper/Moon.jpg");
    expect(state.offPath).toBeNull();
    expect(state.pictures).toEqual(["b.PNG", "Moon.jpg"]);
    expect([state.width, state.height]).toEqual([758, 1024]);
    expect(previewPath(state, "sleep")).toBe("/sdcard/Wallpaper/Moon.jpg");
  });

  test("other e-readers are recognised as unsupported", () => {
    expect(parseScreens("@@cleanslate:receiver\n@@cleanslate:sleep\nnull").supported).toBe(false);
  });

  test("fill crops to cover the screen; fit shows everything", () => {
    // A landscape photo on a portrait screen.
    expect(fitRect(4000, 3000, 1072, 1448, "fill")).toEqual({ x: -429, y: 0, w: 1931, h: 1448 });
    expect(fitRect(4000, 3000, 1072, 1448, "fit")).toEqual({ x: 0, y: 322, w: 1072, h: 804 });
  });

  test("picture names are safe, end in .jpg and never replace one already there", () => {
    expect(pictureName("Moon photo.PNG", [])).toBe("Moon photo.jpg");
    expect(pictureName("Moon.png", ["moon.jpg", "Moon (2).jpg"])).toBe("Moon (3).jpg");
    expect(pictureName("it's: a/b.webp", [])).toBe("it_s_ a_b.jpg");
    expect(pictureName(".png", [])).toBe("Picture.jpg");
  });

  test("lists read naturally", () => {
    expect(andList(["a"])).toBe("a");
    expect(andList(["a", "b", "c"])).toBe("a, b and c");
  });

  test("the commands sent to the e-reader quote the picture's path", async () => {
    const sent: string[] = [];
    const now = 1000;
    const shell: Shell = {
      kind: "demo",
      async run(command) {
        sent.push(command);
        if (command.startsWith("date +%s; stat")) return `${now}\n${now}\n${now}\n${now}`;
        return "";
      },
      async push() {},
      async pull() { return new Uint8Array(); },
      async close() {},
    };
    const state = parseScreens(X6);
    const result = await setScreenPicture(shell, new Blob(["x"]), "Ann's cat.png", ["sleep", "off"], state);
    expect(result.ok).toBe(true);
    expect(result.text).toBe("The e-reader now shows it when asleep and switched off.");
    expect(sent).toContain("settings put system enable_standby_random 0");
    expect(sent.filter((c) => c.includes("SET_WALLPAPER"))).toEqual([
      "am broadcast -n com.android.settings/.boyue.BoyueReceiver -a com.boyue.action.SET_WALLPAPER --ei flagBitmap 0 --es filePath '/sdcard/Wallpaper/Ann_s cat.jpg' >/dev/null 2>&1",
      "am broadcast -n com.android.settings/.boyue.BoyueReceiver -a com.boyue.action.SET_WALLPAPER --ei flagBitmap 1 --es filePath '/sdcard/Wallpaper/Ann_s cat.jpg' >/dev/null 2>&1",
    ]);
    expect(SCREENS_COMMAND).toContain("cmd package query-receivers");
  });

  test("on the demo e-reader: set, shuffle, and put back", async () => {
    const shell = demoShell(0);
    let state = await readScreens(shell);
    expect(state.supported && state.shuffle).toBe(true);
    const sent = await setScreenPicture(shell, new Blob(["jpeg"]), "Moon.png", ["sleep", "empty"], state);
    expect(sent).toEqual({ ok: true, text: "The e-reader now shows it when asleep and its battery is empty." });
    state = await readScreens(shell);
    expect(state.sleepPath).toBe("/sdcard/Wallpaper/Moon.jpg");
    expect(state.offPath).toBeNull();
    expect(state.shuffle).toBe(false);
    expect(state.pictures).toEqual(["Moon.jpg"]);
    // A second picture with the same name doesn't replace the first.
    await setScreenPicture(shell, new Blob(["jpeg"]), "Moon.jpg", ["off"], state);
    expect((await readScreens(shell)).offPath).toBe("/sdcard/Wallpaper/Moon (2).jpg");
    await setShuffle(shell, true);
    state = await readScreens(shell);
    expect(state.shuffle).toBe(true);
    expect(await restoreScreens(shell, ["sleep", "off", "empty"], state))
      .toEqual({ ok: true, text: "The e-reader's original pictures are back, and shuffle is off." });
    state = await readScreens(shell);
    expect([state.sleepPath, state.offPath, state.shuffle]).toEqual([null, null, false]);
  });

  test("asks for at least one screen", async () => {
    const result = await setScreenPicture(demoShell(0), new Blob(["x"]), "a.jpg", [], parseScreens(X6));
    expect(result.ok).toBe(false);
  });
});
