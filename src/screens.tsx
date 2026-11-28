import { useEffect, useRef, useState } from "preact/hooks";
import {
  previewPath, readScreens, restoreScreens, type ScreenKey, SCREENS, type ScreensState, setScreenPicture, setShuffle,
} from "./core/screens.ts";
import type { Shell } from "./core/types.ts";
import { IconShuffle } from "./art.tsx";
import { type Fit, pictureUrl, preparePicture } from "./picture.ts";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Chosen = { file: File; fit: Fit; keys: ScreenKey[]; picture: Blob | null; url: string };

/** The pictures a Boyue e-reader shows while asleep, switched off, or out of battery. Hidden on other e-readers. */
export function SleepScreens({ shell }: { shell: Shell }) {
  const [state, setState] = useState<ScreensState | null>(null);
  const [previews, setPreviews] = useState<Partial<Record<ScreenKey, string>>>({});
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function refresh() {
    const fresh = await readScreens(shell);
    setState(fresh);
    if (!fresh.supported) return;
    const next: Partial<Record<ScreenKey, string>> = {};
    for (const key of ["sleep", "off"] as const) {
      try {
        next[key] = pictureUrl(await shell.pull(previewPath(fresh, key)));
      } catch {
        // No preview; the label still says what it is.
      }
    }
    setPreviews((old) => {
      Object.values(old).forEach((u) => u && URL.revokeObjectURL(u));
      return next;
    });
  }

  useEffect(() => { refresh().catch(() => setState(null)); }, [shell]);

  // Redraw the preview whenever the picture or how it fits changes.
  useEffect(() => {
    if (!chosen || !state || chosen.picture) return;
    let live = true;
    preparePicture(chosen.file, state.width || 1072, state.height || 1448, chosen.fit).then(
      (picture) => {
        if (!live) return;
        setChosen((c) => {
          if (!c) return c;
          URL.revokeObjectURL(c.url);
          return { ...c, picture, url: URL.createObjectURL(picture) };
        });
      },
      (e) => { if (live) { setChosen(null); setStatus({ ok: false, text: errorText(e) }); } },
    );
    return () => { live = false; };
  }, [chosen?.file, chosen?.fit, state]);

  if (!state?.supported) return null;

  async function work(job: () => Promise<{ ok: boolean; text: string } | void>) {
    setBusy(true);
    setStatus(null);
    try {
      const result = await job();
      // Update the previews first, so the message and the pictures agree when it appears.
      await refresh();
      if (result) setStatus(result);
    } catch (e) {
      setStatus({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  const use = () => chosen?.picture && work(async () => {
    const result = await setScreenPicture(shell, chosen.picture!, chosen.file.name, chosen.keys, state);
    if (result.ok) { URL.revokeObjectURL(chosen.url); setChosen(null); }
    return result;
  });

  const toggleKey = (key: ScreenKey) =>
    setChosen((c) => c && { ...c, keys: c.keys.includes(key) ? c.keys.filter((k) => k !== key) : [...c.keys, key] });

  const caption = (key: "sleep" | "off") => {
    if (key === "sleep" && state.shuffle && state.pictures.length > 1) return `Shuffles ${state.pictures.length} pictures`;
    const path = key === "sleep" ? state.sleepPath : state.offPath;
    return path ? path.split("/").pop()!.replace(/\.[^.]+$/, "") : "The e-reader's own";
  };

  return (
    <section class="group">
      <div class="group-head"><h2>Sleep and power-off pictures</h2></div>
      <p class="hint">
        What the e-reader shows while it sleeps and after it's switched off. E-ink keeps a picture without using power,
        so this is how the e-reader looks most of the time.
      </p>

      {!chosen && (
        <>
          <div class="sleep-tiles">
            {(["sleep", "off"] as const).map((key) => (
              <figure class="sleep-tile">
                <div class="sleep-frame" style={`aspect-ratio:${state.width || 3}/${state.height || 4}`}>
                  {previews[key] ? <img src={previews[key]} alt="" /> : <span class="small">No preview</span>}
                </div>
                <figcaption><b>{SCREENS.find((s) => s.key === key)!.label}</b><span>{caption(key)}</span></figcaption>
              </figure>
            ))}
          </div>
          <div class="actions">
            <button type="button" class="btn" disabled={busy} onClick={() => input.current?.click()}>Choose a picture</button>
            <button type="button" class="btn quiet" disabled={busy} onClick={() => work(() => restoreScreens(shell, ["sleep", "off", "empty"], state))}>
              Put back the original pictures
            </button>
          </div>
        </>
      )}

      {chosen && (
        <div class="sleep-chosen">
          <div class="sleep-frame big" style={`aspect-ratio:${state.width || 3}/${state.height || 4}`}>
            {chosen.picture ? <img src={chosen.url} alt="How the picture will look on the e-reader" /> : <span class="spinner" aria-label="Preparing" />}
          </div>
          <div class="sleep-options">
            <fieldset>
              <legend>Size</legend>
              {([["fill", "Fill the screen", "Edges that don't fit are cut off"], ["fit", "Show all of it", "With white borders"]] as const).map(([fit, label, about]) => (
                <label class="choice">
                  <input type="radio" name="fit" checked={chosen.fit === fit} disabled={busy}
                    onChange={() => setChosen((c) => c && { ...c, fit, picture: null })} />
                  <span><b>{label}</b><small>{about}</small></span>
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Show it when the e-reader is</legend>
              {SCREENS.map((s) => (
                <label class="choice">
                  <input type="checkbox" checked={chosen.keys.includes(s.key)} disabled={busy} onChange={() => toggleKey(s.key)} />
                  <span><b>{s.label}</b></span>
                </label>
              ))}
            </fieldset>
            {chosen.keys.includes("sleep") && state.shuffle && (
              <p class="small">Shuffle will be turned off, so the e-reader keeps this picture.</p>
            )}
            <div class="actions">
              <button type="button" class="btn" disabled={busy || !chosen.picture || !chosen.keys.length} onClick={use}>
                {busy ? "Sending…" : "Use this picture"}
              </button>
              <button type="button" class="btn quiet" disabled={busy} onClick={() => { URL.revokeObjectURL(chosen.url); setChosen(null); }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {status && <div class={`note ${status.ok ? "good" : "bad"}`} role="status">{status.ok ? status.text : <><b>That didn't work</b>{status.text}</>}</div>}

      <ul class="rows settings sleep-shuffle">
        <li>
          <div class="row plain">
            <span class="name" id="shuffle-label"><span class="ri"><IconShuffle /></span>Shuffle</span>
            <span class="side">
              <button
                type="button" role="switch" class="switch" aria-labelledby="shuffle-label" aria-checked={state.shuffle} disabled={busy}
                onClick={() => work(async () => {
                  await setShuffle(shell, !state.shuffle);
                  return { ok: true, text: state.shuffle ? "Shuffle is off. The sleep picture stays the same." : "Shuffle is on. The next sleep picture is picked when the e-reader wakes." };
                })}
              ><span>{state.shuffle ? "On" : "Off"}</span></button>
            </span>
            <span class="about">
              Each time the e-reader wakes, it picks a new sleep picture from {state.pictures.length > 1 ? `the ${state.pictures.length} pictures in` : ""} its
              Wallpaper folder. Pictures you choose here are kept in that folder.
            </span>
          </div>
        </li>
      </ul>

      <input
        ref={input} type="file" hidden accept="image/*"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) { setStatus(null); setChosen({ file, fit: "fill", keys: ["sleep", "off"], picture: null, url: "" }); }
        }}
      />
    </section>
  );
}
