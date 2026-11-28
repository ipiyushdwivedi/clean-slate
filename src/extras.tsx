import { useEffect, useRef, useState } from "preact/hooks";
import {
  BOOK_TYPES, type Book, type Clock, clockProblem, deleteBook, ensureAwake, isAwake, describeDrift, describeSleep, formatSize, type Health,
  listBooks, openDateSettings, pressKey, readTweaks, type SendResult, sendBook, setAnimations, setSleep, SLEEP_CHOICES,
  swipe, takeScreenshot, tap, type Tweaks, typeText, untypeable,
} from "./core/extras.ts";
import { type BackupPlan, makeBackup, type OpenedBackup, openBackup, readBackupPlan, restoreBackup } from "./core/koreader.ts";
import type { DeviceSnapshot } from "./core/types.ts";
import { RefreshSection } from "./refresh.tsx";
import { SleepScreens } from "./screens.tsx";
import { ArtBackup, ArtBooks, BookCover, IconBack, IconHome, IconKeyboard, IconMoon, IconMotion, IconRefresh, IconSun } from "./art.tsx";
import { Confirm } from "./ui.tsx";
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

function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function BooksTab({ shell, health, snapshot, onSent }: { shell: Shell; health: Health | null; snapshot: DeviceSnapshot; onSent: () => void }) {
  const [books, setBooks] = useState<Book[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [sending, setSending] = useState<Sending>(null);
  const [results, setResults] = useState<SendResult[]>([]);
  const [over, setOver] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteNote, setDeleteNote] = useState<SendResult | null>(null);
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
    setDeleteNote(null);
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

  async function remove(name: string) {
    setDeleting(null);
    setResults([]);
    const result = await deleteBook(shell, name);
    setDeleteNote(result);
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
              <span class="drop-art"><ArtBooks /></span>
              <span class="drop-text">
                <b>Drop books here</b>
                <span class="small">EPUB, PDF, MOBI, comics and more, several at once</span>
              </span>
              <button type="button" class="btn" onClick={() => input.current?.click()}>Choose books</button>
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
        {deleteNote && (
          <div class={`note ${deleteNote.ok ? "good" : "bad"}`} role="status">
            {deleteNote.ok ? <>Deleted <b class="inline">{deleteNote.name}</b>.</> : <><b>{deleteNote.name} wasn't deleted</b>{deleteNote.detail}</>}
          </div>
        )}
        {failed ? (
          <div class="note bad"><b>Couldn't read the folder</b>{failed}</div>
        ) : books === null ? (
          <p class="hint">Reading the folder…</p>
        ) : books.length === 0 ? (
          <p class="hint">Empty so far. Books you send show up here.</p>
        ) : (
          <ul class="shelf">
            {books.map((b) => (
              <li>
                <BookCover name={b.file} />
                <span class="shelf-name" title={b.name}>{b.file}</span>
                {b.folder && <span class="shelf-folder">in {b.folder}</span>}
                <span class="shelf-foot">
                  <span class="meta">{kb(b.bytes)}</span>
                  <button type="button" class="linkbtn danger-link" onClick={() => setDeleting(b.name)} aria-label={`Delete ${b.name}`}>Delete</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <KoreaderBackup shell={shell} snapshot={snapshot} />

      <Confirm open={deleting !== null} title="Delete this book?" confirmLabel="Delete" danger onConfirm={() => deleting && void remove(deleting)} onCancel={() => setDeleting(null)}>
        <p><b>{deleting}</b> will be deleted from the e-reader. This can't be undone, so keep a copy on this computer if you may want it again.</p>
      </Confirm>
    </>
  );
}

/* ------------------------------------------------------------------ */

type BackupState =
  | { status: "idle" }
  | { status: "working"; verb: "Backing up" | "Restoring"; done: number; total: number }
  | { status: "done"; ok: boolean; text: string };

function KoreaderBackup({ shell, snapshot }: { shell: Shell; snapshot: DeviceSnapshot }) {
  const koreaderIds = snapshot.packages.filter((p) => p.installed && p.id.startsWith("org.koreader.")).map((p) => p.id);
  const [plan, setPlan] = useState<BackupPlan | null>(null);
  const [state, setState] = useState<BackupState>({ status: "idle" });
  const [pending, setPending] = useState<OpenedBackup | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const model = [snapshot.maker, snapshot.model].filter(Boolean).join(" ");

  useEffect(() => { readBackupPlan(shell).then(setPlan, () => setPlan(null)); }, [shell]);
  if (!koreaderIds.length && !plan?.found) return null;

  async function backUp() {
    try {
      const fresh = await readBackupPlan(shell);
      setPlan(fresh);
      if (!fresh.files.length) return setState({ status: "done", ok: false, text: "KOReader has nothing to back up yet. Open a book in it first." });
      setState({ status: "working", verb: "Backing up", done: 0, total: fresh.files.length });
      const zip = await makeBackup(shell, fresh, model, (done, total) => setState({ status: "working", verb: "Backing up", done, total }));
      download(zip, `KOReader backup ${snapshot.model || "e-reader"} ${today()}.zip`);
      setState({
        status: "done", ok: true,
        text: `Saved ${plural(fresh.files.length, "file")} (${kb(zip.size)}) to this computer's downloads.` +
          (fresh.skipped ? ` ${plural(fresh.skipped, "very large file")} left out.` : ""),
      });
    } catch (e) {
      setState({ status: "done", ok: false, text: errorText(e) });
    }
  }

  async function choose(file: File) {
    try {
      setPending(await openBackup(file));
    } catch (e) {
      setState({ status: "done", ok: false, text: errorText(e) });
    }
  }

  async function restore(backup: OpenedBackup) {
    setPending(null);
    setState({ status: "working", verb: "Restoring", done: 0, total: backup.entries.length });
    try {
      const result = await restoreBackup(shell, backup, koreaderIds, (done, total) => setState({ status: "working", verb: "Restoring", done, total }));
      setState(result.failed.length
        ? { status: "done", ok: false, text: `${result.restored} restored, ${result.failed.length} couldn't be: ${result.failed.slice(0, 3).join(", ")}` }
        : { status: "done", ok: true, text: `Restored ${plural(result.restored, "file")}. Open KOReader to carry on where you left off.` });
      setPlan(await readBackupPlan(shell));
    } catch (e) {
      setState({ status: "done", ok: false, text: errorText(e) });
    }
  }

  const working = state.status === "working";
  const when = pending?.created ? new Date(pending.created).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" }) : "";
  return (
    <section class="group">
      <div class="group-head"><h2>KOReader backup</h2>{plan && plan.files.length > 0 && <span class="count">{plural(plan.files.length, "file")}, {kb(plan.bytes)}</span>}</div>
      <div class="backup-card">
      <span class="backup-art"><ArtBackup /></span>
      <div>
      <p class="hint">
        Saves KOReader's settings, reading history, statistics, and every book's highlights, notes and reading position
        as one zip file. Restore it after a factory reset or onto a new e-reader. Your books themselves aren't included.
      </p>
      {working ? (
        <div aria-live="polite">
          <b>{state.verb} {state.done} of {state.total}</b>
          <progress max={state.total} value={state.done} />
        </div>
      ) : (
        <div class="actions">
          <button type="button" class="btn" onClick={backUp}>Back up KOReader</button>
          <button type="button" class="btn quiet" onClick={() => input.current?.click()}>Restore a backup</button>
        </div>
      )}
      {state.status === "done" && <div class={`note ${state.ok ? "good" : "bad"}`} role="status">{state.ok ? state.text : <><b>That didn't work</b>{state.text}</>}</div>}
      <p class="small" style="margin-top:12px">
        The backup can include logins KOReader has saved, for example for Wallabag or cloud storage. Keep the file private.
      </p>
      </div>
      </div>
      <input
        ref={input} type="file" hidden accept=".zip,application/zip"
        onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file) void choose(file); }}
      />
      <Confirm open={pending !== null} title="Restore this KOReader backup?" confirmLabel="Restore" onConfirm={() => pending && void restore(pending)} onCancel={() => setPending(null)}>
        <p>
          {plural(pending?.entries.length ?? 0, "file")}{pending?.model ? ` from ${pending.model}` : ""}{when ? `, saved ${when}` : ""}.
        </p>
        <p>KOReader will be closed first. Its current settings, and notes for the same books, are replaced by the ones in the backup.</p>
      </Confirm>
    </section>
  );
}

/* ------------------------------------------------------------------ */

/** Shown under the device card when the e-reader's clock is off. */
export function ClockNote({ shell, clock, onRecheck }: { shell: Shell; clock: Clock | null; onRecheck: () => Promise<void> }) {
  const [opened, setOpened] = useState(false);
  const [checking, setChecking] = useState(false);
  const problem = clockProblem(clock, -new Date().getTimezoneOffset());
  if (!clock || !problem) return null;
  const behind = clock.driftMs < 0;
  // "India Standard Time" reads better than a database name like "Asia/Calcutta".
  const zone = new Intl.DateTimeFormat(undefined, { timeZoneName: "long" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? "";
  return (
    <div class="note warn" role="status">
      <b>
        {problem.wrongTime
          ? `The e-reader's clock is ${describeDrift(clock.driftMs)} ${behind ? "behind" : "ahead"}`
          : "The e-reader is set to a different time zone"}
      </b>
      It shows {problem.shows}{clock.zone ? ` (${clock.zone.replace(/_/g, " ")} time)` : ""}.
      <details class="fixmore">
        <summary>Why and how to fix it</summary>
        {problem.wrongTime && "Secure websites refuse to open while the date is wrong, so browsing, app stores and KOReader's online catalogues fail."}
        {clock.automatic && problem.wrongTime
          ? " Connecting it to Wi-Fi usually corrects it, because automatic time is on. Or set it by hand:"
          : " To fix it:"}
        <ol class="fixsteps">
          <li>Open <b>Date &amp; time</b> on the e-reader{clock.automatic ? " and turn off the automatic options" : ""}.</li>
          {problem.wrongTime && <li>Set the date and time.</li>}
          {problem.wrongZone && <li>Choose your time zone{zone ? ` (${zone})` : ""}.</li>}
        </ol>
      </details>
      <div class="actions">
        <button type="button" class="btn small" onClick={async () => { await openDateSettings(shell); setOpened(true); }}>
          {opened ? "Opened on the e-reader" : "Open Date & time on the e-reader"}
        </button>
        <button type="button" class="btn quiet small" disabled={checking} onClick={async () => { setChecking(true); await onRecheck(); setChecking(false); }}>
          {checking ? "Checking…" : "Check again"}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */

export function SettingsTab({ shell, model }: { shell: Shell; model: string }) {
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
    <>
    <section class="group" style="margin-top:22px">
      <div class="group-head"><h2>E-ink settings</h2></div>
      <p class="hint">Changes apply on the e-reader straight away. Each one can be switched back here.</p>
      {!tweaks && !status && <p class="hint">Reading the current settings…</p>}
      {tweaks && (
        <ul class="rows settings">
          <li>
            <div class="row plain">
              <span class="name" id="anim-label"><span class="ri"><IconMotion /></span>Animations</span>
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
              <label class="name" for="sleep"><span class="ri"><IconMoon /></span>Screen sleep</label>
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
    <RefreshSection shell={shell} model={model} />
    <SleepScreens shell={shell} />
    </>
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

/* ------------------------------------------------------------------ */

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** See the e-reader's screen, tap and swipe on it, press its buttons, and type from this keyboard. */
export function ControlTab({ shell }: { shell: Shell }) {
  const [url, setUrl] = useState<string | null>(null);
  const [live, setLive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [text, setText] = useState("");
  const [enter, setEnter] = useState(false);
  const [typing, setTyping] = useState(false);
  const [asleep, setAsleep] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const press = useRef<{ x: number; y: number; at: number } | null>(null);
  const refreshSoon = useRef<() => void>(() => undefined);

  async function capture() {
    // A sleeping e-reader gives a black picture; say so instead.
    const awake = await isAwake(shell);
    setAsleep(!awake);
    if (!awake) return;
    const blob = await takeScreenshot(shell);
    const next = URL.createObjectURL(blob);
    setUrl((old) => { if (old) setTimeout(() => URL.revokeObjectURL(old), 1000); return next; });
    setError(null);
  }

  useEffect(() => {
    let stopped = false;
    let wake = () => undefined as void;
    refreshSoon.current = () => wake();
    (async () => {
      while (!stopped) {
        if (!document.hidden) {
          try {
            await capture();
          } catch (e) {
            if (!stopped) setError(errorText(e));
          }
        }
        if (!live) {
          // Not live: wait until something asks for a fresh picture.
          await new Promise<void>((resolve) => { wake = resolve; });
        } else {
          await Promise.race([sleep(document.hidden ? 1000 : 300), new Promise<void>((resolve) => { wake = resolve; })]);
        }
      }
    })();
    return () => { stopped = true; wake(); };
  }, [shell, live]);

  async function act(label: string, work: () => Promise<void>) {
    try {
      if (await ensureAwake(shell)) {
        // The first touch only wakes the screen; carry it out on the screen that's now showing.
        setAsleep(false);
      }
      await work();
      setStatus({ ok: true, text: label });
      // E-ink takes a moment to redraw before the next picture is worth taking.
      setTimeout(() => refreshSoon.current(), 500);
    } catch (e) {
      setStatus({ ok: false, text: errorText(e) });
    }
  }

  const toDevice = (e: PointerEvent) => {
    const el = img.current!;
    const rect = el.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * el.naturalWidth) / rect.width,
      y: ((e.clientY - rect.top) * el.naturalHeight) / rect.height,
      cx: e.clientX, cy: e.clientY,
    };
  };

  const bad = untypeable(text);
  return (
    <div class="remote">
      <section class="group screen-side" style="margin-top:22px">
        <div class="group-head">
          <h2>Screen</h2>
          <label class="inline-check"><input type="checkbox" checked={live} onChange={() => setLive(!live)} /> Keep updating</label>
        </div>
        <p class="hint">Click the picture to tap the e-reader there, or drag to swipe. The picture takes a second or two to catch up.</p>
        <div class={`screen ${asleep ? "asleep" : ""}`} aria-busy={!url}>
          <span class="screen-chin" aria-hidden="true" />
          {asleep && (
            <div class="sleeping">
              <b>The e-reader is asleep</b>
              <span>Wake it to see its screen. Any button below also wakes it first.</span>
              <button type="button" class="btn small" onClick={() => act("Woke the screen", () => pressKey(shell, "wake"))}>Wake screen</button>
            </div>
          )}
          {error && !url && <div class="note bad"><b>No picture</b>{error}</div>}
          {url ? (
            <img
              ref={img} src={url} alt="The e-reader's screen. Click to tap it." draggable={false}
              onPointerDown={(e) => { const p = toDevice(e); press.current = { x: p.x, y: p.y, at: Date.now() }; (e.currentTarget as Element).setPointerCapture(e.pointerId); }}
              onPointerUp={(e) => {
                const start = press.current;
                press.current = null;
                if (!start || !img.current?.naturalWidth) return;
                const end = toDevice(e);
                const scale = img.current.getBoundingClientRect().width / img.current.naturalWidth;
                const moved = Math.hypot((end.x - start.x) * scale, (end.y - start.y) * scale);
                if (moved < 12) void act(`Tapped at ${Math.round(start.x)}, ${Math.round(start.y)}`, () => tap(shell, start.x, start.y));
                else void act("Swiped", () => swipe(shell, start.x, start.y, end.x, end.y, Math.min(Math.max(Date.now() - start.at, 150), 1000)));
              }}
            />
          ) : !error && <div class="spinner" />}
        </div>
        <div class="actions keys">
          <button type="button" class="keycap" onClick={() => act("Pressed Back", () => pressKey(shell, "back"))}><IconBack /><span>Back</span></button>
          <button type="button" class="keycap" onClick={() => act("Pressed Home", () => pressKey(shell, "home"))}><IconHome /><span>Home</span></button>
          <button type="button" class="keycap" onClick={() => act("Woke the screen", () => pressKey(shell, "wake"))}><IconSun /><span>Wake</span></button>
          {!live && <button type="button" class="keycap" onClick={() => refreshSoon.current()}><IconRefresh /><span>Refresh</span></button>}
        </div>
      </section>

      <section class="group type-side">
        <div class="group-head"><span class="cat-ico t-sky"><IconKeyboard /></span><h2>Type on the e-reader</h2></div>
        <p class="hint">Tap a text box on the e-reader first, here or on the e-reader itself. Then type here and send it: handy for Wi-Fi passwords and web addresses.</p>
        <textarea
          class="field" rows={3} value={text} spellcheck={false} autocomplete="off"
          aria-label="Text to type on the e-reader" placeholder="Text to send"
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.currentTarget.form ?? e.currentTarget.parentElement)?.querySelector<HTMLButtonElement>(".send")?.click(); }}
        />
        {bad.length > 0 && <p class="small warn-text">The e-reader can't be sent {bad.slice(0, 5).map((c) => `“${c}”`).join(" ")} this way. Only plain keyboard characters work.</p>}
        <label class="inline-check"><input type="checkbox" checked={enter} onChange={() => setEnter(!enter)} /> Press Enter afterwards</label>
        <div class="actions">
          <button
            type="button" class="btn send" disabled={!text || bad.length > 0 || typing}
            onClick={async () => {
              setTyping(true);
              await act(`Typed ${plural(text.length, "character")}`, () => typeText(shell, text, enter));
              setTyping(false);
              setText("");
            }}
          >{typing ? "Typing…" : "Type it"}</button>
          <button type="button" class="btn quiet" onClick={() => act("Deleted a character", () => pressKey(shell, "delete"))}>Backspace</button>
        </div>
      </section>

      {status && <div class={`note ${status.ok ? "" : "bad"} remote-status`} role="status">{status.ok ? status.text : <><b>That didn't work</b>{status.text}</>}</div>}
    </div>
  );
}
