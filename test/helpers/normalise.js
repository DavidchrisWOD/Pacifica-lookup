'use strict';

// Makes recorded behaviour deterministic before it is compared with a snapshot:
//   - the fake upstream's address (random port) becomes <FAKE>
//   - timestamps within two days of "now" (milliseconds or seconds, as numbers or
//     digit strings) become <NOW_MS> / <NOW_S>
//   - ISO-8601 times within two days of "now" become <NOW_ISO>
// Nothing else is changed.

const WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

function nearNow(ms) {
  return Math.abs(ms - Date.now()) <= WINDOW_MS;
}

function normaliseString(s, fakeUrl) {
  let out = fakeUrl ? s.split(fakeUrl).join('<FAKE>') : s;
  out = out.replace(/\b\d{13}\b/g, (m) => (nearNow(Number(m)) ? '<NOW_MS>' : m));
  out = out.replace(/\b\d{10}\b/g, (m) => (nearNow(Number(m) * 1000) ? '<NOW_S>' : m));
  out = out.replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g, (m) => (nearNow(Date.parse(m)) ? '<NOW_ISO>' : m));
  return out;
}

function normalise(value, fakeUrl) {
  if (typeof value === 'string') return normaliseString(value, fakeUrl);
  if (typeof value === 'number') {
    if (Number.isInteger(value) && value > 1e12 && value < 1e14 && nearNow(value)) return '<NOW_MS>';
    if (Number.isInteger(value) && value > 1e9 && value < 1e10 && nearNow(value * 1000)) return '<NOW_S>';
    return value;
  }
  if (Array.isArray(value)) return value.map((v) => normalise(v, fakeUrl));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = normalise(v, fakeUrl);
    return out;
  }
  return value;
}

module.exports = { normalise };
