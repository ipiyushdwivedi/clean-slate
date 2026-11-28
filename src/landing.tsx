import { useEffect, useRef } from "preact/hooks";
import {
  ArtApps, ArtBackup, ArtBooks, ArtClean, ArtMoon, ArtRefresh, ArtRemote, HeroReader, IconBrowser, IconShield, IconUndo, Nub,
  StepAllow, StepTap, StepToggle,
} from "./art.tsx";
import { UsbDebuggingSteps } from "./guide.tsx";

/** Fades sections up as they scroll into view. Uses IntersectionObserver, never a scroll listener. */
export function useReveal() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const items = root.current?.querySelectorAll<HTMLElement>("[data-reveal]") ?? [];
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      items.forEach((el) => el.classList.add("in"));
      return;
    }
    // Content stays visible unless the observer really runs: only its first callback switches the
    // fade-up on, so a page that never draws a frame (background tab, print) never ends up blank.
    const seen = new IntersectionObserver((entries) => {
      root.current?.classList.add("reveal-on");
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); }
    }, { rootMargin: "0px 0px -10% 0px", threshold: 0 });
    items.forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);
  return root;
}

const REMOVED = [
  "Factory tests", "School apps", "Phone dialers with no SIM", "Print services", "Wallpaper pickers", "Survey tools",
  "Bluetooth MIDI", "Work-profile setup", "Stress tests", "Audio equalisers",
];

const FEATURES = [
  { art: ArtClean, title: "Clean up", text: "Hide the apps you'll never open. Each one comes back with a click.", size: "wide" },
  { art: ArtApps, title: "Add apps", text: "Hand-picked apps that suit e-ink, installed from your computer.", size: "" },
  { art: ArtBooks, title: "Send books", text: "Drop EPUBs and PDFs straight into the Books folder.", size: "" },
  { art: ArtRefresh, title: "Refresh modes", text: "See what Full, Partial and A2 really do, and pick yours.", size: "" },
  { art: ArtMoon, title: "Sleep pictures", text: "Any picture as the sleep or power-off screen.", size: "" },
  { art: ArtRemote, title: "Remote control", text: "Tap, swipe and type on the e-reader from your keyboard.", size: "half" },
  { art: ArtBackup, title: "KOReader backup", text: "Highlights, notes and settings in one zip.", size: "half" },
] as const;

const STEPS = [
  { art: StepTap, title: "Unlock Developer options", text: "In Settings › About, tap Build number seven times." },
  { art: StepToggle, title: "Turn on USB debugging", text: "It's in the Developer options you just unlocked." },
  { art: StepAllow, title: "Plug in and allow", text: "Connect the cable, then tap OK on the e-reader." },
];

export function Landing({ usb, onConnect, onGuide }: { usb: boolean; onConnect: (kind: "usb" | "demo") => void; onGuide: () => void }) {
  const root = useReveal();
  return (
    <div class="landing" ref={root}>
      <section class="hero2">
        <div class="hero-copy">
          <span class="eyebrow"><span class="dot" />Free · open source · runs in your browser</span>
          <h1>Give your e‑reader a <em>clean&nbsp;slate.</em></h1>
          <p class="lead">Wipe away the factory clutter, add apps that suit e‑ink, and make it yours. Nothing to install.</p>
          {usb ? (
            <div class="actions">
              <button type="button" class="pill" onClick={() => onConnect("usb")}>Connect e‑reader <Nub /></button>
              <button type="button" class="pill ghost" onClick={() => onConnect("demo")}>Try the demo</button>
            </div>
          ) : (
            <>
              <div class="note warn">
                <b>This browser can't talk to USB devices</b>
                Open this page in Chrome, Edge, Brave or Opera on a computer, a Chromebook or an Android phone.
              </div>
              <div class="actions"><button type="button" class="pill" onClick={() => onConnect("demo")}>Try the demo <Nub /></button></div>
            </>
          )}
          <ul class="trust">
            <li><IconUndo /> Hidden apps come back any time</li>
            <li><IconShield /> Keeps what the e-reader needs</li>
            <li><IconBrowser /> Nothing leaves your browser</li>
          </ul>
        </div>
        <HeroReader />
      </section>

      <div class="ribbon" aria-label="Things Clean Slate can remove">
        <div class="ribbon-track">
          {[...REMOVED, ...REMOVED].map((t, i) => <span aria-hidden={i >= REMOVED.length ? "true" : undefined}>{t}</span>)}
        </div>
      </div>

      <section class="block">
        <div class="block-head" data-reveal>
          <span class="eyebrow">What it does</span>
          <h2>One page, everything your e‑reader was missing.</h2>
        </div>
        <div class="bento">
          {FEATURES.map(({ art: Art, title, text, size }, i) => (
            <article class={`bezel feature ${size}`} data-reveal style={`--d:${i * 60}ms`}>
              <div class="core">
                <div class="feature-art"><Art /></div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section class="block">
        <div class="block-head" data-reveal>
          <span class="eyebrow">Before you connect</span>
          <h2>Three steps on the e‑reader. Done once.</h2>
        </div>
        <ol class="steps">
          {STEPS.map(({ art: Art, title, text }, i) => (
            <li class="bezel step" data-reveal style={`--d:${i * 80}ms`}>
              <div class="core">
                <span class="step-no">{i + 1}</span>
                <div class="step-art"><Art /></div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <details class="exact" data-reveal>
          <summary>Exact steps for your model <span>Boyue, Onyx Boox and others</span></summary>
          <div class="exact-body"><UsbDebuggingSteps /></div>
        </details>
      </section>

      <section class="closer" data-reveal>
        <div class="closer-inner">
          <h2>Nothing is erased. <em>Everything comes back.</em></h2>
          <p>Hidden apps stay on the e-reader, switched off. Restore any of them from this page, any time.</p>
          <div class="actions">
            {usb && <button type="button" class="pill light" onClick={() => onConnect("usb")}>Connect e‑reader <Nub /></button>}
            <button type="button" class="pill ghost light" onClick={onGuide}>How it works</button>
          </div>
        </div>
      </section>
    </div>
  );
}
