import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { classify, packagesFor } from "./core/classify.ts";
import { applyAll, describeAbi, installApk, readDevice, readMemory } from "./core/engine.ts";
import { type Clock, formatSize, type Health, makeSavedList, matchSavedList, parseSavedList, readClock, readHealth } from "./core/extras.ts";
import { fileHint, recommendedFor } from "./core/recommended.ts";
import type { ActionResult, AppRow, Classified, DeviceSnapshot, Shell } from "./core/types.ts";
import { BooksTab, ClockNote, ControlTab, ScreenshotDialog, SettingsTab } from "./extras.tsx";
import { Confirm } from "./ui.tsx";
import { Guide } from "./guide.tsx";
import { ArtApkDrop, ArtChip, Glyph, IconAdd, IconBook, IconCamera, IconDice, IconHome, IconPointer, IconSliders, IconSweep, IconTools, IconUnplug } from "./art.tsx";
import { Landing } from "./landing.tsx";
import { demoShell } from "./transport/demo.ts";
import { ConnectError, connectUsb, usbSupported, type UsbShell } from "./transport/webusb.ts";

type Action = "hide" | "restore";
type Tab = "clean" | "apps" | "books" | "settings" | "control";
const TABS: { id: Tab; label: string; icon: () => preact.JSX.Element; about: string }[] = [
  { id: "clean", label: "Clean up", icon: IconSweep, about: "Hide unneeded apps" },
  { id: "apps", label: "Add apps", icon: IconAdd, about: "Apps that suit e-ink" },
  { id: "books", label: "Books", icon: IconBook, about: "Send, delete, back up" },
  { id: "settings", label: "Settings", icon: IconSliders, about: "Refresh, sleep, pictures" },
  { id: "control", label: "Control", icon: IconPointer, about: "Tap and type remotely" },
];
type Phase =
  | { name: "start" }
  | { name: "connecting"; waiting: boolean }
  | { name: "reading" }
  | { name: "review" }
  | { name: "working"; action: Action; results: ActionResult[]; total: number }
  | { name: "done"; action: Action; results: ActionResult[] };

type InstallState =
  | { status: "idle" }
  | { status: "copying" | "installing"; name: string; progress: number }
  | { status: "done"; name: string; result: ActionResult };

const mb = (kb: number) => Math.round(kb / 1024);
/** Each group of recommended apps gets an icon and a colour. */
const CATEGORY_LOOK: Record<string, { icon: () => preact.JSX.Element; tone: "ink" | "accent" | "sage" | "butter" | "sky" | "plum" }> = {
  Reading: { icon: IconBook, tone: "sage" },
  "Games and puzzles": { icon: IconDice, tone: "butter" },
  "Home screen": { icon: IconHome, tone: "plum" },
  "Getting more apps": { icon: IconAdd, tone: "sky" },
  Tools: { icon: IconTools, tone: "ink" },
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function ReaderIcon() {
  return (
    <svg viewBox="0 0 22 28" aria-hidden="true">
      <rect x="1" y="1" width="20" height="26" rx="3" fill="none" stroke="currentColor" stroke-width="1.6" />
      <rect x="4" y="4" width="14" height="17" rx="1" fill="currentColor" opacity="0.14" />
      <circle cx="11" cy="24" r="1" fill="currentColor" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg class="lock" viewBox="0 0 22 22" aria-label="Kept" role="img">
      <rect x="5" y="10" width="12" height="8" rx="2" fill="none" stroke="currentColor" stroke-width="1.6" />
      <path d="M8 10V7.5a3 3 0 0 1 6 0V10" fill="none" stroke="currentColor" stroke-width="1.6" />
    </svg>
  );
}

const ICON = { fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" } as const;

function CheckIcon() {
  return <svg class="ico" viewBox="0 0 20 20" aria-hidden="true" {...ICON}><path d="M4.5 10.5l3.5 3.5 7.5-8" /></svg>;
}
function AlertIcon() {
  return <svg class="ico" viewBox="0 0 20 20" aria-hidden="true" {...ICON}><path d="M10 5.5v5.5M10 14.2v.3" /><circle cx="10" cy="10" r="7.5" /></svg>;
}
function ExternalIcon() {
  return <svg class="ico small" viewBox="0 0 20 20" aria-hidden="true" {...ICON}><path d="M8 5h7v7M15 5l-9 9" /></svg>;
}

/** Quiet facts about a row: where it shows up and what it costs. */
function Meta({ row }: { row: AppRow }) {
  const facts = [
    row.members && plural(row.members.length, "app"),
    row.hasIcon && "on your home screen",
    row.memoryKb >= 1024 && `using ${mb(row.memoryKb)} MB now`,
  ].filter(Boolean);
  return facts.length ? <span class="meta">{facts.join(" · ")}</span> : null;
}

function PickRow({ row, checked, onToggle, showId }: { row: AppRow; checked: boolean; onToggle: () => void; showId?: boolean }) {
  return (
    <li>
      <label class="row">
        <input type="checkbox" checked={checked} onChange={onToggle} />
        <Glyph name={row.name} tone={row.verdict === "remove" ? "accent" : row.verdict === "optional" ? "butter" : "ink"} />
        <span class="name">{row.name}</span>
        <Meta row={row} />
        <span class="about">{row.about}</span>
        {row.note && row.verdict === "optional" && <span class="lose"><b>You lose:</b> {row.note}</span>}
        {showId && <span class="id">{row.members ? row.members.join(" · ") : row.id}</span>}
      </label>
    </li>
  );
}

function AddApps(props: {
  snapshot: DeviceSnapshot; state: InstallState; busy: boolean; onPick: () => void; onDrop: (file: File) => void;
}) {
  const { snapshot, state, busy } = props;
  const [over, setOver] = useState(false);
  const rows = recommendedFor(snapshot);
  const abi = describeAbi(snapshot);
  const categories = [...new Set(rows.map((r) => r.category))];
  return (
    <>
      {abi.abi && (
        <section class="need" aria-label="Which download to choose">
          <div class="need-art"><ArtChip label={abi.abi === "armeabi-v7a" ? "32-bit" : abi.abi === "arm64-v8a" ? "64-bit" : abi.abi} /></div>
          <div>
          <h2>This e-reader needs {abi.plain} files <code>{abi.abi}</code></h2>
          <p>
            Many apps offer a separate download for each processor type, and the first one on the page is usually for
            newer 64-bit devices. Pick the file with <code>{abi.abi}</code> or <code>universal</code> in its name.
            {abi.abi === "armeabi-v7a" && <> Files marked <code>arm64</code> will not install on this e-reader.</>}
          </p>
          </div>
        </section>
      )}

      <section class="group" style="margin-top:22px">
        <div class="group-head"><h2>Install an app file</h2></div>
        <p class="hint">
          Download an app's <code>.apk</code> file to this computer, then send it to the e-reader from here. This works
          even when the e-reader has no app store.
        </p>
        <div
          class={`drop ${over ? "over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); if (!busy) setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const file = e.dataTransfer?.files?.[0]; if (file && !busy) props.onDrop(file); }}
        >
          {busy && state.status !== "idle" && state.status !== "done" ? (
            <div aria-live="polite" style="width:100%">
              <b>{state.status === "copying" ? `Copying ${state.name}` : `Installing ${state.name}`}</b>
              <progress max={1} value={state.status === "copying" ? state.progress : undefined} />
              <span class="small">{state.status === "copying" ? `${Math.round(state.progress * 100)}% copied. Keep the cable plugged in.` : "The e-reader is installing it. This can take a minute on older devices."}</span>
            </div>
          ) : (
            <>
              <span class="drop-art"><ArtApkDrop /></span>
              <span class="drop-text">
                <b>Drop an app file here</b>
                <span class="small">An <code>.apk</code> you downloaded to this computer</span>
              </span>
              <button type="button" class="btn" onClick={props.onPick}>Choose a file</button>
            </>
          )}
        </div>
        {state.status === "done" && (
          <div class={`note ${state.result.ok ? "good" : "bad"}`} role="status">
            <b>{state.result.ok ? `${state.name} is installed` : `${state.name} was not installed`}</b>
            {state.result.ok ? "It's on the e-reader's home screen or app list now." : state.result.detail}
          </div>
        )}
        <p class="small" style="margin-top:12px">
          Only install files from an app's own page or a store you trust.
        </p>
      </section>

      {categories.map((category) => {
        const look = CATEGORY_LOOK[category] ?? CATEGORY_LOOK.Tools;
        return (
          <section class="group">
            <div class="group-head"><span class={`cat-ico t-${look.tone}`}><look.icon /></span><h2>{category}</h2></div>
            <ul class="apptiles">
              {rows.filter((r) => r.category === category).map((app) => (
                <li class={app.installed ? "has" : ""}>
                  <div class="apptile-top">
                    <Glyph name={app.name} tone={look.tone} />
                    <span class="name">{app.name}</span>
                    {app.installed && <span class="chip live">Installed</span>}
                  </div>
                  <p class="about">{app.why}</p>
                  {!app.installed && (() => {
                    const hint = fileHint(app, abi.all);
                    if (hint === null) return <p class="pick none">No download for this e-reader's processor ({abi.abi}).</p>;
                    return hint ? <p class="pick"><b>Choose:</b> {hint}</p> : null;
                  })()}
                  <a class="btn quiet small getit" href={app.url} target="_blank" rel="noopener noreferrer">Get it from {app.source} <ExternalIcon /></a>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p class="small" style="margin-top:18px">
        These are suggestions, not endorsements, and they are all free and open source. Clean Slate doesn't download
        anything itself: the links open each app's own page. Some may need a newer Android than older e-readers have.
      </p>
    </>
  );
}

function App() {
  const [phase, setPhase] = useState<Phase>({ name: "start" });
  const [shell, setShell] = useState<Shell | null>(null);
  const [snapshot, setSnapshot] = useState<DeviceSnapshot | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [advanced, setAdvanced] = useState(false);
  const [showIds, setShowIds] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [confirming, setConfirming] = useState<null | "remove" | "restoreAll">(null);
  const [rebooted, setRebooted] = useState(false);
  const [tab, setTab] = useState<Tab>("clean");
  const [health, setHealth] = useState<Health | null>(null);
  const [clock, setClock] = useState<Clock | null>(null);
  const [shotOpen, setShotOpen] = useState(false);
  const listInput = useRef<HTMLInputElement>(null);
  const [installing, setInstalling] = useState<InstallState>({ status: "idle" });
  const fileInput = useRef<HTMLInputElement>(null);
  const shellRef = useRef<Shell | null>(null);

  // Links can open the demo directly: "?demo" for the list, "?demo=apps" (or books, settings) for a tab, "?guide" for the guide.
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    if (query.has("guide")) setGuideOpen(true);
    const wanted = TABS.find((t) => t.id === query.get("demo"));
    if (query.has("demo")) void connect("demo").then(() => wanted && setTab(wanted.id));
  }, []);

  // On a phone the tabs scroll sideways; keep the chosen one in sight.
  useEffect(() => {
    // On phones the tool menu scrolls sideways: bring the chosen tool into view without moving the page.
    const nav = document.querySelector<HTMLElement>(".railnav");
    const chosen = nav?.querySelector<HTMLElement>("[aria-selected=true]");
    if (nav && chosen && nav.scrollWidth > nav.clientWidth) {
      nav.scrollTo({ left: chosen.offsetLeft - (nav.clientWidth - chosen.offsetWidth) / 2, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }, [tab, phase.name]);

  const lists: Classified | null = useMemo(() => (snapshot ? classify(snapshot) : null), [snapshot]);
  const pickable = lists ? [...lists.remove, ...lists.optional, ...(advanced ? lists.unknown : [])] : [];
  const chosen = pickable.filter((row) => selected.has(row.id));
  const chosenIds = packagesFor(chosen, "hide");
  const chosenMemory = chosen.reduce((sum, row) => sum + row.memoryKb, 0);
  const nameOf = (id: string) => {
    const all = lists ? [...lists.remove, ...lists.optional, ...lists.unknown, ...lists.hidden, ...lists.keep] : [];
    const row = all.find((r) => r.id === id) ?? all.find((r) => r.members?.includes(id));
    return row ? (row.members ? `${row.name}: ${id}` : row.name) : id;
  };

  function reset(message?: string) {
    shellRef.current = null;
    setShell(null);
    setSnapshot(null);
    setSelected(new Set());
    setAdvanced(false);
    setRebooted(false);
    setTab("clean");
    setHealth(null);
    setClock(null);
    setShotOpen(false);
    setInstalling({ status: "idle" });
    setNotice(null);
    setError(message ?? null);
    setPhase({ name: "start" });
  }

  async function load(active: Shell, keepSelection = false) {
    setPhase({ name: "reading" });
    try {
      const snap = await readDevice(active);
      if (shellRef.current !== active) return;
      setSnapshot(snap);
      if (!keepSelection) setSelected(new Set(classify(snap).remove.map((row) => row.id)));
      setPhase({ name: "review" });
      void refreshHealth(active).then(() => refreshClock(active));
      // Memory figures take a while on slow e-readers, so they arrive after the list is on screen.
      const memoryKb = await readMemory(active, snap);
      if (shellRef.current === active && Object.keys(memoryKb).length) {
        setSnapshot((current) => (current === snap ? { ...snap, memoryKb } : current));
      }
    } catch (e) {
      if (shellRef.current === active) await disconnect(e instanceof Error ? e.message : String(e));
    }
  }

  async function refreshHealth(active: Shell) {
    const next = await readHealth(active);
    if (shellRef.current === active) setHealth(next);
  }

  async function refreshClock(active: Shell) {
    const next = await readClock(active);
    if (shellRef.current === active) setClock(next);
  }

  function saveList() {
    if (!snapshot || !lists) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(makeSavedList(snapshot, lists), null, 2)], { type: "application/json" }));
    link.download = `clean-slate-list-${(snapshot.model || "e-reader").replace(/\W+/g, "-")}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function loadList(file: File) {
    if (!lists) return;
    setError(null);
    try {
      const saved = parseSavedList(await file.text());
      const match = matchSavedList(saved, lists);
      if (match.needsAdvanced) setAdvanced(true);
      setSelected(new Set(match.rows));
      const extra = [
        match.alreadyHidden && `${match.alreadyHidden} already hidden here`,
        match.skipped && `${match.skipped} not on this e-reader or kept for safety`,
      ].filter(Boolean).join(", ");
      setNotice(
        (match.rows.length
          ? `Ticked ${plural(match.rows.length, "app")} from ${saved.model ? `the list saved on ${saved.model}` : "your saved list"}. Check ${match.rows.length === 1 ? "it" : "them"}, then press Remove.`
          : "Nothing in that list is left to hide on this e-reader.") + (extra ? ` (${extra}.)` : ""),
      );
    } catch (e) {
      setNotice(null);
      setError(e instanceof Error ? e.message : String(e));
    }
    // The link is at the bottom of the list; the result shows near the top.
    requestAnimationFrame(() => document.querySelector("main [role=alert], main .note[role=status]")?.scrollIntoView({ block: "center" }));
  }

  async function connect(kind: "usb" | "demo") {
    setError(null);
    setPhase({ name: "connecting", waiting: false });
    const asked = Date.now();
    try {
      const active: Shell =
        kind === "demo"
          ? demoShell()
          : await connectUsb(undefined, "Clean Slate", () => setPhase({ name: "connecting", waiting: true }));
      shellRef.current = active;
      setShell(active);
      if (kind === "usb") {
        void (active as UsbShell).disconnected.then(() => {
          if (shellRef.current === active) reset("The e-reader was disconnected. Anything already hidden stays hidden; connect again to carry on.");
        });
      }
      await load(active);
    } catch (e) {
      if (e instanceof ConnectError && e.kind === "cancelled") {
        // Nobody closes a device list in under half a second: the browser never showed one.
        return reset(
          Date.now() - asked < 500
            ? "This browser didn't show a list of USB devices. Open this page in Chrome or Edge itself, not inside another app."
            : undefined,
        );
      }
      reset(e instanceof Error ? e.message : String(e));
    }
  }

  async function disconnect(message?: string) {
    const active = shellRef.current;
    shellRef.current = null;
    await active?.close().catch(() => undefined);
    reset(message);
  }

  async function run(action: Action, ids: string[]) {
    const active = shellRef.current;
    if (!active || !ids.length) return;
    setConfirming(null);
    setNotice(null);
    setPhase({ name: "working", action, results: [], total: ids.length });
    const results = await applyAll(active, ids, action, (result) =>
      setPhase((p) => (p.name === "working" ? { ...p, results: [...p.results, result] } : p)),
    );
    if (shellRef.current !== active) return;
    setPhase({ name: "done", action, results });
    void refreshHealth(active);
    try {
      const snap = await readDevice(active);
      if (shellRef.current === active) {
        // Memory figures from before are still a fair guide for the apps that remain.
        setSnapshot((previous) => ({ ...snap, memoryKb: previous?.memoryKb ?? {} }));
        setSelected(new Set());
      }
    } catch {
      /* The done screen still shows what happened; the list refreshes on the next visit. */
    }
  }

  async function install(file: File) {
    const active = shellRef.current;
    if (!active) return;
    setInstalling({ status: "copying", name: file.name, progress: 0 });
    const result = await installApk(
      active, file,
      (progress) => setInstalling({ status: progress >= 1 ? "installing" : "copying", name: file.name, progress }),
      snapshot ? describeAbi(snapshot).all : [],
    );
    if (shellRef.current !== active) return;
    setInstalling({ status: "done", name: file.name, result });
    if (!result.ok) return;
    try {
      const snap = await readDevice(active);
      if (shellRef.current === active) setSnapshot((previous) => ({ ...snap, memoryKb: previous?.memoryKb ?? {} }));
    } catch {
      /* The app is installed; the list catches up on the next read. */
    }
  }

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function saveRecord(results: ActionResult[], action: Action) {
    const lines = [
      `Clean Slate record — ${new Date().toLocaleString()}`,
      `E-reader: ${snapshot?.maker ?? ""} ${snapshot?.model ?? ""} (Android ${snapshot?.android ?? "?"})`,
      `Action: ${action === "hide" ? "hid" : "restored"} ${plural(results.length, "app")}`,
      "",
      ...results.map((r) => `${r.ok ? "OK  " : "FAIL"}  ${r.id}  ${r.ok ? "" : "— " + r.detail}`),
      "",
      "Every hidden app can be restored from the Clean Slate page under \"Hidden now\".",
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" }));
    link.download = `clean-slate-${(snapshot?.model || "e-reader").replace(/\W+/g, "-")}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const deviceName = snapshot ? (lists?.profile?.name ?? [snapshot.maker, snapshot.model].filter(Boolean).join(" ")) : "";

  return (
    <div class="wrap">
      <header class="island">
        <button type="button" class="brand" onClick={() => window.scrollTo({ top: 0 })} aria-label="Clean Slate">
          <ReaderIcon /> Clean Slate
        </button>
        {shell && <span class={`chip ${shell.kind === "demo" ? "warn" : "live"}`}>{shell.kind === "demo" ? "Demo" : "Connected"}</span>}
        <button type="button" class="navlink" onClick={() => setGuideOpen(true)}>How it works</button>
        {shell && <button type="button" class="navlink" onClick={() => disconnect()}><IconUnplug /><span class="nl-text">Disconnect</span></button>}
      </header>

      <main>
        {error && (
          <div class="note bad" role="alert">
            <b>That didn't work</b>
            {error}
            <div><button type="button" class="btn quiet small" onClick={() => setGuideOpen(true)}>Open the troubleshooting guide</button></div>
          </div>
        )}

        {phase.name === "start" && (
          <Landing usb={usbSupported()} onConnect={(kind) => connect(kind)} onGuide={() => setGuideOpen(true)} />
        )}

        {phase.name === "connecting" && (
          <section class="center" aria-live="polite">
            <div class="spinner" />
            {phase.waiting ? (
              <>
                <h2>Look at your e-reader</h2>
                <p>It is asking <b>Allow USB debugging?</b> Tick <b>Always allow from this computer</b> and tap <b>OK</b>. Wake the screen if it's asleep.</p>
              </>
            ) : (
              <>
                <h2>Choose your e-reader</h2>
                <p>Pick it from the browser's list and press <b>Connect</b>. If the list is empty, check the cable and that USB debugging is on.</p>
              </>
            )}
            <button type="button" class="linkbtn" onClick={() => disconnect()}>Cancel</button>
          </section>
        )}

        {phase.name === "reading" && (
          <section class="center" aria-live="polite">
            <div class="spinner" />
            <h2>Reading the list of apps</h2>
            <p>This takes up to 20 seconds on older e-readers. Nothing is being changed.</p>
          </section>
        )}

        {phase.name === "review" && snapshot && lists && (
          <div class="studio">
            <aside class="rail">
              <section class="bezel devicecard">
                <div class="core">
                  <div class="dc-top">
                    <span class="mini-reader" aria-hidden="true"><span>{(snapshot.model || "?").slice(0, 3)}</span></span>
                    <div>
                      <h2>{deviceName || "Your e-reader"}</h2>
                      <div class="facts">Android {snapshot.android || "?"}{snapshot.ramMb ? ` · ${snapshot.ramMb} MB` : ""}</div>
                    </div>
                  </div>
                  <div class="meters">
                    {health?.battery != null && (
                      <div class="meter-row"><span>Battery{health.charging ? " · charging" : ""}</span><b>{health.battery}%</b>
                        <span class="meter" style={`--v:${health.battery}%`} /></div>
                    )}
                    {health?.freeMb != null && health.totalMb ? (
                      <div class="meter-row"><span>Storage free</span><b>{formatSize(health.freeMb)}</b>
                        <span class="meter sage" style={`--v:${Math.round((health.freeMb / health.totalMb) * 100)}%`} /></div>
                    ) : null}
                    <div class="meter-row plainfacts"><span>{plural(snapshot.packages.length, "app")}</span><span>{lists.hidden.length} hidden</span></div>
                  </div>
                  <button type="button" class="pill ghost small wide" onClick={() => setShotOpen(true)}><IconCamera /> Screenshot</button>
                </div>
              </section>
              <nav class="railnav" role="tablist" aria-label="Tools">
                {TABS.map((t) => (
                  <button type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                    <span class="rn-ico"><t.icon /></span>
                    <span class="rn-text"><b>{t.label}</b><small>{t.about}</small></span>
                  </button>
                ))}
              </nav>
            </aside>
            <div class="desk">
            {shell && <ClockNote shell={shell} clock={clock} onRecheck={() => refreshClock(shell)} />}
            {tab === "clean" && (lists.profile ? (
              <div class="note good"><b>The suggestions below were checked on a real {lists.profile.name}</b>{lists.profile.credit ?? ""}</div>
            ) : (
              <div class="note warn"><b>We don't have a checked list for this model yet</b>Clean Slate is using general rules and being extra careful: your home screen, keyboard and web engine are locked, and anything it doesn't know is left alone.</div>
            ))}

            {tab === "books" && shell ? (
              <BooksTab shell={shell} health={health} snapshot={snapshot} onSent={() => shell && void refreshHealth(shell)} />
            ) : tab === "settings" && shell ? (
              <SettingsTab shell={shell} model={snapshot?.model || "e-reader"} />
            ) : tab === "control" && shell ? (
              <ControlTab shell={shell} />
            ) : tab === "apps" ? (
              <AddApps
                snapshot={snapshot}
                state={installing}
                busy={installing.status === "copying" || installing.status === "installing"}
                onPick={() => fileInput.current?.click()}
                onDrop={install}
              />
            ) : (
              <>
            {notice && <div class="note good" role="status">{notice}</div>}

            {lists.remove.length > 0 && (
              <section class="group">
                <div class="group-head">
                  <h2>Recommended to remove</h2><span class="count">{lists.remove.length}</span>
                  <button type="button" class="linkbtn" onClick={() => {
                    const all = lists.remove.every((r) => selected.has(r.id));
                    setSelected((cur) => { const next = new Set(cur); lists.remove.forEach((r) => (all ? next.delete(r.id) : next.add(r.id))); return next; });
                  }}>{lists.remove.every((r) => selected.has(r.id)) ? "Untick all" : "Tick all"}</button>
                </div>
                <p class="hint">Safe to hide on this e-reader. Reading, Wi-Fi and updates keep working.</p>
                <ul class="rows tiles">{lists.remove.map((row) => <PickRow row={row} checked={selected.has(row.id)} onToggle={() => toggle(row.id)} showId={showIds} />)}</ul>
              </section>
            )}

            {lists.optional.length > 0 && (
              <section class="group">
                <div class="group-head"><h2>Your choice</h2><span class="count">{lists.optional.length}</span></div>
                <p class="hint">The e-reader works without these, but each one takes something away. Tick only what you won't miss.</p>
                <ul class="rows tiles">{lists.optional.map((row) => <PickRow row={row} checked={selected.has(row.id)} onToggle={() => toggle(row.id)} showId={showIds} />)}</ul>
              </section>
            )}

            {lists.remove.length + lists.optional.length === 0 && (
              <div class="note"><b>Nothing left to suggest</b>Everything we'd recommend removing is already hidden.</div>
            )}

            {lists.hidden.length > 0 && (
              <section class="group">
                <div class="group-head">
                  <h2>Hidden now</h2><span class="count">{lists.hidden.length}</span>
                  <button type="button" class="linkbtn" onClick={() => setConfirming("restoreAll")}>Restore all</button>
                </div>
                <p class="hint">These are switched off but still on the e-reader. Restoring brings one back as new.</p>
                <ul class="rows">
                  {lists.hidden.map((row) => (
                    <li>
                      <div class="row plain">
                        <span class="name">{row.name}{row.members && <span class="meta inline">{row.hiddenMembers!.length} of {row.members.length} hidden</span>}</span>
                        <span class="side"><button type="button" class="btn quiet small" onClick={() => run("restore", packagesFor([row], "restore"))}>Restore</button></span>
                        <span class="about">{row.about}</span>
                        {showIds && <span class="id">{(row.hiddenMembers ?? [row.id]).join(" · ")}</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <details class="more">
              <summary>Kept for safety <span>{lists.keep.length} apps the e-reader needs</span></summary>
              <div class="inside">
                <p class="hint">These can't be selected. Removing any of them risks an e-reader that won't start, type or open books.</p>
                <ul class="rows">
                  {lists.keep.map((row) => (
                    <li><div class="row"><LockIcon /><span class="name">{row.name}</span><span class="why">{row.note ?? row.about}</span>{showIds && <span class="id">{row.id}</span>}</div></li>
                  ))}
                </ul>
              </div>
            </details>

            {lists.unknown.length > 0 && (
              <details class="more">
                <summary>Not recognised <span>{lists.unknown.length} left alone</span></summary>
                <div class="inside">
                  <p class="hint">We don't have notes on these, so they stay unless you decide otherwise. Look one up by its id before removing it.</p>
                  <label style="display:flex;gap:10px;align-items:center;margin:0 0 12px;font-size:15px">
                    <input type="checkbox" checked={advanced} onChange={() => { setAdvanced(!advanced); if (advanced) setSelected((cur) => new Set([...cur].filter((id) => !lists.unknown.some((r) => r.id === id)))); }} />
                    I know what these are. Let me select them.
                  </label>
                  <ul class="rows">
                    {lists.unknown.map((row) => advanced
                      ? <PickRow row={row} checked={selected.has(row.id)} onToggle={() => toggle(row.id)} showId />
                      : <li><div class="row plain"><span class="name">{row.name}</span><span class="id">{row.id}</span></div></li>)}
                  </ul>
                </div>
              </details>
            )}

            <p class="tools">
              <button type="button" class="linkbtn" onClick={() => setShowIds(!showIds)}>{showIds ? "Hide technical app ids" : "Show technical app ids"}</button>
              {lists.hidden.length > 0 && <button type="button" class="linkbtn" onClick={saveList}>Save this cleanup as a file</button>}
              <button type="button" class="linkbtn" onClick={() => listInput.current?.click()}>Load a saved cleanup</button>
            </p>
            <input
              ref={listInput} type="file" hidden accept=".json,application/json"
              onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file) void loadList(file); }}
            />

            <div class="bar">
              <div class="inner">
                <div class="summary">
                  <b>{chosenIds.length ? `${plural(chosenIds.length, "app")} selected` : "Nothing selected"}</b>
                  <span>{chosenIds.length ? (chosenMemory >= 1024 ? `Frees about ${mb(chosenMemory)} MB of memory.` : "Ready to hide.") : "Tick the apps you want to hide."}</span>
                </div>
                <button type="button" class="btn" disabled={!chosenIds.length} onClick={() => setConfirming("remove")}>Remove {chosenIds.length ? plural(chosenIds.length, "app") : ""}</button>
              </div>
            </div>
              </>
            )}
            <input
              ref={fileInput} type="file" hidden accept=".apk,application/vnd.android.package-archive"
              onChange={(e) => {
                const input = e.currentTarget;
                const file = input.files?.[0];
                input.value = "";
                if (file) void install(file);
              }}
            />
            </div>
          </div>
        )}

        {phase.name === "working" && (
          <section class="card" aria-live="polite">
            <h2>{phase.action === "hide" ? "Hiding apps" : "Restoring apps"}</h2>
            <p style="color:var(--soft);margin-top:6px">Keep the cable plugged in. {phase.results.length} of {phase.total} done.</p>
            <progress max={phase.total} value={phase.results.length} />
            <ul class="log">
              {phase.results.map((r) => (
                <li class={r.ok ? "ok" : "fail"}><span class="mark">{r.ok ? <CheckIcon /> : <AlertIcon />}</span><span>{nameOf(r.id)}{!r.ok && <small>{r.detail}</small>}</span></li>
              ))}
            </ul>
          </section>
        )}

        {phase.name === "done" && (() => {
          const ok = phase.results.filter((r) => r.ok);
          const failed = phase.results.filter((r) => !r.ok);
          const verb = phase.action === "hide" ? "hidden" : "restored";
          return (
            <section class="card">
              <h2>{failed.length === 0 ? `${plural(ok.length, "app")} ${verb}` : `${ok.length} ${verb}, ${failed.length} couldn't be`}</h2>
              <p style="color:var(--soft);margin-top:8px">
                {phase.action === "hide"
                  ? "Restart the e-reader so the freed memory is released."
                  : "Restart the e-reader if one doesn't show up straight away."}
              </p>
              {failed.length > 0 && (
                <ul class="log">{failed.map((r) => <li class="fail"><span class="mark"><AlertIcon /></span><span>{nameOf(r.id)}<small>{r.detail}</small></span></li>)}</ul>
              )}
              <div class="actions" style="margin-top:18px">
                {shell?.kind === "usb" && !rebooted && (
                  <button type="button" class="btn" onClick={async () => { setRebooted(true); await (shell as UsbShell).reboot(); }}>Restart e-reader</button>
                )}
                {rebooted
                  ? <span class="chip">Restarting. Connect again once it's back.</span>
                  : <button type="button" class={`btn ${shell?.kind === "usb" ? "quiet" : ""}`} onClick={() => setPhase({ name: "review" })}>Back to the list</button>}
                <button type="button" class="btn quiet" onClick={() => saveRecord(phase.results, phase.action)}>Save a record</button>
              </div>
            </section>
          );
        })()}
      </main>

      <footer class="foot">
        Clean Slate runs in your browser and sends nothing anywhere. Free and open source (MIT).
        Not affiliated with any e-reader maker.
      </footer>

      <Confirm open={confirming === "remove"} title={`Hide ${plural(chosenIds.length, "app")}?`} confirmLabel={`Hide ${plural(chosenIds.length, "app")}`} onConfirm={() => run("hide", chosenIds)} onCancel={() => setConfirming(null)}>
        <ul class="plain">{chosen.map((row) => <li>{row.name}{row.members ? ` (${plural(row.members.length, "app")})` : ""}</li>)}</ul>
        {chosen.some((r) => r.verdict === "optional" || r.verdict === "unknown") && (
          <div class="note warn" style="margin:0 0 12px">
            <b>You've ticked things outside the recommended list</b>
            {chosen.filter((r) => r.verdict === "optional" && r.note).map((r) => <div>{r.name}. You lose: {r.note}</div>)}
            {chosen.some((r) => r.verdict === "unknown") && <div>Not-recognised apps may be needed by the e-reader. Restore them if anything misbehaves.</div>}
          </div>
        )}
        <p>The apps are switched off, not erased. Each one's own settings and saved data are cleared, and you can restore any of them from this page.</p>
      </Confirm>

      <Confirm open={confirming === "restoreAll"} title="Restore every hidden app?" confirmLabel="Restore all" onConfirm={() => run("restore", packagesFor(lists?.hidden ?? [], "restore"))} onCancel={() => setConfirming(null)}>
        <p>This brings back all {plural(packagesFor(lists?.hidden ?? [], "restore").length, "hidden app")}, as they were when the e-reader was new.</p>
      </Confirm>

      <Guide open={guideOpen} onClose={() => setGuideOpen(false)} />
      {shell && <ScreenshotDialog shell={shell} open={shotOpen} onClose={() => setShotOpen(false)} name={deviceName} />}
    </div>
  );
}

render(<App />, document.getElementById("app")!);
