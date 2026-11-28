import { describe, expect, test } from "bun:test";
import { fullRefresh, parseRefresh, PRESS_A2_COMMAND, readRefresh, setA2, setPagesPerFull } from "../src/core/refresh.ts";
import type { Shell } from "../src/core/types.ts";
import { demoShell } from "../src/transport/demo.ts";

// What the Boyue X6 answered, with A2 switched on.
const X6 = "@@cleanslate:brand\r\nboyue-likebook\r\n@@cleanslate:current\r\n2\r\n@@cleanslate:global\r\n2\r\n@@cleanslate:pages\r\n20\r\n";

describe("screen refresh", () => {
  test("reads a Boyue e-reader with A2 on", () => {
    expect(parseRefresh(X6)).toEqual({ boyue: true, a2: true, current: 2, pagesPerFull: 20 });
  });

  test("A2 off, and a reader setting that was never set", () => {
    const state = parseRefresh(X6.replace(/current\r\n2/, "current\r\n-1").replace(/global\r\n2/, "global\r\n-1").replace("20", "null"));
    expect(state).toEqual({ boyue: true, a2: false, current: -1, pagesPerFull: null });
  });

  test("other e-readers have none of Boyue's controls", () => {
    expect(parseRefresh("@@cleanslate:brand\n\n@@cleanslate:current\n\n@@cleanslate:global\n\n@@cleanslate:pages\nnull").boyue).toBe(false);
  });

  test("the switch is found by its label in either state and tapped in its middle", () => {
    expect(PRESS_A2_COMMAND).toContain(`text="[^"]*A2[^"]*"`);
    expect(PRESS_A2_COMMAND).toContain("input tap $(( ($1+$3)/2 )) $(( ($2+$4)/2 ))");
    expect(PRESS_A2_COMMAND.endsWith("cmd statusbar collapse")).toBe(true);
  });

  test("on the demo e-reader: A2 off and on, a full refresh, and the page count", async () => {
    const shell = demoShell(0);
    expect((await readRefresh(shell)).a2).toBe(true);
    expect(await setA2(shell, false)).toEqual({ ok: true, text: "A2 is off: the e-reader is back to its normal mode, with all 16 greys." });
    expect(await setA2(shell, false)).toEqual({ ok: true, text: "A2 is already off." });
    expect((await setA2(shell, true)).ok).toBe(true);
    await fullRefresh(shell);
    await setPagesPerFull(shell, 5);
    expect((await readRefresh(shell)).pagesPerFull).toBe(5);
  });

  test("a press that lands the wrong way round is pressed again", async () => {
    // Like the X6 after an app switch: A2 is on for everything but the app in front uses -1.
    let current = -1;
    let global = 2;
    const presses: string[] = [];
    const shell: Shell = {
      kind: "demo",
      async run(command) {
        if (command.includes("@@cleanslate:brand")) {
          return `@@cleanslate:brand\nboyue-likebook\n@@cleanslate:current\n${current}\n@@cleanslate:global\n${global}\n@@cleanslate:pages\n20`;
        }
        if (command.startsWith("cmd statusbar")) {
          presses.push(command);
          // The switch judges by the current mode: it thinks A2 is off, so it turns it on.
          current = global = current === 2 ? -1 : 2;
          return "pressed";
        }
        return "";
      },
      async push() {},
      async pull() { return new Uint8Array(); },
      async close() {},
    };
    expect((await setA2(shell, true)).ok).toBe(true);
    expect([current, global, presses.length]).toEqual([2, 2, 1]);
  });

  test("page counts are checked before anything is sent", async () => {
    await expect(setPagesPerFull(demoShell(0), 0)).rejects.toThrow();
    await expect(setPagesPerFull(demoShell(0), 2.5)).rejects.toThrow();
  });
});
