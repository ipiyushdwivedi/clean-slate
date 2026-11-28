// Drawings and icons for Clean Slate. Everything is inline SVG or HTML in the page's own colours
// (see .art and .i in styles.css), so it follows light and dark mode and loads nothing from elsewhere.
import type { ComponentChildren } from "preact";

/* ------------------------------------------------------------------ */
/* Icons: one light line weight, drawn on a 24px grid                  */

const LINE = { fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round" } as const;

function Icon({ children, label }: { children: ComponentChildren; label?: string }) {
  return (
    <svg class="i" viewBox="0 0 24 24" {...LINE} aria-hidden={label ? undefined : "true"} role={label ? "img" : undefined} aria-label={label}>
      {children}
    </svg>
  );
}

export const IconSweep = () => <Icon><path d="M14.5 3.5l-6 9" /><path d="M6 12.5h7l1.5 8h-10z" /><path d="M8.5 16.5v4M11.5 16.5v4" /></Icon>;
export const IconAdd = () => <Icon><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><path d="M17 14v6M14 17h6" /></Icon>;
export const IconBook = () => <Icon><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5z" /><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5z" /></Icon>;
export const IconSliders = () => <Icon><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></Icon>;
export const IconPointer = () => <Icon><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11" /><path d="M12 10.5V9a1.5 1.5 0 0 1 3 0v2" /><path d="M15 10.5a1.5 1.5 0 0 1 3 0V15a5.5 5.5 0 0 1-5.5 5.5h-.8a5 5 0 0 1-3.9-1.9L5 15.1a1.6 1.6 0 0 1 2.4-2.1L9 14.5" /></Icon>;
export const IconMoon = () => <Icon><path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z" /></Icon>;
export const IconRefresh = () => <Icon><path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" /><path d="M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" /><path d="M20 20v-4h-4" /></Icon>;
export const IconArchive = () => <Icon><rect x="3.5" y="4" width="17" height="4.5" rx="1.5" /><path d="M5 8.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5" /><path d="M10 12.5h4" /></Icon>;
export const IconShield = () => <Icon><path d="M12 3.5l7 3v5c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9v-5z" /><path d="M9 12l2 2 4-4" /></Icon>;
export const IconUndo = () => <Icon><path d="M9 14l-4-4 4-4" /><path d="M5 10h9.5a4.5 4.5 0 0 1 0 9H11" /></Icon>;
export const IconUsb = () => <Icon><path d="M12 3v14" /><path d="M9 6l3-3 3 3" /><path d="M12 13l-4-2.5V8.5" /><circle cx="8" cy="7.5" r="1" /><path d="M12 11l4-2V7h1.5" /><circle cx="12" cy="19" r="2" /></Icon>;
export const IconBrowser = () => <Icon><rect x="3" y="4.5" width="18" height="15" rx="2.5" /><path d="M3 9h18M6.5 6.8h.01M9 6.8h.01" /></Icon>;
export const IconCamera = () => <Icon><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" /><circle cx="12" cy="13" r="3.5" /></Icon>;
export const IconUnplug = () => <Icon><path d="M7 7l10 10" /><path d="M9.5 4.5L8 6l-2 2a3.5 3.5 0 0 0 0 5l.5.5" /><path d="M14.5 19.5L16 18l2-2a3.5 3.5 0 0 0 0-5l-.5-.5" /><path d="M3 21l3-3M21 3l-3 3" /></Icon>;
export const IconArrow = () => <Icon><path d="M7 17L17 7M9 7h8v8" /></Icon>;
export const IconBattery = () => <Icon><rect x="3" y="7" width="16" height="10" rx="2.5" /><path d="M21 10.5v3" /></Icon>;
export const IconSpark = () => <Icon><path d="M12 3.5l1.6 5 5 1.5-5 1.6-1.6 5-1.5-5-5-1.6 5-1.5z" /></Icon>;

/** A pill button's trailing icon sits in its own small circle. */
export function Nub({ children }: { children?: ComponentChildren }) {
  return <span class="nub" aria-hidden="true">{children ?? <IconArrow />}</span>;
}

/* ------------------------------------------------------------------ */
/* App glyphs: a letter on a soft square, coloured by what happens to it */

const TONES = ["ink", "accent", "sage", "butter", "sky", "plum"] as const;
export function Glyph({ name, tone }: { name: string; tone?: (typeof TONES)[number] }) {
  const letters = name.replace(/\(.*?\)/g, "").trim().split(/[\s-]+/).filter(Boolean);
  const text = (letters.length > 1 ? letters[0][0] + letters[1][0] : (letters[0] ?? "?").slice(0, 2)).toUpperCase();
  const pick = tone ?? TONES[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length];
  return <span class={`glyph t-${pick}`} aria-hidden="true">{text}</span>;
}

/* ------------------------------------------------------------------ */
/* The hero: an e-reader whose clutter is wiped into a clean home screen */

const CLUTTER = ["Factory test", "Teacher-Tech", "Print", "Survey", "Stress test", "MIDI", "Wallpaper", "Equaliser", "Work setup", "KOReader", "Library", "Notes"];

export function HeroReader() {
  return (
    <div class="hero-art" aria-hidden="true">
      <div class="reader">
        <div class="reader-screen">
          {/* What's left after the wipe: a calm, text-only home screen. */}
          <div class="clean-home">
            <span class="clean-time">9:41</span>
            <span class="clean-date">Sunday · 100%</span>
            <ul>
              <li><b>KOReader</b><em>The Odyssey · 31%</em></li>
              <li><b>Library</b></li>
              <li><b>Notes</b></li>
            </ul>
          </div>
          {/* Before: a factory-fresh grid of apps, wiped away from the top. */}
          <div class="clutter">
            {CLUTTER.map((name) => (
              <span class="tile"><Glyph name={name} /><small>{name}</small></span>
            ))}
            <span class="wipe-bar" />
          </div>
        </div>
        <span class="reader-chin" />
      </div>
      <span class="sticker s1"><b>−9</b> apps</span>
      <span class="sticker s2"><b>22 MB</b> memory back</span>
      <span class="sticker s3"><IconUndo /> all reversible</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Small drawings for the feature cards                                */

/** Shared pieces: a tiny e-reader outline at x,y. */
function MiniReader({ x, y, w = 70, h = 92, children }: { x: number; y: number; w?: number; h?: number; children?: ComponentChildren }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect class="p k" x="0" y="0" width={w} height={h} rx="8" />
      <rect class="screen-fill" x="6" y="6" width={w - 12} height={h - 20} rx="2" />
      {children}
    </g>
  );
}

export function ArtClean() {
  // Before → after: a full grid on the left, three calm lines on the right.
  const cells = Array.from({ length: 12 }, (_, i) => i);
  return (
    <svg class="art" viewBox="0 0 320 170" aria-hidden="true">
      <MiniReader x={24} y={18} w={104} h={136}>
        {cells.map((i) => <rect class={i % 4 === 1 || i === 6 ? "a" : i % 3 === 0 ? "y" : "s-soft"} x={14 + (i % 3) * 28} y={14 + Math.floor(i / 3) * 26} width="20" height="20" rx="5" />)}
      </MiniReader>
      <path class="k dash" d="M146 86h30" />
      <path class="k" d="M170 80l7 6-7 6" />
      <MiniReader x={192} y={18} w={104} h={136}>
        <rect class="ink" x="14" y="18" width="38" height="10" rx="2" />
        <rect class="soft" x="14" y="34" width="56" height="4" rx="2" />
        <rect class="ink" x="14" y="56" width="60" height="6" rx="2" />
        <rect class="ink" x="14" y="72" width="44" height="6" rx="2" />
        <rect class="ink" x="14" y="88" width="50" height="6" rx="2" />
      </MiniReader>
      <g class="twinkle"><path class="a" d="M300 30l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" /></g>
    </svg>
  );
}

export function ArtApps() {
  return (
    <svg class="art" viewBox="0 0 240 150" aria-hidden="true">
      <MiniReader x={84} y={40} w={72} h={100} />
      <g class="drop d1"><rect class="a" x="70" y="10" width="26" height="26" rx="7" /><path class="pk" d="M78 23h10M83 18v10" /></g>
      <g class="drop d2"><rect class="s" x="108" y="2" width="26" height="26" rx="7" /><path class="pk" d="M114 15l5 5 8-9" /></g>
      <g class="drop d3"><rect class="y" x="146" y="14" width="26" height="26" rx="7" /><circle class="pk" cx="159" cy="27" r="6" /></g>
    </svg>
  );
}

export function ArtBooks() {
  return (
    <svg class="art" viewBox="0 0 240 150" aria-hidden="true">
      <MiniReader x={130} y={26} w={78} h={108}>
        <rect class="ink" x="14" y="16" width="30" height="5" rx="2" />
        <rect class="soft" x="14" y="28" width="50" height="3" rx="1.5" />
        <rect class="soft" x="14" y="36" width="46" height="3" rx="1.5" />
        <rect class="soft" x="14" y="44" width="50" height="3" rx="1.5" />
      </MiniReader>
      <g class="slide">
        <rect class="a" x="30" y="92" width="74" height="16" rx="3" />
        <rect class="s" x="38" y="74" width="66" height="16" rx="3" />
        <rect class="y" x="34" y="56" width="70" height="16" rx="3" />
        <path class="pk" d="M44 64h30M48 82h26M40 100h34" />
      </g>
      <path class="k dash" d="M108 70h16" />
    </svg>
  );
}

export function ArtMoon() {
  return (
    <svg class="art" viewBox="0 0 240 150" aria-hidden="true">
      <MiniReader x={80} y={14} w={80} h={124}>
        <rect class="night" x="6" y="6" width="68" height="104" rx="2" />
        <path class="moon" d="M50 40a16 16 0 1 1-18-18 13 13 0 0 0 18 18z" />
        <circle class="star" cx="20" cy="70" r="1.6" /><circle class="star" cx="58" cy="78" r="1.2" /><circle class="star" cx="30" cy="92" r="1" />
      </MiniReader>
      <g class="zz"><text x="172" y="40">z</text><text x="186" y="26">z</text></g>
    </svg>
  );
}

export function ArtRefresh() {
  // Three versions of the same page: crisp, a faint ghost, and A2's hard black and white.
  return (
    <svg class="art" viewBox="0 0 240 150" aria-hidden="true">
      {[0, 1, 2].map((n) => (
        <g transform={`translate(${16 + n * 74} 24)`}>
          <rect class="p k" x="0" y="0" width="62" height="86" rx="6" />
          {n === 1 && <g class="ghost"><rect x="10" y="44" width="40" height="4" rx="2" /><rect x="10" y="54" width="34" height="4" rx="2" /></g>}
          <rect class={n === 2 ? "ink" : "grad"} x="8" y="8" width="46" height="26" rx="2" />
          <rect class="ink" x="10" y={n === 1 ? 64 : 44} width="40" height="4" rx="2" />
          <rect class="ink" x="10" y={n === 1 ? 72 : 52} width="30" height="4" rx="2" />
          <text class="lbl" x="31" y="106" text-anchor="middle">{["Full", "Partial", "A2"][n]}</text>
        </g>
      ))}
    </svg>
  );
}

export function ArtRemote() {
  return (
    <svg class="art" viewBox="0 0 240 150" aria-hidden="true">
      <rect class="p k" x="22" y="30" width="120" height="84" rx="8" />
      <rect class="screen-fill" x="30" y="38" width="104" height="66" rx="2" />
      <path class="k" d="M10 122h144" />
      <MiniReader x={164} y={36} w={56} h={78}>
        <circle class="ripple" cx="28" cy="34" r="8" />
      </MiniReader>
      <g class="cursor"><path class="ink" d="M84 62l20 8-9 3-3 9z" /></g>
      <path class="k dash" d="M110 74c20-10 40-10 72-6" />
    </svg>
  );
}

export function ArtBackup() {
  return (
    <svg class="art" viewBox="0 0 240 150" aria-hidden="true">
      <g transform="translate(70 28)">
        <rect class="y k" x="0" y="20" width="100" height="80" rx="8" />
        <path class="k" d="M0 40h100" />
        <rect class="p k" x="40" y="34" width="20" height="12" rx="3" />
      </g>
      <g class="paper-in"><rect class="p k" x="92" y="8" width="56" height="44" rx="4" /><path class="k" d="M100 20h40M100 28h32M100 36h36" /></g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* The three setup steps                                               */

export function StepTap() {
  return (
    <svg class="art" viewBox="0 0 220 150" aria-hidden="true">
      <rect class="p k" x="40" y="10" width="140" height="132" rx="12" />
      <rect class="soft" x="56" y="28" width="60" height="6" rx="3" />
      <rect class="soft" x="56" y="48" width="90" height="5" rx="2.5" />
      <rect class="soft" x="56" y="64" width="76" height="5" rx="2.5" />
      <rect class="hl" x="50" y="80" width="120" height="22" rx="6" />
      <text class="lbl strong" x="58" y="95">Build number</text>
      <g class="taps"><circle class="a" cx="152" cy="91" r="9" /><text class="tapx" x="152" y="95" text-anchor="middle">×7</text></g>
      <rect class="soft" x="56" y="114" width="80" height="5" rx="2.5" />
    </svg>
  );
}

export function StepToggle() {
  return (
    <svg class="art" viewBox="0 0 220 150" aria-hidden="true">
      <rect class="p k" x="40" y="10" width="140" height="132" rx="12" />
      <text class="lbl" x="56" y="34">Developer options</text>
      <rect class="soft" x="56" y="50" width="70" height="5" rx="2.5" />
      <rect class="hl" x="46" y="68" width="128" height="30" rx="8" />
      <text class="lbl strong" x="54" y="87">USB debugging</text>
      <g class="toggle"><rect class="ink" x="142" y="76" width="26" height="14" rx="7" /><circle class="knob" cx="161" cy="83" r="5" /></g>
      <rect class="soft" x="56" y="112" width="84" height="5" rx="2.5" />
    </svg>
  );
}

export function StepAllow() {
  return (
    <svg class="art" viewBox="0 0 220 150" aria-hidden="true">
      <path class="k cable" d="M6 132c30 0 36-30 64-30h6" />
      <rect class="p k" x="76" y="16" width="120" height="124" rx="12" />
      <rect class="card-fill k" x="86" y="44" width="100" height="70" rx="8" />
      <text class="lbl strong" x="96" y="62">Allow USB</text>
      <text class="lbl strong" x="96" y="74">debugging?</text>
      <rect class="a" x="96" y="84" width="9" height="9" rx="2" /><path class="pk thin" d="M98 88.5l2 2 3.5-4" />
      <text class="lbl tiny" x="109" y="92">Always allow</text>
      <text class="lbl ok" x="168" y="108" text-anchor="end">OK</text>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* More icons and pieces for the tabs                                  */

export const IconDice = () => <Icon><rect x="4" y="4" width="16" height="16" rx="4" /><circle cx="9" cy="9" r="1.1" /><circle cx="15" cy="15" r="1.1" /><circle cx="15" cy="9" r="1.1" /><circle cx="9" cy="15" r="1.1" /></Icon>;
export const IconHome = () => <Icon><path d="M4 11l8-6.5 8 6.5" /><path d="M6 9.5V19a1 1 0 0 0 1 1h3.5v-5h3v5H17a1 1 0 0 0 1-1V9.5" /></Icon>;
export const IconBack = () => <Icon><path d="M10 6l-6 6 6 6" /><path d="M4 12h16" /></Icon>;
export const IconSun = () => <Icon><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></Icon>;
export const IconKeyboard = () => <Icon><rect x="3" y="6" width="18" height="12" rx="2.5" /><path d="M7 10h.01M10 10h.01M13 10h.01M16 10h.01M7.5 14h9" /></Icon>;
export const IconShuffle = () => <Icon><path d="M4 7h3.5a4 4 0 0 1 3.3 1.7l2.4 3.6a4 4 0 0 0 3.3 1.7H20" /><path d="M4 17h3.5a4 4 0 0 0 3.3-1.7l.4-.6M14.4 9.2l.4-.5A4 4 0 0 1 18 7h2" /><path d="M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5" /></Icon>;
export const IconTools = () => <Icon><path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l2 2 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2-2z" /></Icon>;
export const IconMotion = () => <Icon><path d="M4 12h3M5 8h4M5 16h4" /><rect x="11" y="6" width="9" height="12" rx="2" /></Icon>;

/** A made-up cover for a book file: its title on a coloured board, with the format as a sticker. */
export function BookCover({ name }: { name: string }) {
  const dot = name.lastIndexOf(".");
  const title = (dot > 0 ? name.slice(0, dot) : name).replace(/[_]+/g, " ").trim();
  const format = dot > 0 ? name.slice(dot + 1).toUpperCase() : "FILE";
  const tones = ["accent", "sage", "butter", "sky", "plum", "ink"];
  const tone = tones[[...title].reduce((n, c) => n + c.charCodeAt(0), 0) % tones.length];
  return (
    <span class={`cover t-${tone}`} aria-hidden="true">
      <span class="cover-title">{title}</span>
      <span class="cover-rule" />
      <span class="cover-format">{format}</span>
    </span>
  );
}

export function ArtChip({ label }: { label: string }) {
  return (
    <svg class="art" viewBox="0 0 120 120" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <g>
          <path class="k" d={`M${34 + i * 17} 14v12M${34 + i * 17} 94v12M14 ${34 + i * 17}h12M94 ${34 + i * 17}h12`} />
        </g>
      ))}
      <rect class="ink" x="26" y="26" width="68" height="68" rx="12" />
      <rect class="a" x="36" y="36" width="48" height="48" rx="7" />
      <text class="chip-label" x="60" y="65" text-anchor="middle">{label}</text>
    </svg>
  );
}

export function ArtApkDrop() {
  return (
    <svg class="art" viewBox="0 0 160 120" aria-hidden="true">
      <g transform="translate(78 30)">
        <rect class="p k" x="0" y="0" width="64" height="84" rx="8" />
        <rect class="screen-fill" x="6" y="6" width="52" height="64" rx="2" />
      </g>
      <g class="drop d1">
        <path class="y k" d="M18 18h30l10 10v40H18z" />
        <path class="k" d="M48 18v10h10" />
        <text class="lbl strong" x="38" y="56" text-anchor="middle">.apk</text>
      </g>
      <path class="k dash" d="M60 62c10 8 14 8 22 6" />
    </svg>
  );
}
export const IconImage = () => <Icon><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="M20.5 16l-5-5-8.5 8.5" /></Icon>;
