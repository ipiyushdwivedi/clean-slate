import { useEffect, useRef, useState } from "preact/hooks";
import {
  BOOK_TYPES, type Book, describeSleep, formatSize, type Health, listBooks, readTweaks, type SendResult, sendBook,
  setAnimations, setSleep, SLEEP_CHOICES, takeScreenshot, type Tweaks,
} from "./core/extras.ts";
import type { Shell } from "./core/types.ts";

const ICON = { fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" } as const;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const kb = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`);
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** "Battery 78%, charging · 10 GB free" for the device card. */
export function healthLine(health: Health | null): string {
  if (!health) return "";
  return [
    health.battery !== null && `Battery ${health.battery}%${health.charging ? ", charging" : ""}`,
    health.freeMb !== null && `${formatSize(health.freeMb)} free`,
  ].filter(Boolean).join(" · ");
}

/* ------------------------------------------------------------------ */

type Sending = { index: number; total: number; name: string; progress: number } | null;

export function BooksTab({ shell, health, onSent }: { shell: Shell; health: Health | null; onSent: () => void }) {
  const [books, setBooks] = useState<Book[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [sending, setSending] = useState<Sending>(null);
  const [results, setResults] = useState<SendResult[]>([]);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function refresh() {
    try {
      setBooks(await listBooks(shell));
      setFailed(null);
    } catch (e) {
      setFailed(errorText(e));
    }
  }
  useEffect(() => { void refresh(); }, [shell]);

  async function send(files: File[]) {
    if (!files.length || sending) return;
    setResults([]);
    const taken = (books ?? []).map((b) => b.name);
    let free = health?.freeMb ?? null;
    const done: SendResult[] = [];
    for (const [index, file] of files.entries()) {
      setSending({ index, total: files.length, name: file.name, progress: 0 });
      const result = await sendBook(shell, file, taken, free, (progress) =>
        setSending({ index, total: files.length, name: file.name, progress }),
      );
      if (result.ok) {
        taken.push(result.name);
        if (free !== null) free -= Math.ceil(file.size / 1048576);
      }
      done.push(result);
      setResults([...done]);
    }
    setSending(null);
    await refresh();
    onSent();
  }

  const sent = results.filter((r) => r.ok).length;
  return (
    <>
      <section class="group" style="margin-top:22px">
        <div class="group-head">
          <h2>Send books</h2>
          {health?.freeMb != null && <span class="count">{formatSize(health.freeMb)} free</span>}
        </div>
        <p class="hint">
          Books are copied into the e-reader's <b>Books</b> folder and its library is told they're there. EPUB, PDF,
          MOBI, FB2, DjVu, comics and plain text all go. A book that's already there is never replaced; the new copy
          gets a number.
        </p>
        <div
          class={`drop ${over ? "over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); if (!sending) setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void send([...(e.dataTransfer?.files ?? [])]); }}
        >
          {sending ? (
            <div aria-live="polite" style="width:100%">
              <b>{sending.total > 1 ? `Sending ${sending.index + 1} of ${sending.total}: ` : "Sending "}{sending.name}</b>
              <progress max={1} value={sending.progress} />
              <span class="small">Keep the cable plugged in.</span>
            </div>
          ) : (
            <>
              <button type="button" class="btn" onClick={() => input.current?.click()}>Choose books</button>
              <span class="small">or drop them here, several at once if you like</span>
            </>
          )}
        </div>
        {results.length > 0 && !sending && (
          <div class={`note ${sent === results.length ? "good" : sent ? "warn" : "bad"}`} role="status">
            <b>{sent === results.length ? `${plural(sent, "book")} sent` : `${sent} of ${results.length} sent`}</b>
            {results.filter((r) => !r.ok || r.detail !== "Sent").map((r) => <div>{r.file}: {r.detail}</div>)}
            {sent > 0 && <div>If a book doesn't appear in the library, restart the e-reader.</div>}
          </div>
        )}
        <input
          ref={input} type="file" hidden multiple accept={BOOK_TYPES.map((t) => "." + t).join(",")}
          onChange={(e) => { const files = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ""; void send(files); }}
        />
      </section>

      <section class="group">
        <div class="group-head"><h2>In the Books folder</h2>{books && <span class="count">{books.length}</span>}</div>
        {failed ? (
          <div class="note bad"><b>Couldn't read the folder</b>{failed}</div>
        ) : books === null ? (
          <p class="hint">Reading the folder…</p>
        ) : books.length === 0 ? (
          <p class="hint">Empty so far. Books you send show up here.</p>
        ) : (
          <ul class="rows">
            {books.map((b) => (
              <li><div class="row plain book"><span class="name">{b.name}</span><span class="meta">{kb(b.bytes)}</span></div></li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ */

export function SettingsTab({ shell }: { shell: Shell }) {
  const [tweaks, setTweaks] = useState<Tweaks | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    readTweaks(shell).then(setTweaks, (e) => setStatus({ ok: false, text: errorText(e) }));
  }, [shell]);

  async function apply(change: () => Promise<void>, done: string) {
    setBusy(true);
    setStatus(null);
    try {
      await change();
      setTweaks(await readTweaks(shell));
      setStatus({ ok: true, text: done });
    } catch (e) {
      setStatus({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  const choices = tweaks?.sleepMs && !SLEEP_CHOICES.some((c) => c.ms === tweaks.sleepMs)
    ? [...SLEEP_CHOICES, { ms: tweaks.sleepMs, label: describeSleep(tweaks.sleepMs) }].sort((a, b) => a.ms - b.ms)
    : SLEEP_CHOICES;

  return (
    <section class="group" style="margin-top:22px">
      <div class="group-head"><h2>E-ink settings</h2></div>
      <p class="hint">Changes apply on the e-reader straight away. Each one can be switched back here.</p>
      {!tweaks && !status && <p class="hint">Reading the current settings…</p>}
      {tweaks && (
        <ul class="rows settings">
          <li>
            <div class="row plain">
              <span class="name" id="anim-label">Animations</span>
              <span class="side">
                <button
                  type="button" role="switch" class="switch" aria-labelledby="anim-label" aria-checked={!tweaks.animationsOff} disabled={busy}
                  onClick={() => apply(() => setAnimations(shell, !tweaks.animationsOff), tweaks.animationsOff ? "Animations are back on." : "Animations are off.")}
                ><span>{tweaks.animationsOff ? "Off" : "On"}</span></button>
              </span>
              <span class="about">
                An e-ink screen can't show motion, so Android's sliding and fading turns into flicker and ghosting.
                Switched off, menus and pages appear at once.
              </span>
            </div>
          </li>
          <li>
            <div class="row plain">
              <label class="name" for="sleep">Screen sleep</label>
              <span class="side">
                <select
                  id="sleep" class="select" disabled={busy} value={String(tweaks.sleepMs ?? "")}
                  onChange={(e) => {
                    const ms = Number(e.currentTarget.value);
                    void apply(() => setSleep(shell, ms), `The e-reader now sleeps after ${describeSleep(ms)} without a touch.`);
                  }}
                >
                  {tweaks.sleepMs === null && <option value="">Unknown</option>}
                  {choices.map((c) => <option value={String(c.ms)}>{c.label}</option>)}
                </select>
              </span>
              <span class="about">
                How long the e-reader waits without a touch before it sleeps. A page stays on an e-ink screen without
                power, so a shorter time saves battery without losing your place.
              </span>
            </div>
          </li>
        </ul>
      )}
      {status && <div class={`note ${status.ok ? "good" : "bad"}`} role="status">{status.ok ? status.text : <><b>That didn't work</b>{status.text}</>}</div>}
    </section>
  );
}

/* ------------------------------------------------------------------ */

export function CameraIcon() {
  return (
    <svg class="ico small" viewBox="0 0 20 20" aria-hidden="true" {...ICON}>
      <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h2l1.2-2h4.6l1.2 2h2A1.5 1.5 0 0 1 17 7.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5z" />
      <circle cx="10" cy="11" r="2.8" />
    </svg>
  );
}

/** Shows what the e-reader's screen shows right now, with a way to save it. */
export function ScreenshotDialog({ shell, open, onClose, name }: { shell: Shell; open: boolean; onClose: () => void; name: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [type, setType] = useState("image/png");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function capture() {
    setBusy(true);
    setError(null);
    try {
      const blob = await takeScreenshot(shell);
      setType(blob.type);
      setUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(blob); });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) { dialog.showModal(); void capture(); }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}`;
  const base = name.replace(/[^\w ]+/g, " ").replace(/\s+/g, " ").trim() || "E-reader";
  return (
    <dialog ref={ref} class="shot" onClose={onClose} aria-labelledby="shot-title">
      <div class="body">
        <h2 id="shot-title">The e-reader's screen</h2>
        <div class="frame" aria-busy={busy}>
          {error ? <div class="note bad"><b>No screenshot</b>{error}</div>
            : url ? <img src={url} alt="What the e-reader's screen shows right now" style={busy ? "opacity:.45" : ""} />
            : <div class="spinner" />}
        </div>
      </div>
      <div class="foot">
        <button type="button" class="btn quiet" onClick={onClose}>Close</button>
        <button type="button" class="btn quiet" disabled={busy} onClick={capture}>Take another</button>
        <a
          class={`btn ${url && !busy ? "" : "disabled"}`} aria-disabled={!url || busy}
          href={url ?? undefined} download={`${base} screenshot ${stamp}.${type === "image/png" ? "png" : "svg"}`}
        >Save picture</a>
      </div>
    </dialog>
  );
}
