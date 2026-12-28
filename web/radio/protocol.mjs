// Only the five monitor requests below are sent over USB. Firmware output
// contains public measurements and never includes the paired identifier.
export const ID = "C6MON 1 ESP32-C6 RX-ONLY ELRS3-250";
export const commands = Object.freeze({
  identify: "\nID?\n",
  profile: "ELRSUID?\n",
  listen: "WATCH 600\n",
  stop: "\n",
  retry: "ID?\n",
});
const number = (s) => (/^-?\d{1,12}$/.test(s) ? Number(s) : NaN);

export function parse(line) {
  if (line === ID) return { type: "id" };
  if (line === "ELRSUID SET") return { type: "profile" };
  if (line === "ELRSUID NONE" || line === "ERR profile") return { type: "unpaired" };
  if (line === "WATCHING" || line === "LOCK" || line === "LOST") return { type: line };
  const [type, stamp, ...parts] = line.split(" ");
  const time = number(stamp);
  if (!(time >= 0)) return null;
  if (type === "RX" && parts.length === 0) return {type, time};
  if (type === "MODE") {
    return parts.length === 1 && /^[A-Z!*?]{1,8}$/.test(parts[0])
      ? { type, time, mode: parts[0] }
      : null;
  }
  const values = parts.map(number);
  if (!values.every(Number.isSafeInteger)) return null;
  if (
    type === "C" &&
    values.length === 9 &&
    values.every((v, i) => (i >= 5 && v === 0) || (v >= 750 && v <= 2250))
  )
    return { type, time, values };
  if (
    type === "LINK" &&
    values.length === 5 &&
    values[0] >= 0 &&
    values[0] <= 100 &&
    values[1] >= 0 &&
    values[1] <= 127 &&
    values[2] >= 0 &&
    values[2] <= 127 &&
    (values[1] || values[2]) &&
    Math.abs(values[3]) <= 128 &&
    [0, 1].includes(values[4])
  )
    return { type, time, quality: values[0], match: Boolean(values[4]) };
  if (type === "BAT" && values.length === 3 && values[0] >= 0 && values[0] <= 655350)
    return { type, time, volts: values[0] / 100 };
  if (type === "ATT" && values.length === 3 && values.every((v) => v >= -32768 && v <= 32767))
    return { type, time, values };
  if ((type === "STAT" || type === "END") && values.length === 16) {
    const [captures, failed, , , rc, , ratio, trials, replies, links, crsf, , , , rcAge, rxAge] =
      values;
    if (
      !values.slice(0, 13).every((v) => v >= 0) ||
      failed > captures ||
      rc > captures ||
      trials > captures ||
      replies > trials ||
      links > replies ||
      crsf > replies ||
      ![0, 1, 2, 4, 8, 16, 32, 64, 128].includes(ratio) ||
      rcAge < -1 ||
      rxAge < -1
    )
      return null;
    return { type, time, rc, ratio, replies, links, crsf, rcAge, rxAge };
  }
  return null;
}

export function freshState() {
  return {
    rc: 0,
    replies: 0,
    crsf: 0,
    ratio: 0,
    history: [],
    channels: null,
    rcAt: -Infinity,
    rxAt: -Infinity,
    linkAt: -Infinity,
    modeAt: -Infinity,
    batAt: -Infinity,
    quality: null,
    mode: "",
    volts: null,
    match: false,
    lastRxStamp: -1,
    slotTime: -1,
  };
}
const clearLink = (s) => {
  const { rc, replies, crsf, history } = s;
  Object.assign(s, freshState(), { rc, replies, crsf, history });
};

// An ELRS response is not a complete Betaflight sensor report. A single
// flight mode can need several turns, interleaved with other sensors and link
// statistics. Keep its timestamp independent from those other replies.
const returnWindow = (s) => Math.max(1700, 6 * 4 * s.ratio);
function clearFlight(s) {
  s.mode = "";
  s.volts = null;
  s.modeAt = s.batAt = -Infinity;
}
function returned(s, at, stamp) {
  if (stamp <= s.lastRxStamp) return;
  if (at - s.rxAt >= returnWindow(s)) {
    s.quality = null;
    s.linkAt = -Infinity;
    clearFlight(s);
  }
  s.rxAt = at;
  s.lastRxStamp = stamp;
  s.history.push({at, rc: false});
}
export function accept(s, msg, now) {
  if (["LOCK","LOST","END","WATCHING"].includes(msg.type)) clearLink(s);
  if (msg.type === "C") {
    if (Number.isFinite(s.rcAt) && now - s.rcAt >= 450) clearLink(s);
    s.rcAt = now;
    s.channels = msg.values;
    s.history.push({ at: now, rc: true });
  }
  if (["RX", "LINK", "MODE", "BAT", "ATT"].includes(msg.type)) {
    if (msg.time <= s.lastRxStamp) return;
    returned(s, now, msg.time);
    if (msg.type === "LINK") {
      if (!msg.match) clearFlight(s);
      Object.assign(s, { linkAt: now, quality: msg.quality, match: msg.match });
    } else if (!Number.isFinite(s.linkAt) || s.match) {
      if (msg.type === "MODE") Object.assign(s, { modeAt: now, mode: msg.mode });
      if (msg.type === "BAT") Object.assign(s, { batAt: now, volts: msg.volts });
    }
  }
  if (msg.type === "STAT") {
    if (msg.time < s.slotTime) clearLink(s);
    // Older firmware only counted partial frames. Never turn a scheduled
    // slot or a repeated counter into a fresh response.
    if (msg.rxAge >= 0 && msg.replies > s.replies && msg.time - msg.rxAge > s.lastRxStamp + 1)
      returned(s, now - msg.rxAge, msg.time - msg.rxAge);
    if (msg.rcAge < 0) clearLink(s);
    if (msg.ratio === 1) {
      s.rxAt = s.linkAt = -Infinity;
      clearFlight(s);
    }
    Object.assign(s, {
      rc: msg.rc,
      replies: msg.replies,
      crsf: msg.crsf,
      ratio: msg.ratio,
      slotTime: msg.time,
    });
  }
  if (s.history.length > 1500) s.history.splice(0, 400);
}

export function live(s, now) {
  const radio = now - s.rcAt < 450;
  const rx = radio && now - s.rxAt < returnWindow(s);
  const link = rx && now - s.linkAt < Math.max(2200, 10 * 4 * s.ratio);
  // These are explicitly "last received" values with their own ages. Keep
  // them only while a return stream continues, and always expire them.
  const lifetime = Math.min(24000, Math.max(8000, 64 * 4 * s.ratio));
  const modeAge = rx && now - s.modeAt < lifetime ? Math.max(0, now - s.modeAt) : null;
  const batAge = rx && now - s.batAt < lifetime ? Math.max(0, now - s.batAt) : null;
  return {
    radio,
    rx,
    channels: radio ? s.channels : null,
    ratio: radio ? s.ratio : 0,
    quality: link ? s.quality : null,
    match: link ? s.match : null,
    mode: modeAge != null ? s.mode : "",
    volts: batAge != null ? s.volts : null,
    modeAge, batAge,
    rxAge: rx ? Math.max(0, now - s.rxAt) : null,
  };
}
