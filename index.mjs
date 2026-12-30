// SPDX-License-Identifier: MIT
// ESM entry. Re-exports the single CommonJS implementation via createRequire so
// both module systems share the same state (cached stdin, output-once guard)
// and there is exactly one source of truth.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sdk = require('./index.cjs');

export const rawInput = sdk.rawInput;
export const input = sdk.input;
export const request = sdk.request;
export const email = sdk.email;
export const output = sdk.output;
export const redirectConsole = sdk.redirectConsole;
export const log = sdk.log;
export const warn = sdk.warn;
export const error = sdk.error;

export default sdk;
