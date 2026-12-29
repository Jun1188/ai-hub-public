'use strict';

const MAX_ROWS = 4096;
const MAX_LANES = 64;
const MAX_PREDECESSORS = 16;
const MAX_TIME_US = 1e12; // Exactly representable, as is every sum below.

const isIntUpTo = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

function fail(message) {
  throw new RangeError(message);
}

/** Advisory lower-bound schedule. Mirrors analyze() in frame_schedule.rs. */
function analyze(rows) {
  if (!Array.isArray(rows)) fail('rows must be an array');
  const n = rows.length;
  if (n < 1 || n > MAX_ROWS) fail('row count out of range');

  const measuredEnd = new Float64Array(n);
  const earliestEnd = new Float64Array(n);
  const parent = new Int32Array(n);
  const laneTail = new Int32Array(MAX_LANES).fill(-1);
  const earliestUs = [];
  let previousStart = 0;
  let finishUs = 0;
  let last = 0;

  for (let id = 0; id < n; id++) {
    const row = rows[id];
    if (row === null || typeof row !== 'object') fail('row must be an object');
    const { startUs, endUs, lane, releaseUs, after } = row;
    if (!isIntUpTo(startUs, MAX_TIME_US) || !isIntUpTo(endUs, MAX_TIME_US) ||
        !isIntUpTo(releaseUs, MAX_TIME_US)) fail('time out of range');
    if (!isIntUpTo(lane, MAX_LANES - 1)) fail('lane out of range');
    if (releaseUs > startUs || startUs >= endUs) fail('need release <= start < end');
    if (startUs < previousStart) fail('rows not sorted by start');
    if (!Array.isArray(after)) fail('after must be an array');

    // The implicit lane dependency seeds the best-predecessor search.
    let best = laneTail[lane];
    if (best >= 0 && measuredEnd[best] > startUs) fail('lane overlap');
    if (after.length > MAX_PREDECESSORS) fail('too many predecessors');
    for (let k = 0; k < after.length; k++) {
      const p = after[k];
      if (!isIntUpTo(p, id - 1)) fail('predecessor not earlier');
      if (after.indexOf(p) !== k) fail('duplicate predecessor');
      if (measuredEnd[p] > startUs) fail('predecessor ends after start');
      if (best < 0 || earliestEnd[p] > earliestEnd[best] ||
          (earliestEnd[p] === earliestEnd[best] && p < best)) best = p;
    }

    const bound = best >= 0 && earliestEnd[best] > releaseUs;
    const start = bound ? earliestEnd[best] : releaseUs + 0; // +0 turns -0 into 0
    const end = start + (endUs - startUs);
    if (end > finishUs) {
      finishUs = end;
      last = id;
    }
    earliestUs.push(start);
    earliestEnd[id] = end;
    measuredEnd[id] = endUs;
    parent[id] = bound ? best : -1;
    laneTail[lane] = id;
    previousStart = startUs;
  }

  const chain = [];
  for (let id = last; id >= 0; id = parent[id]) chain.push(id);
  return { earliestUs, finishUs, chain: chain.reverse() };
}

function project(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || !Object.hasOwn(body, 'rows') ||
      !Array.isArray(body.rows) || body.rows.length > MAX_ROWS) fail('invalid_request');
  return analyze(body.rows.map(row => {
    if (!Array.isArray(row) || row.length !== 5) fail('invalid_request');
    const [startUs, endUs, lane, releaseUs, after] = row;
    return {startUs, endUs, lane, releaseUs, after};
  }));
}
module.exports = { analyze, project };
