# Clean Slate

Remove the apps your Android e-reader doesn't need, from a web page. Nothing to install, and every app can be brought back.

**Open it: https://ipiyushdwivedi.github.io/clean-slate/**

Clean Slate runs in the browser and talks to the e-reader over the USB cable. It works on Windows, macOS, Linux, Chromebooks and Android phones, in Chrome, Edge, Brave or Opera. Firefox and Safari can't talk to USB devices, so they only get the demo.

## How to use it

1. **Turn on USB debugging** on the e-reader. The page shows the exact steps for known models.
2. **Plug it in** with a cable that carries data, press **Connect e-reader**, and tap **Allow** on the e-reader.
3. **Pick what goes.** Safe choices are ticked for you; press **Remove**.

Once connected, the other tabs help with the rest of setting up an e-reader:

- **Add apps** suggests apps that suit e-ink screens (readers, word games and puzzles, chess, an e-ink home screen, tools) and installs `.apk` files you've downloaded.
- **Books** copies EPUB, PDF and other book files into the e-reader's `Books` folder. Several at once is fine, and a book already there is never replaced.
- **Settings** turns off Android's animations, which smear on e-ink, and sets how long the screen stays on. It explains the screen refresh modes (full, partial, Regal, A2) with a simulated page that shows the speed, greys and ghosting of each. On Boyue e-readers it also switches A2, clears ghosting, sets how often Boyue's reader does a full refresh, and sets the sleep, power-off and battery-empty pictures from any picture on the computer.
- **Control** shows the e-reader's screen on the computer. Click to tap, drag to swipe, and type on the computer's keyboard instead of the e-ink one.
- **Books** also deletes books, and backs up and restores KOReader's settings, history, highlights and notes as one zip file.
- **Screenshot**, on the device card, saves a picture of the e-reader's screen.
- A **clock warning** appears when the e-reader's date or time zone is wrong, which stops secure websites from opening, with a button that opens its Date & time settings.
- **Save this cleanup as a file** keeps a list of what you hid. Load it after a factory reset or firmware update, or on a second e-reader of the same kind, to tick the same apps again.

To undo, connect again and press **Restore** next to anything under **Hidden now**.

The full guide, with Windows and Linux set-up and troubleshooting, is built into the page under **How it works**.

## What it does to the e-reader

- **Hides apps for the main user** with `pm uninstall --user 0`. The app's files stay in the system area, which is why restoring works.
- **Restores** with `cmd package install-existing`. A restored app comes back as new; its old data is not kept.
- **Sends books** into `/sdcard/Books` and asks the media scanner to index them. Names that are already taken get a number; nothing is overwritten.
- **Changes two settings** when asked: the three animation speeds (`settings put global …_scale 0`, or `settings delete` to go back to the default) and `screen_off_timeout`.
- **Sets sleep and power-off pictures** on Boyue e-readers. The page resizes the picture to the screen in greys, copies it to `/sdcard/Wallpaper`, and asks Boyue's own Settings app to use it (`am broadcast -a com.boyue.action.SET_WALLPAPER --ei flagBitmap 0|1|2 --es filePath …`). Only that app may write the pictures in `/data/misc`; the page checks each file's time to confirm it did. Shuffle is `enable_standby_random`.
- **Screen refresh on Boyue e-readers.** A2 lives in `sys.by.updatemode` and `sys.by.updatemode.global`, which only Boyue's status bar may set, so the page opens quick settings (`cmd statusbar expand-settings`), finds the A2 tile with `uiautomator`, taps it and reads the property back. A full refresh is `am broadcast -a com.boyue.action.FULL_REFRESH`. Boyue's reader does a full refresh every `fullscreen_flush` pages.
- **Takes screenshots** with `screencap` into `/data/local/tmp`, copies the picture back, and deletes it from the e-reader.
- **Remote control** uses `input tap`, `input swipe`, `input keyevent` and `input text`, and wakes the screen first if it's asleep.
- **KOReader backups** copy `/sdcard/koreader` (without caches, help and old copies) and every `*.sdr` notes folder into a zip. A restore closes KOReader first and writes back only those kinds of files.
- **Installs app files** by copying them to `/data/local/tmp`, running `pm install -r`, and deleting the copy. It never downloads apps itself; the recommended list only links to each app's own page.
- **Never roots, unlocks or edits system files.**
- **Sends nothing anywhere.** There is no server, account or tracking.

## How it decides what is safe

Every system app lands in one of four groups:

| Group | Meaning | Selectable |
| --- | --- | --- |
| Recommended to remove | Safe on an e-reader, such as factory tests and SIM-card features | Ticked by default |
| Your choice | Works without it, but you lose something, which the page spells out | Not ticked |
| Kept for safety | The e-reader needs it | Locked |
| Not recognised | No notes on it | Only after an explicit opt-in |

Three protections apply whatever any list says: the app answering the Home button, the keyboard in use and the web engine in use are read from the device and locked.

## Supported e-readers

Any Android e-reader with USB debugging works using the general rules. These models also have a checked list:

| Model | Status |
| --- | --- |
| X6 (Boyue, Android 8.1) | Checked on a real device |
| Onyx Boox C69 M Star | List adapted from [boox-debloat](https://github.com/RodrickRK/boox-debloat) (MIT) |

To add a model, add a profile to [`src/core/devices.ts`](src/core/devices.ts): how to recognise it, its maker's apps with a verdict for each, and its USB debugging steps. General Android apps live in [`src/core/knowledge.ts`](src/core/knowledge.ts).

## Develop

Needs [Bun](https://bun.sh).

```bash
bun install
```

```bash
bun run dev
```

```bash
bun test
```

```bash
bun run build
```

`bun run build` writes a static site to `dist/`, which any static host can serve. The page needs HTTPS or `localhost` for USB access.

To check the engine against a real e-reader without changing anything on it:

```bash
bun run live-check
```

To try the extra features on a real e-reader. It changes two settings and puts them back, sends a test book and deletes it, takes a screenshot, and hides then restores one harmless test app:

```bash
node scripts/live-features.ts
```

To try remote control. It opens Settings, Date & time and the browser, types into the browser's address box, changes nothing, and ends on the home screen:

```bash
node scripts/live-control.ts
```

To try the refresh controls on a Boyue e-reader. It turns A2 the other way and back, does one full refresh, and changes then restores the reader's page count:

```bash
node scripts/live-refresh.ts
```

To try sleep and power-off pictures on a Boyue e-reader. It sets a copy of the e-reader's own power-off picture on all three screens, then puts the originals and the shuffle setting back:

```bash
node scripts/live-screens.ts
```

## Layout

| Path | What it holds |
| --- | --- |
| `src/core/engine.ts` | Reads the device; hides and restores apps |
| `src/core/extras.ts` | Battery and storage, clock, e-ink settings, books, screenshots, remote control, saved lists |
| `src/core/refresh.ts`, `src/refresh.tsx` | Screen refresh modes: the explainer, the simulated page, and Boyue's controls |
| `src/core/screens.ts`, `src/picture.ts` | Sleep, power-off and battery-empty pictures, and preparing a picture for e-ink |
| `src/core/koreader.ts`, `src/core/zip.ts` | KOReader backup and restore, and the zip files they use |
| `src/core/classify.ts` | Sorts apps into the four groups |
| `src/core/knowledge.ts`, `src/core/devices.ts` | What each app is, and per-model lists |
| `src/core/recommended.ts` | The recommended apps list, adapted from boox-debloat (MIT) |
| `src/transport/webusb.ts` | The USB connection, built on [Tango](https://github.com/yume-chan/ya-webadb) |
| `src/transport/demo.ts` | A pretend e-reader for the demo and tests |
| `src/main.tsx`, `src/extras.tsx`, `src/guide.tsx` | The interface and the built-in guide |

Adding `?demo` to the address opens the demo e-reader directly; `?demo=apps`, `?demo=books`, `?demo=settings` and `?demo=control` open those tabs, and `?guide` opens the guide.

## Licence

MIT. Headings are set in [Literata](https://github.com/googlefonts/literata), bundled with the page under the SIL Open Font License. Not affiliated with any e-reader maker.
