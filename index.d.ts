// SPDX-License-Identifier: MIT
/// <reference types="node" />

/** Read all of stdin to EOF. Cached: repeat calls resolve to the same Buffer. */
export function rawInput(): Promise<Buffer>;

/**
 * Read stdin and JSON.parse it. Empty stdin resolves to `null`; invalid JSON
 * throws.
 */
export function input<T = any>(): Promise<T>;

/** The HTTP request that triggered a webhook run. */
export interface TriggerRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  /** The caller's IP address. */
  remote_ip: string;
  body_size_bytes: number;
  received_at: string;
}

/**
 * The HTTP request that triggered this run (webhook triggers only): method,
 * url, headers. Returns `null` for cron/manual runs. The raw body is still
 * read via input()/rawInput().
 */
export function request(): TriggerRequest | null;

/** One DKIM signature's verdict on an inbound email. */
export interface EmailDkimVerdict {
  domain: string;
  result: 'pass' | 'fail' | 'temperror' | 'permerror';
}

/** The envelope of the email that triggered an email run. */
export interface TriggerEmail {
  from: string;
  envelope_from: string;
  to: string;
  subject: string | null;
  message_id: string | null;
  received_at: string;
  size_bytes: number;
  remote_ip: string;
  spf: 'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | 'temperror' | 'permerror';
  dkim: EmailDkimVerdict[] | null;
  tls: boolean;
}

/**
 * The envelope + authentication verdicts of the email that triggered this run
 * (email triggers only). Returns `null` for other runs. The raw RFC822
 * message is stdin: read it via rawInput() and parse it with a mail library.
 */
export function email(): TriggerEmail | null;

/** Response controls for sync webhook replies. */
export interface OutputOptions {
  /** HTTP status for the sync webhook response (200–599). */
  status?: number;
  /** Extra response headers; platform-owned and hop-by-hop headers are stripped. */
  headers?: Record<string, string>;
}

/**
 * Write a single value to stdout. May only be called once per execution.
 * Buffers are written verbatim; strings as-is; anything else is JSON-stringified.
 * A trailing newline is appended to string/JSON output when absent.
 *
 * With `opts`, the sync webhook response uses that status/headers with `value`
 * as the body (Buffers cannot be combined with opts).
 */
export function output(value: unknown, opts?: OutputOptions): void;

/**
 * Rebind console.* to stderr with the platform's `[+142ms LEVEL]` prefixes.
 * The runtime shim already does this on-platform; call it yourself when
 * running a function off-platform (`node index.js` in a pipeline) so stray
 * console logging can never corrupt stdout. Returns a restore function.
 */
export function redirectConsole(): () => void;

/** Log to stderr (never stdout). */
export function log(...args: unknown[]): void;

/** Log a warning to stderr. */
export function warn(...args: unknown[]): void;

/** Log an error to stderr. */
export function error(...args: unknown[]): void;

declare const _default: {
  rawInput: typeof rawInput;
  input: typeof input;
  request: typeof request;
  email: typeof email;
  output: typeof output;
  redirectConsole: typeof redirectConsole;
  log: typeof log;
  warn: typeof warn;
  error: typeof error;
};
export default _default;
