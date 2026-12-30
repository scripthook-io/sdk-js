// SPDX-License-Identifier: MIT
'use strict';

const { format } = require('node:util');
const { performance } = require('node:perf_hooks');

// Every log line is prefixed with a relative timestamp and level so the console
// can show timing and filter by severity:  [+142ms WARN] message
// performance.now() is a process-global monotonic clock, so the SDK and the
// runtime shim (which redirects console.*) share one time origin. Each physical
// line is prefixed, so multi-line messages (stack traces) stay parseable.
function emitLog(level, args) {
  const t = Math.round(performance.now());
  const prefix = '[+' + t + 'ms ' + level + '] ';
  const body = format(...args)
    .replace(/\n$/, '')
    .split('\n')
    .map((line) => prefix + line)
    .join('\n');
  process.stderr.write(body + '\n');
}

// Capture the real stdout writer BEFORE the runtime shim can interfere.
// The shim rebinds console.* to stderr but never touches process.stdout, so
// binding process.stdout.write here guarantees output() reaches the true
// stdout even if user code or a shim later reassigns global console.
const writeStdout = process.stdout.write.bind(process.stdout);

let rawInputPromise = null;
let outputCalled = false;
let requestParsed; // undefined = not parsed yet; null = not a webhook run
let emailParsed; // undefined = not parsed yet; null = not an email run

/**
 * The HTTP request that triggered this run (webhook triggers only):
 * { method, url, headers, remote_ip, body_size_bytes, received_at }. Returns
 * null for cron/manual runs. Use it to verify webhook signatures, for example;
 * the raw body is still read via input()/rawInput().
 */
function request() {
  if (requestParsed !== undefined) return requestParsed;
  const raw = process.env.SH_REQUEST;
  if (!raw) {
    requestParsed = null;
    return null;
  }
  try {
    requestParsed = JSON.parse(raw);
  } catch {
    requestParsed = null;
  }
  return requestParsed;
}

/**
 * The envelope of the email that triggered this run (email triggers only):
 * { from, envelope_from, to, subject, message_id, spf, dkim, tls, ... }.
 * Returns null for other runs. The raw RFC822 message is stdin: read it via
 * rawInput() and parse it with a mail library. This is just the metadata.
 */
function email() {
  if (emailParsed !== undefined) return emailParsed;
  const raw = process.env.SH_EMAIL;
  if (!raw) {
    emailParsed = null;
    return null;
  }
  try {
    emailParsed = JSON.parse(raw);
  } catch {
    emailParsed = null;
  }
  return emailParsed;
}

/**
 * Read all of stdin to EOF and return the raw bytes. Cached: repeat calls
 * resolve to the same Buffer.
 */
function rawInput() {
  if (rawInputPromise) return rawInputPromise;
  rawInputPromise = new Promise((resolve, reject) => {
    const chunks = [];
    const stdin = process.stdin;
    stdin.on('data', (chunk) => chunks.push(chunk));
    stdin.on('end', () => resolve(Buffer.concat(chunks)));
    stdin.on('error', reject);
  });
  return rawInputPromise;
}

/**
 * Read stdin and JSON.parse it. Empty stdin resolves to null; invalid JSON
 * throws a scripthook-prefixed error.
 */
async function input() {
  const buf = await rawInput();
  const text = buf.toString('utf8');
  if (text.trim().length === 0) return null;
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error('scripthook: input is not valid JSON: ' + text.slice(0, 100));
  }
}

/**
 * Write a single value to stdout. May only be called once per execution.
 * Buffers are written verbatim; strings are written as-is; anything else is
 * JSON-stringified. A trailing newline is appended to string/JSON output when
 * one is not already present (never for Buffers).
 *
 * With opts ({ status?, headers? }) the value is wrapped in a response
 * envelope the webhook server unwraps: the HTTP response to a sync webhook
 * caller uses that status code and those headers, with `value` as the body.
 * Platform-owned and hop-by-hop headers are stripped server-side. Cron/manual
 * runs and failure paths ignore the envelope (the body is still stored).
 * Buffers cannot be combined with opts (the envelope is JSON).
 */
function output(value, opts) {
  if (outputCalled) {
    throw new Error('scripthook: output() already called');
  }
  // Build everything first: a call that throws here (a Buffer with opts, a
  // value JSON.stringify rejects) hasn't used up the one output.
  const data = serializeOutput(value, opts);
  outputCalled = true;
  writeStdout(data);
}

function serializeOutput(value, opts) {
  if (opts && (opts.status !== undefined || opts.headers !== undefined)) {
    if (Buffer.isBuffer(value)) {
      throw new Error('scripthook: output() with status/headers cannot take a Buffer body');
    }
    const envelope = {
      $scripthook: {
        status: opts.status,
        headers: opts.headers,
        body: value === undefined ? null : value,
      },
    };
    return JSON.stringify(envelope) + '\n';
  }
  if (Buffer.isBuffer(value)) return value;
  let data = typeof value === 'string' ? value : JSON.stringify(value);
  if (data === undefined) data = 'null';
  return data.endsWith('\n') ? data : data + '\n';
}

/**
 * Rebind console.* to stderr with the platform's `[+142ms LEVEL]` prefixes.
 *
 * On ScriptHook the runtime shim already does this before user code runs, so
 * calling it there is a harmless no-op in effect. Call it at the top of your
 * entry when running a function OFF-platform (`node index.js` in a shell
 * pipeline) so stray console logging can never corrupt stdout:
 *
 *   redirectConsole();
 *   console.log('safe now');        // -> stderr: [+1ms LOG] safe now
 *
 * Returns a function that restores the previous console methods.
 */
function redirectConsole() {
  const prev = {
    log: console.log,
    info: console.info,
    warn: console.warn,
    error: console.error,
    debug: console.debug,
    trace: console.trace,
  };
  console.log = (...a) => emitLog('LOG', a);
  console.info = (...a) => emitLog('INFO', a);
  console.warn = (...a) => emitLog('WARN', a);
  console.error = (...a) => emitLog('ERROR', a);
  console.debug = (...a) => emitLog('DEBUG', a);
  console.trace = (...a) => emitLog('TRACE', a);
  return function restore() {
    console.log = prev.log;
    console.info = prev.info;
    console.warn = prev.warn;
    console.error = prev.error;
    console.debug = prev.debug;
    console.trace = prev.trace;
  };
}

function log(...args) {
  emitLog('LOG', args);
}

function warn(...args) {
  emitLog('WARN', args);
}

function error(...args) {
  emitLog('ERROR', args);
}

module.exports = { rawInput, input, request, email, output, redirectConsole, log, warn, error };
