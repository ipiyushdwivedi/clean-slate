# Clean Slate

Remove the apps your Android e-reader doesn't need, from a web page. Nothing to install, and every app can be brought back.

**Open it: https://ipiyushdwivedi.github.io/clean-slate/**

Clean Slate runs in the browser and talks to the e-reader over the USB cable. It works on Windows, macOS, Linux, Chromebooks and Android phones, in Chrome, Edge, Brave or Opera. Firefox and Safari can't talk to USB devices, so they only get the demo.

## How to use it

1. **Turn on USB debugging** on the e-reader. The page shows the exact steps for known models.
2. **Plug it in** with a cable that carries data, press **Connect e-reader**, and tap **Allow** on the e-reader.
3. **Pick what goes.** Safe choices are ticked for you; press **Remove**.

The **Add apps** tab suggests apps that suit e-ink screens and installs `.apk` files you've downloaded, which helps on e-readers with no app store.

To undo, connect again and press **Restore** next to anything under **Hidden now**.

The full guide, with Windows and Linux set-up and troubleshooting, is built into the page under **How it works**.

## What it does to the e-reader

- **Hides apps for the main user** with `pm uninstall --user 0`. The app's files stay in the system area, which is why restoring works.
- **Restores** with `cmd package install-existing`. A restored app comes back as new; its old data is not kept.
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

## Layout

| Path | What it holds |
| --- | --- |
| `src/core/engine.ts` | Reads the device; hides and restores apps |
| `src/core/classify.ts` | Sorts apps into the four groups |
| `src/core/knowledge.ts`, `src/core/devices.ts` | What each app is, and per-model lists |
| `src/core/recommended.ts` | The recommended apps list, adapted from boox-debloat (MIT) |
| `src/transport/webusb.ts` | The USB connection, built on [Tango](https://github.com/yume-chan/ya-webadb) |
| `src/transport/demo.ts` | A pretend e-reader for the demo and tests |
| `src/main.tsx`, `src/guide.tsx` | The interface and the built-in guide |

Adding `?demo` to the address opens the demo e-reader directly, `?demo=apps` opens its Add apps tab, and `?guide` opens the guide.

## Licence

MIT. Headings are set in [Literata](https://github.com/googlefonts/literata), bundled with the page under the SIL Open Font License. Not affiliated with any e-reader maker.
