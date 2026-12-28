// On-demand, read-only CLI. No browser automation, USB selector or network listener.
// The Python child exposes the chosen serial device as two streams to the same
// protocol and lifecycle code used by the browser. No trace is saved.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { Monitor } from "../../../web/radio/link.mjs";
import { freshState, accept } from "../../../web/radio/protocol.mjs";

const [port, identity, seconds = "20"] = process.argv.slice(2);
if (!port || !identity || !/^\d+$/.test(seconds) || +seconds < 3 || +seconds > 35)
  throw new Error("Usage: node tests/board.mjs PORT USB_SERIAL [3..35]");
if (process.platform === "darwin") {
  const guard = spawn("/usr/sbin/lsof", ["-nP", port, port.replace("/cu.", "/tty.")], {
    stdio: "ignore",
  });
  if ((await once(guard, "exit"))[0] !== 1) throw new Error("Close other monitors first");
}
const device = {
  getInfo() {
    return { usbVendorId: 0x303a, usbProductId: 0x1001 };
  },
  async open() {
    const script = fileURLToPath(new URL("./usb_fixture.py", import.meta.url));
    const worker = spawn(process.env.PYTHON || "python3", ["-u", script, port, identity], {
      stdio: ["pipe", "pipe", "inherit"],
    });
    this.worker = worker;
    this.finished = once(worker, "exit");
    this.readable = Readable.toWeb(worker.stdout);
    this.writable = Writable.toWeb(worker.stdin);
  },
  async close() {
    this.worker.stdin.end();
    await this.finished;
  },
};
const state = freshState(),
  counts = {};
let timer,
  start,
  first = 0,
  switches = 0,
  stopped = false,
  usb = false,
  finalPhase = "";
let closeDone;
const ranges = [];
const monitor = new Monitor(
  (phase) => {
    finalPhase = phase;
    if (phase === "watch") {
      usb = true;
      start = performance.now();
      timer = setTimeout(
        () => {
          stopped = true;
          closeDone = monitor.close();
        },
        Number(seconds) * 1000,
      );
    }
  },
  (m, now) => {
    accept(state, m, now);
    counts[m.type] = (counts[m.type] || 0) + 1;
    if (m.type === "C") {
      if (!first) first = Math.round(now - start);
      if (!switches && m.values[5] && m.values[6]) switches = Math.round(now - start);
      m.values.slice(0, 8).forEach((v, i) => {
        if (!v) return;
        const old = ranges[i] || [v, v];
        ranges[i] = [Math.min(v, old[0]), Math.max(v, old[1])];
      });
    }
  },
);
await monitor.open({ requestPort: async () => device });
clearTimeout(timer);
if (stopped) await closeDone;
console.log(
  JSON.stringify({
    usb,
    firstMs: first || null,
    switchesMs: switches || null,
    counts,
    returns: state.replies,
    crsf: state.crsf,
    ratio: state.ratio,
    ranges,
    finalPhase,
  }),
);
if (!usb || !stopped || !counts.STAT) process.exitCode = 1;
else if (!counts.C) process.exitCode = 2;
