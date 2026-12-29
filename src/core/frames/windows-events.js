'use strict';

const HEADER =
  'ProcessId,ThreadId,TimeUs,DurationUs,Operation,Bytes';

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_ROWS = 32768;
const MAX_ID = 0xffffffff;
const MAX_TIME = 1_000_000_000_000;
const MAX_BYTES = 2 ** 40;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

const OPERATIONS = new Set([
  'Read',
  'Write',
  'Flush',
  'Wait',
  'Ready',
  'Running',
  'Present',
]);

const UNSIGNED_INTEGER = /^[0-9]+$/;

function fail(code, line) {
  const message = line === undefined
    ? code
    : `${code} at line ${line}`;

  const error = new Error(message);
  error.code = code;

  if (line !== undefined) {
    error.line = line;
  }

  throw error;
}

function validInteger(value, min, max) {
  return Number.isSafeInteger(value) &&
    value >= min &&
    value <= max;
}

function parseInteger(field, min, max, code, line) {
  if (!UNSIGNED_INTEGER.test(field)) {
    fail(code, line);
  }

  const value = Number(field);

  if (!validInteger(value, min, max)) {
    fail(code, line);
  }

  return value;
}

function exactTotal(value) {
  return value <= MAX_SAFE_BIGINT
    ? Number(value)
    : value;
}

/**
 * Parse a normalized, process-filtered Windows event export.
 *
 * @param {string} text Decoded UTF-8 CSV text.
 * @param {{pid: number, startUs: number, endUs: number}} options
 * @returns {{
 *   events: Array<{
 *     tid: number,
 *     startUs: number,
 *     endUs: number,
 *     op: string,
 *     bytes: number
 *   }>,
 *   totals: {
 *     reads: number,
 *     writes: number,
 *     readBytes: number | bigint,
 *     writeBytes: number | bigint
 *   }
 * }}
 */
function readEvents(text, options) {
  if (typeof text !== 'string') {
    fail('INVALID_TEXT');
  }

  if (
    options === null ||
    typeof options !== 'object' ||
    Array.isArray(options)
  ) {
    fail('INVALID_OPTIONS');
  }

  const { pid, startUs, endUs } = options;

  if (!validInteger(pid, 1, MAX_ID)) {
    fail('INVALID_PID');
  }

  if (
    !validInteger(startUs, 0, MAX_TIME) ||
    !validInteger(endUs, 0, MAX_TIME) ||
    startUs >= endUs
  ) {
    fail('INVALID_WINDOW');
  }

  // Include the BOM and original line endings in the size limit.
  if (
    text.length > MAX_FILE_BYTES ||
    Buffer.byteLength(text, 'utf8') > MAX_FILE_BYTES
  ) {
    fail('FILE_TOO_LARGE');
  }

  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  // Accept LF and CRLF. Reject bare carriage returns.
  if (/\r(?!\n)/.test(text)) {
    fail('INVALID_LINE_ENDING');
  }

  // Bound allocation even for input containing millions of newlines.
  const lines = text.split(/\r?\n/, MAX_ROWS + 3);

  if (lines[0] !== HEADER) {
    fail('INVALID_HEADER', 1);
  }

  // Permit one optional final record terminator.
  if (lines[lines.length - 1] === '') {
    lines.pop();
  }

  const rowCount = lines.length - 1;

  if (rowCount < 1 || rowCount > MAX_ROWS) {
    fail('INVALID_ROW_COUNT');
  }

  const events = [];
  const seen = new Set();
  const stateEnd = new Map();

  let previousStart = -1;
  let reads = 0;
  let writes = 0;
  let readBytes = 0n;
  let writeBytes = 0n;

  for (let i = 1; i < lines.length; i += 1) {
    const line = i + 1;
    const raw = lines[i];

    if (raw.length === 0 || raw.includes('"')) {
      fail('INVALID_RECORD', line);
    }

    // The normalized format has exactly six unquoted fields.
    const fields = raw.split(',', 7);

    if (fields.length !== 6) {
      fail('INVALID_COLUMN_COUNT', line);
    }

    const processId = parseInteger(
      fields[0], 1, MAX_ID, 'INVALID_PROCESS_ID', line
    );

    if (processId !== pid) {
      fail('PID_MISMATCH', line);
    }

    const tid = parseInteger(
      fields[1], 1, MAX_ID, 'INVALID_THREAD_ID', line
    );

    const eventStart = parseInteger(
      fields[2], 0, MAX_TIME, 'INVALID_TIME', line
    );

    const duration = parseInteger(
      fields[3], 1, MAX_TIME, 'INVALID_DURATION', line
    );

    const op = fields[4];

    if (!OPERATIONS.has(op)) {
      fail('INVALID_OPERATION', line);
    }

    const bytes = parseInteger(
      fields[5], 0, MAX_BYTES, 'INVALID_BYTES', line
    );

    if (op !== 'Read' && op !== 'Write' && bytes !== 0) {
      fail('UNEXPECTED_BYTES', line);
    }

    if (eventStart < previousStart) {
      fail('UNSORTED_TIME', line);
    }

    const eventEnd = eventStart + duration;

    if (
      eventStart < startUs ||
      eventStart >= endUs ||
      eventEnd > endUs ||
      eventEnd > MAX_TIME
    ) {
      fail('INTERVAL_OUTSIDE_WINDOW', line);
    }

    // Compare normalized values too: zero-padded exports can spell the same row twice.
    const key = [tid, eventStart, duration, op, bytes].join(',');
    if (seen.has(key)) fail('DUPLICATE_RECORD', line);
    // A thread has one scheduler state at a time. Asynchronous I/O
    // and Present are independent intervals and may cover those states.
    if (op === 'Wait' || op === 'Ready' || op === 'Running') {
      if (eventStart < (stateEnd.get(tid) ?? 0)) fail('STATE_OVERLAP', line);
      stateEnd.set(tid, eventEnd);
    }
    seen.add(key);
    previousStart = eventStart;

    events.push({
      tid,
      startUs: eventStart,
      endUs: eventEnd,
      op,
      bytes,
    });

    if (op === 'Read') {
      reads += 1;
      readBytes += BigInt(bytes);
    } else if (op === 'Write') {
      writes += 1;
      writeBytes += BigInt(bytes);
    }
  }

  return {
    events,
    totals: {
      reads,
      writes,
      readBytes: exactTotal(readBytes),
      writeBytes: exactTotal(writeBytes),
    },
  };
}

module.exports = { readEvents };
