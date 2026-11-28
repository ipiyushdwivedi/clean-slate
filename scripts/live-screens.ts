// Checks sleep, power-off and battery-empty pictures on a real Boyue e-reader, then puts its own pictures back.
// The test picture is the e-reader's own power-off picture, copied under a new name, so nothing new is shown for long.
//
//   node scripts/live-screens.ts [--usb]
import { readScreens, restoreScreens, SCREENS, SCREENS_FOLDER, setScreenPicture, setShuffle } from "../src/core/screens.ts";
import { pickShell } from "./shells.ts";

const shell = await pickShell();
let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "  ok  " : "  FAIL"}  ${what}`);
  if (!ok) failures++;
};

const start = await readScreens(shell);
console.log(`        sleep: ${start.sleepPath ?? "original"}; off: ${start.offPath ?? "original"}; shuffle ${start.shuffle ? "on" : "off"}; ${start.pictures.length} in the Wallpaper folder; screen ${start.width}×${start.height}`);
check(start.supported, "Boyue's picture receiver is there");
if (!start.supported) process.exit(1);

console.log("Set a picture on all three screens");
const picture = new Blob([(await shell.pull(SCREENS[1].original)) as BlobPart], { type: "image/jpeg" });
const result = await setScreenPicture(shell, picture, "Clean Slate live check.jpg", ["sleep", "off", "empty"], start);
check(result.ok, result.text);
const set = await readScreens(shell);
const name = set.pictures.find((p) => p.startsWith("Clean Slate live check"));
check(!!name && set.sleepPath?.endsWith(`/${name}`) === true && set.offPath?.endsWith(`/${name}`) === true, `both paths point at "${name}"`);
check(!set.shuffle, "shuffle is off, so the picture stays");

console.log("Put the originals back");
const back = await restoreScreens(shell, ["sleep", "off", "empty"], set);
check(back.ok, back.text);
const end = await readScreens(shell);
check(end.sleepPath === null && end.offPath === null, "both screens show the e-reader's own pictures");

// Leave things as they were: the shuffle setting and the Wallpaper folder.
if (start.shuffle) await setShuffle(shell, true);
if (name) await shell.run(`rm -f '${SCREENS_FOLDER}/${name.replace(/'/g, "'\\''")}'`);
const final = await readScreens(shell);
check(final.shuffle === start.shuffle && JSON.stringify(final.pictures) === JSON.stringify(start.pictures), "shuffle and the Wallpaper folder are as they were");

console.log(failures ? `\n${failures} check(s) failed.` : "\nSleep and power-off pictures work on this e-reader.");
await shell.close();
process.exit(failures ? 1 : 0);
