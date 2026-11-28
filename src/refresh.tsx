import { useEffect, useRef, useState } from "preact/hooks";
import { ensureAwake } from "./core/extras.ts";
import { IconBook, IconBrowser, IconImage, IconRefresh, IconSweep } from "./art.tsx";
import { fullRefresh, PAGE_CHOICES, readRefresh, type RefreshState, setA2, setPagesPerFull } from "./core/refresh.ts";
import type { Shell } from "./core/types.ts";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/* ------------------------------------------------------------------ */
/* The modes                                                           */

type ModeKey = "full" | "partial" | "regal" | "a2";

interface Mode {
  key: ModeKey;
  name: string;
  /** Milliseconds a page change takes in the simulation; close to real panels. */
  ms: number;
  flash: boolean;
  greys: 2 | 16;
  /** How much of the previous page each change leaves behind, and the most it builds up to. */
  ghostStep: number;
  ghostMax: number;
  speed: string;
  ghosting: string;
  bestFor: string;
  calledBy: string;
}

const MODES: Mode[] = [
  {
    key: "full", name: "Full refresh", ms: 480, flash: true, greys: 16, ghostStep: 0, ghostMax: 0,
    speed: "About half a second, with a black flash",
    ghosting: "None. It also wipes away ghosts left by other modes",
    bestFor: "Pictures, comics, book covers, and clearing ghosts",
    calledBy: "GC16. Kindle's “Page refresh”, Kobo's “Full refresh”, Boox “HD”",
  },
  {
    key: "partial", name: "Partial", ms: 260, flash: false, greys: 16, ghostStep: 0.1, ghostMax: 0.34,
    speed: "About a quarter of a second, no flash",
    ghosting: "A faint shadow of earlier pages builds up",
    bestFor: "Reading plain text, with a full refresh every few pages",
    calledBy: "GL16. The normal mode on most e-readers, including the X6",
  },
  {
    key: "regal", name: "Regal", ms: 300, flash: false, greys: 16, ghostStep: 0.025, ghostMax: 0.1,
    speed: "About a third of a second, no flash",
    ghosting: "Very little: the panel tidies the leftovers as it goes",
    bestFor: "Long reading sessions with almost no flashing",
    calledBy: "GLR16 or GLD16. Many Kindles and Kobos use it on their own; older Boox call it “Regal”",
  },
  {
    key: "a2", name: "A2 (fast)", ms: 110, flash: false, greys: 2, ghostStep: 0.14, ghostMax: 0.46,
    speed: "About a tenth of a second",
    ghosting: "Heavy, and greys are lost: only black and white",
    bestFor: "Scrolling, web pages, menus, typing and handwriting",
    calledBy: "A2 or DU. Boox “Fast” and “Ultrafast” (once “A2” and “X mode”), Boyue's “A2”",
  },
];

/* ------------------------------------------------------------------ */
/* A simulated e-ink page                                              */

const W = 300;
const H = 400;

const PAGES = [
  {
    title: "Chapter One",
    text: "The lighthouse keeper woke before the gulls. He climbed the hundred steps with a lamp in one hand and a cup in the other, and by the time he reached the top the sea had turned from black to the colour of slate.",
  },
  {
    title: "",
    text: "Below him the village was still asleep. Smoke rose from one chimney only, the baker's, thin and straight in the windless air. He wrote the time in the log, as he had every morning for thirty years, and watched the boats.",
  },
  {
    title: "",
    text: "By noon the wind had come round to the west. The keeper knew what that meant. He brought in the washing, checked the oil, and put the kettle on, because a storm is easier to watch with something warm in your hands.",
  },
];

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Draws one page: a picture with soft greys above, then text. */
function drawPage(canvas: HTMLCanvasElement, index: number, greys: 2 | 16) {
  const ctx = canvas.getContext("2d")!;
  const scale = canvas.width / W;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  // A small landscape in greys: sky, hills and sun, different on each page.
  const sky = ctx.createLinearGradient(0, 22, 0, 150);
  sky.addColorStop(0, "#d9d9d9");
  sky.addColorStop(1, "#7a7a7a");
  ctx.fillStyle = sky;
  ctx.fillRect(24, 22, 252, 128);
  ctx.fillStyle = "#f2f2f2";
  ctx.beginPath();
  ctx.arc(70 + index * 70, 64, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#4a4a4a";
  ctx.beginPath();
  ctx.moveTo(24, 150);
  ctx.quadraticCurveTo(110 + index * 20, 82, 190, 122);
  ctx.quadraticCurveTo(240, 100, 276, 118);
  ctx.lineTo(276, 150);
  ctx.fill();
  ctx.fillStyle = "#1d1d1d";
  ctx.font = "600 17px Georgia, serif";
  let y = 178;
  const page = PAGES[index % PAGES.length];
  if (page.title) { ctx.fillText(page.title, 24, y); y += 26; }
  ctx.font = "15px Georgia, serif";
  for (const line of wrap(ctx, page.text, 252)) { ctx.fillText(line, 24, y); y += 22; }
  ctx.fillStyle = "#777";
  ctx.font = "11px Georgia, serif";
  ctx.fillText(String(index + 1), W / 2 - 3, H - 14);
  if (greys === 2) {
    // A2 has only black and white: every pixel goes to whichever is nearer.
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = image.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 < 128 ? 30 : 255;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(image, 0, 0);
  }
}

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function Simulator() {
  const screen = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<ModeKey>("partial");
  const [page, setPage] = useState(0);
  const [ghost, setGhost] = useState(0);
  const [since, setSince] = useState(0);
  const [busy, setBusy] = useState(false);
  const [flashNote, setFlashNote] = useState(false);
  const last = useRef<{ page: number; greys: 2 | 16 } | null>(null);
  const current = MODES.find((m) => m.key === mode)!;

  /** Paints the page with the ghost of the one before it showing through. */
  function paint(index: number, greys: 2 | 16, ghostLevel: number) {
    const canvas = screen.current;
    if (!canvas) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== W * ratio) { canvas.width = W * ratio; canvas.height = H * ratio; }
    drawPage(canvas, index, greys);
    const before = last.current;
    if (before && ghostLevel > 0) {
      const old = document.createElement("canvas");
      old.width = canvas.width; old.height = canvas.height;
      drawPage(old, before.page, before.greys);
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = ghostLevel;
      ctx.drawImage(old, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
  }

  useEffect(() => { paint(0, 16, 0); last.current = { page: 0, greys: 16 }; }, []);

  async function flash() {
    const canvas = screen.current!;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (reducedMotion()) { setFlashNote(true); await wait(500); setFlashNote(false); return; }
    ctx.fillStyle = "#1d1d1d"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await wait(150);
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await wait(130);
  }

  async function turn(m: Mode, next: number) {
    setBusy(true);
    const started = performance.now();
    let level = ghost;
    if (m.flash) {
      await flash();
      level = 0;
      setSince(0);
    } else {
      // Ghosts only build up; a gentler mode adds less, but only a full refresh clears them.
      level = Math.max(ghost, Math.min(m.ghostMax, ghost + m.ghostStep));
      // Particles settle in steps: show the change half done before the final page.
      if (m.ms > 150 && !reducedMotion()) { paint(next, m.greys, Math.min(0.55, level + 0.3)); await wait(m.ms * 0.5); }
      setSince((s) => s + 1);
    }
    paint(next, m.greys, level);
    last.current = { page: next, greys: m.greys };
    setGhost(level);
    setPage(next);
    await wait(Math.max(0, m.ms - (performance.now() - started)));
    setBusy(false);
  }

  return (
    <div class="sim">
      <div class="sim-panel">
        <div class="sim-screen">
          <canvas ref={screen} width={W} height={H} role="img" aria-label={`Simulated e-ink page ${page + 1} in ${current.name} mode${ghost > 0.05 ? ", with ghosting" : ""}`} />
          {flashNote && <span class="sim-flash">Flash</span>}
        </div>
        <div class="sim-meter">
          <span>Ghosting</span>
          <meter min={0} max={0.46} value={ghost} aria-label="How much ghosting has built up" />
          <span class="small">{since === 0 ? "Clean" : `${since} ${since === 1 ? "page" : "pages"} since a full refresh`}</span>
        </div>
      </div>
      <div class="sim-side">
        <div class="seg" role="radiogroup" aria-label="Refresh mode">
          {MODES.map((m) => (
            <button type="button" role="radio" aria-checked={mode === m.key} class={mode === m.key ? "on" : ""} disabled={busy} onClick={() => setMode(m.key)}>
              {m.name}
            </button>
          ))}
        </div>
        <dl class="sim-facts">
          <div><dt>Speed</dt><dd>{current.speed}</dd></div>
          <div><dt>Greys</dt><dd>{current.greys === 16 ? "All 16" : "Two: black and white"}</dd></div>
          <div><dt>Ghosting</dt><dd>{current.ghosting}</dd></div>
          <div><dt>Best for</dt><dd>{current.bestFor}</dd></div>
          <div><dt>Also called</dt><dd>{current.calledBy}</dd></div>
        </dl>
        <div class="actions">
          <button type="button" class="btn" disabled={busy} onClick={() => turn(current, (page + 1) % PAGES.length)}>Turn the page</button>
          <button type="button" class="btn quiet" disabled={busy || ghost === 0} onClick={() => turn(MODES[0], page)}>Clear ghosting</button>
        </div>
        <p class="small">Turn a few pages in each mode and watch the old text linger. A2 also turns the picture's greys into blocks of black and white.</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Controls on Boyue e-readers                                         */

function BoyueControls({ shell, model }: { shell: Shell; model: string }) {
  const [state, setState] = useState<RefreshState | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => { readRefresh(shell).then(setState, () => setState(null)); }, [shell]);
  if (!state?.boyue) return null;

  async function work(job: () => Promise<{ ok: boolean; text: string }>) {
    setBusy(true);
    setStatus(null);
    try {
      const result = await job();
      setState(await readRefresh(shell));
      setStatus(result);
    } catch (e) {
      setStatus({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  const pages = state.pagesPerFull;
  const choices = pages && !PAGE_CHOICES.includes(pages) ? [...PAGE_CHOICES, pages].sort((a, b) => a - b) : PAGE_CHOICES;

  return (
    <>
      <h3 class="sub">On your {model}</h3>
      <ul class="rows settings">
        <li>
          <div class="row plain">
            <span class="name" id="a2-label"><span class="ri"><IconRefresh /></span>A2 everywhere</span>
            <span class="side">
              <button
                type="button" role="switch" class="switch" aria-labelledby="a2-label" aria-checked={state.a2} disabled={busy}
                onClick={() => work(async () => { await ensureAwake(shell); return setA2(shell, !state.a2); })}
              ><span>{busy ? "…" : state.a2 ? "On" : "Off"}</span></button>
            </span>
            <span class="about">
              {state.a2
                ? "A2 is on, so everything changes fast but in black and white only: book covers and pictures lose their greys, and ghosts build up. Turn it off for reading, on for browsing."
                : "Off: the e-reader uses its normal partial refresh, with all 16 greys. Turn A2 on while browsing the web or scrolling long lists."}
              {" "}This presses the A2 switch in the e-reader's quick settings, so the e-reader's screen must be on.
            </span>
          </div>
        </li>
        <li>
          <div class="row plain">
            <label class="name" for="pages-full"><span class="ri"><IconBook /></span>Full refresh in Boyue's reader</label>
            <span class="side">
              <select
                id="pages-full" class="select" disabled={busy} value={String(pages ?? "")}
                onChange={(e) => {
                  const n = Number(e.currentTarget.value);
                  void work(async () => {
                    await setPagesPerFull(shell, n);
                    return { ok: true, text: `Boyue's reader now does a full refresh ${n === 1 ? "on every page" : `every ${n} pages`}. It takes effect when you next open a book.` };
                  });
                }}
              >
                {pages === null && <option value="">Unknown</option>}
                {choices.map((n) => <option value={String(n)}>{n === 1 ? "Every page" : `Every ${n} pages`}</option>)}
              </select>
            </span>
            <span class="about">
              Between full refreshes, pages change without a flash and a little ghosting builds up. Every 5 to 10 pages suits
              most books; every page suits comics. KOReader and other reading apps have their own setting.
            </span>
          </div>
        </li>
        <li>
          <div class="row plain">
            <span class="name"><span class="ri"><IconSweep /></span>Clear ghosting</span>
            <span class="side">
              <button type="button" class="btn small quiet" disabled={busy} onClick={() => work(async () => {
                await fullRefresh(shell);
                return { ok: true, text: "Done: the e-reader's screen flashed once and redrew everything cleanly." };
              })}>Full refresh now</button>
            </span>
            <span class="about">The same as the circular arrow at the top of the e-reader's screen.</span>
          </div>
        </li>
      </ul>
      {status && <div class={`note ${status.ok ? "good" : "bad"}`} role="status">{status.ok ? status.text : <><b>That didn't work</b>{status.text}</>}</div>}
    </>
  );
}

/* ------------------------------------------------------------------ */

export function RefreshSection({ shell, model }: { shell: Shell; model: string }) {
  return (
    <section class="group refresh">
      <div class="group-head"><h2>Screen refresh</h2></div>
      <p class="hint">
        An e-ink screen holds its picture without power. To change it, the e-reader pushes tiny black and white particles
        into place, and the refresh mode is how it does that. Faster modes leave more of the old page behind, called
        ghosting, and show fewer greys.
      </p>
      <Simulator />

      <h3 class="sub">Which mode to use</h3>
      <ul class="usecases">
        <li><span class="uc-ico t-sage"><IconBook /></span><b>Reading a novel</b><span class="uc-mode">Partial or Regal</span><small>with a full refresh every 5 to 10 pages</small></li>
        <li><span class="uc-ico t-butter"><IconImage /></span><b>Comics and pictures</b><span class="uc-mode">Full refresh</span><small>on every page, so the greys stay clean</small></li>
        <li><span class="uc-ico t-sky"><IconBrowser /></span><b>Web, menus, typing</b><span class="uc-mode">A2</span><small>switch back before you start reading</small></li>
        <li><span class="uc-ico t-accent"><IconSweep /></span><b>Old text showing</b><span class="uc-mode">One full refresh</span><small>it costs a single flash</small></li>
      </ul>

      <h3 class="sub">Battery</h3>
      <div class="battery-rank" role="img" aria-label="What uses the most battery: Wi-Fi, then the front light, then staying awake. Page changes use the least, whatever the mode.">
        <span class="br-end">Uses most</span>
        <span class="br-chip big">Wi‑Fi</span>
        <span class="br-chip big">Front light</span>
        <span class="br-chip">Staying awake</span>
        <span class="br-chip small">Page changes, any mode</span>
        <span class="br-end">Uses least</span>
      </div>
      <p class="hint">
        The screen uses power only while it changes, and every mode finishes in under a second. A full refresh costs a
        little more per page; A2 can cost more over a session, because scrolling changes the screen many times a second.
      </p>

      <BoyueControls shell={shell} model={model} />
    </section>
  );
}
