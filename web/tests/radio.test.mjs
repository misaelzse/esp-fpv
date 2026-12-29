import { test } from "node:test";
import assert from "node:assert/strict";
import { parse, freshState, accept, live, commands, ID } from "../radio/protocol.mjs";
import { Monitor } from "../radio/link.mjs";

const rc = "C 2155 1500 1500 989 1500 1000 1503 1503 1000 1000";
const stat = "STAT 6215 477 0 5 1 322 1 64 7 0 0 0 16383 0 0 0 -1";
const link = "LINK 6300 93 52 0 4 1";

test("a paired RC stream, sync and return slots alone never show a drone", () => {
  const s = freshState();
  accept(s, parse(rc), 100);
  accept(s, parse(stat), 105);
  const v = live(s, 110);
  assert.equal(v.radio, true);
  assert.equal(v.rx, false);
  assert.equal(v.volts, null);
  assert.equal(v.quality, null);
  assert.equal(v.ratio, 64);
  assert.equal(s.rc, 322);
  assert.equal(s.replies, 0);
});
test("a returned link is distinct from a flight controller reading", () => {
  const s = freshState();
  accept(s, parse(rc), 5);
  accept(s, parse(link), 12);
  const v = live(s, 24);
  assert.equal(v.rx, true);
  assert.equal(v.quality, 93);
  assert.equal(v.mode, "");
  assert.equal(v.volts, null);
  accept(s, parse("BAT 6400 0 0 0"), 25);
  assert.equal(live(s, 26).volts, 0);
  accept(s, parse("MODE 6500 ANGL*"), 50);
  assert.equal(live(s, 180).mode, "ANGL*");
  accept(s, parse(rc), 2300);
  assert.equal(live(s, 2330).rx, false);
  assert.equal(live(s, 2330).mode, "");
  assert.equal(live(s, 2330).volts, null);
});
test("stale switches and stale telemetry disappear on loss of lock and reconnect", () => {
  const s = freshState();
  accept(s, parse(rc), 10);
  accept(s, parse(link), 20);
  accept(s, parse("BAT 6600 392 8 35"), 35);
  assert.equal(live(s, 40).volts, 3.92);
  assert.equal(live(s, 530).channels, null);
  accept(s, parse("LOST"), 540);
  accept(s, parse("LOCK"), 650);
  accept(s, parse("C 8000 1500 1500 989 1500 1000 0 0 0 0"), 700);
  const v = live(s, 705);
  assert.equal(v.channels[5], 0);
  assert.equal(v.rx, false);
  assert.equal(v.volts, null);
});
test("only complete, plausible frames pass", () => {
  for (const row of [
    "",
    "C 1 1500",
    rc.replace("989", "0"),
    rc.replace("989", "NaN"),
    stat.replace("64 7 0", "64 7 8"),
    stat.replace("64 7", "57 7"),
    "MODE 99 <script>",
    "MODE 100 ANGL* EXTRA",
    "BAT 1 -1 0 0",
    "LINK 12 101 0 0 4 1",
    "LINK 1 99 10 0 4 3",
    "LINK a 10 1 0 1 1",
    "C3SDR",
    "ELRSUID secret",
  ])
    assert.equal(parse(row), null, row);
});
test("no write or arm command in the monitor", () => {
  assert.deepEqual(
    Object.values(commands).sort(),
    ["\nID?\n", "ELRSUID?\n", "WATCH 600\n", "\n", "ID?\n"].sort(),
  );
});
function fake(profile = "ELRSUID SET", info = { usbVendorId: 0x303a, usbProductId: 0x1001 }) {
  const messages = [],
    phases = [],
    samples = [];
  let stream,
    closed = 0;
  const device = {
    getInfo: () => info,
    async open() {
      this.readable = new ReadableStream({
        start(c) {
          stream = c;
        },
      });
      this.writable = new WritableStream({
        write(buf) {
          const cmd = new TextDecoder().decode(buf);
          messages.push(cmd);
          let reply;
          if (cmd==="\nT\n") reply="ERR command\n";
          if (cmd.includes("ID?")) reply = "BOOT\n" + ID + "\r\n";
          if (cmd === commands.profile) reply = profile + "\n";
          if (cmd === commands.listen)
            reply =
              "WATCHING\nLOCK\n" +
              "x".repeat(400) +
              "\n" +
              rc +
              "\n" +
              stat +
              "\nEND 6220 " +
              stat.split(" ").slice(2).join(" ") +
              "\n";
          if (reply) for (const ch of reply) stream.enqueue(new TextEncoder().encode(ch));
        },
      });
    },
    async close() {
      this.readable=this.writable=null;
      closed++;
    },
  };
  const monitor = new Monitor(
    (p) => phases.push(p),
    (m) => samples.push(m.type),
  );
  return {
    messages,
    phases,
    samples,
    run: () => monitor.open({ requestPort: async () => device }),
    closed: () => closed,
  };
}
test("a board with no saved profile releases USB and never starts reception", async () => {
  const f = fake("ELRSUID NONE");
  await f.run();
  assert.deepEqual(f.messages, ["\nT\n", commands.identify, commands.profile]);
  assert.equal(f.phases.at(-1), "unpaired");
  assert.equal(f.closed(), 1);
});
test("reject unrelated hardware before writing", async () => {
  const f = fake("", { usbVendorId: 0x1234, usbProductId: 0x5678 });
  await f.run();
  assert.deepEqual(f.messages, []);
  assert.equal(f.phases.at(-1), "wrong");
});
test("real framing, bounded lines, graceful session end and reopen", async () => {
  const f = fake();
  for (let i = 1; i <= 2; i++) {
    await f.run();
    assert.equal(f.closed(), i);
    assert.equal(f.phases.at(-1), "ended");
    assert.deepEqual(f.samples.slice(-3), ["LOCK", "C", "STAT"]);
  }
});

test("a stationary craft keeps its last mode only while there are actual return frames", () => {
  const s=freshState();
  accept(s,parse(rc),0);
  accept(s,parse(stat),0);
  accept(s,parse(link),0);
  accept(s,parse("MODE 6301 ANGL*"),1);
  accept(s,parse("BAT 6302 385 1 5"),2);
  for (let t=256;t<16384;t+=256) {
    accept(s,parse(rc),t);
    accept(s,parse("RX "+(6300+t)),t);
    const v=live(s,t);
    assert.equal(v.mode,"ANGL*");
    assert.equal(v.volts,3.85);
    assert.equal(v.modeAge,t-1);
  }
  assert.equal(live(s,16386).mode,"");
  assert.equal(live(s,16386).volts,null);
  accept(s,parse("LOST"),16387);
  assert.equal(live(s,16388).rx,false);
});
test("old firmware counter increments count once without renewing flight mode", () => {
  const s=freshState();
  accept(s,parse(rc),10);
  accept(s,parse("STAT 1000 300 0 2 1 90 1 64 7 3 1 0 128 0 0 0 50"),100);
  assert.equal(live(s,100).rxAge,50);
  accept(s,parse("STAT 1500 400 0 3 1 99 1 64 10 3 1 0 128 0 0 0 0"),201);
  assert.equal(live(s,201).rxAge,151);
  accept(s,parse("MODE 1600 ANGL*"),203);
  accept(s,parse("LINK 1700 79 54 0 0 0"),303);
  assert.equal(live(s,303).mode,"");
  assert.equal(live(s,303).match,false);
  accept(s,parse("MODE 1800 HOR!"),403);
  assert.equal(live(s,403).mode,"");
});
