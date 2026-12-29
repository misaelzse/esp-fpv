import { Profile } from "./profile.mjs";
import { commands, parse, ID } from "./protocol.mjs";

import { PortReader } from "../port-reader.mjs";
import { serialTransport, discover } from "../usb.mjs";
export const deadline = async (task, ms) => {
  let id;
  try {
    return await Promise.race([
      task,
      new Promise((_, reject) => {
        id = setTimeout(() => reject(new Error("timeout")), ms);
      }),
    ]);
  } finally {
    clearTimeout(id);
  }
};

export class Monitor {
  constructor(notify, data) {
    this.notify = notify;
    this.data = data;
    this.session = null;
  }
  save(phrase) {
    const s = this.session;
    return Boolean(s && !s.closing && s.phase === "profile" && s.profile.save(phrase));
  }
  async open(serial, { allowSetup = false, manual = false } = {}) {
    if (this.session) return;
    const transport = serial.requestPort ? serialTransport(serial,"c6") : serial;
    const s = { cancel:new AbortController() };
    this.session = s;
    this.notify("select");
    try {
      const {port} = await discover(transport,"c6",{
        manual, expected:ID, signal:s.cancel.signal,
        onProbe:()=>this.notify("identify"),
      });
      if (this.session !== s || s.closing) {
        await port.close();
        return;
      }
      s.port = port;
      s.open = true;
      s.writer = s.port.writable.getWriter();
      s.reader = new PortReader(s.port);
      const write = (line) => deadline(s.writer.write(new TextEncoder().encode(line)), 700);
      const send = (key) => write(commands[key]);
      s.send = send;
      s.last = performance.now();
      s.watchdog = setInterval(() => {
        if (s.profile?.waiting || s.closing || this.session !== s) return;
        if (performance.now() - s.last > 3000) this.close("timeout");
      }, 250);
      s.phase = "profile";
      s.profile = new Profile(write, status => {
        s.last = performance.now();
        this.notify(status);
      }, () => {
        s.phase = "start";
        return send("listen");
      }, reason => {
        if (this.session === s && !s.closing) return this.close(reason);
      }, allowSetup);
      await s.profile.check();
      const decoder = new TextDecoder();
      let line = "",
        overflow = false,
        cuts = 0;
      while (this.session === s && !s.closing) {
        const { value, done } = await s.reader.read();
        if (done) break;
        if (cuts !== s.reader.cuts) {
          cuts = s.reader.cuts;
          overflow = true;
        }
        for (const character of decoder.decode(value, { stream: true })) {
          if (s.closing) break;
          if (character === "\r") continue;
          if (character !== "\n") {
            if (line.length < 224) line += character;
            else overflow = true;
            continue;
          }
          const raw = overflow ? "" : line;
          line = "";
          overflow = false;
          if (!raw) continue;
          if (s.phase === "profile") {
            await s.profile.line(raw);
            s.last = performance.now();
            continue;
          }
          const m = parse(raw);
          if (!m) continue;
          if (s.phase === "start" && m.type === "unpaired") {
            return this.close("unpaired");
          } else if (s.phase === "start" && m.type === "WATCHING") {
            s.phase = "stream";
            this.notify("watch");
          } else if (s.phase === "stream" && m.type === "END") {
            return this.close("ended");
          } else if (
            s.phase === "stream" &&
            ["C", "STAT", "RX", "LINK", "MODE", "ATT", "BAT", "LOCK", "LOST"].includes(m.type)
          ) {
            this.data(m, performance.now());
          } else continue;
          s.last = performance.now();
        }
      }
      if (this.session === s && !s.closing) await this.close("removed");
    } catch (error) {
      if (this.session !== s || s.closing) return;
      const reason =
        error.name === "NotFoundError"
          ? "idle"
          : error.message === "wrong"
            ? "wrong"
            : error.message === "timeout"
              ? "timeout"
              : s.open
                ? "removed"
                : "busy";
      await this.close(reason);
    }
  }
  async close(reason = "idle") {
    const s = this.session;
    if (!s || s.closing) return;
    s.closing = true;
    s.cancel?.abort();
    clearInterval(s.watchdog);
    s.profile?.close();
    this.notify("closing");
    if (s.writer && (s.phase === "stream" || s.phase === "start")) {
      try {
        await s.send("stop");
      } catch {}
    }
    try {
      await deadline(s.reader?.cancel(), 500);
    } catch {}
    try {
      s.reader?.releaseLock();
    } catch {}
    try {
      s.writer?.releaseLock();
    } catch {}
    if (s.open) {
      try {
        await deadline(s.port.close(), 900);
      } catch {}
    }
    if (this.session === s) {
      this.session = null;
      this.notify(reason);
    }
  }
}
