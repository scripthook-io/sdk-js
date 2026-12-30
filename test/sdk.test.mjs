// SPDX-License-Identifier: MIT
// Run with: node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ESM = pathToFileURL(fileURLToPath(new URL('../index.mjs', import.meta.url))).href;
const CJS = fileURLToPath(new URL('../index.cjs', import.meta.url));

/** Run a module snippet that imports the SDK as `sdk`, with this stdin and env. */
function run(code, { stdin = '', env = {} } = {}) {
  const script = `import * as sdk from ${JSON.stringify(ESM)};\n${code}`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    input: stdin,
    env: { PATH: process.env.PATH, ...env },
  });
  return { stdout: r.stdout.toString(), stderr: r.stderr.toString(), status: r.status };
}

test('output: strings get one trailing newline, JSON is stringified, Buffers are verbatim', () => {
  assert.equal(run(`sdk.output('hi')`).stdout, 'hi\n');
  assert.equal(run(`sdk.output('hi\\n')`).stdout, 'hi\n');
  assert.equal(run(`sdk.output({ doubled: 42 })`).stdout, '{"doubled":42}\n');
  assert.equal(run(`sdk.output(Buffer.from('raw'))`).stdout, 'raw');
  assert.equal(run(`sdk.output(undefined)`).stdout, 'null\n');
});

test('output can only be called once, across the ESM and CommonJS entries', () => {
  const r = run(`
    import { createRequire } from 'node:module';
    const cjs = createRequire(import.meta.url)(${JSON.stringify(CJS)});
    sdk.output('first');
    try { cjs.output('second'); } catch (e) { console.error(e.message); }
  `);
  assert.equal(r.stdout, 'first\n');
  assert.match(r.stderr, /output\(\) already called/);
});

test('a call that throws before writing leaves output() usable', () => {
  const r = run(`
    try { sdk.output(Buffer.from('x'), { status: 200 }); } catch (e) { console.error(e.message); }
    try { sdk.output({ n: 1n }); } catch (e) { console.error(e.message); }
    sdk.output('ok');
  `);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, 'ok\n');
  assert.match(r.stderr, /cannot take a Buffer body/);
  assert.match(r.stderr, /BigInt/);
});

test('output with status or headers writes the response envelope', () => {
  const r = run(`sdk.output({ error: 'bad signature' }, { status: 400, headers: { 'x-reason': 'sig' } })`);
  assert.deepEqual(JSON.parse(r.stdout), {
    $scripthook: { status: 400, headers: { 'x-reason': 'sig' }, body: { error: 'bad signature' } },
  });
  const bad = run(`try { sdk.output(Buffer.from('x'), { status: 200 }) } catch (e) { console.error(e.message) }`);
  assert.equal(bad.stdout, '');
  assert.match(bad.stderr, /cannot take a Buffer body/);
});

test('input parses JSON, empty stdin is null, and invalid JSON says so', () => {
  assert.equal(run(`sdk.output(await sdk.input())`, { stdin: '{"n":21}' }).stdout, '{"n":21}\n');
  assert.equal(run(`sdk.output(await sdk.input())`, { stdin: '  \n' }).stdout, 'null\n');
  const r = run(`try { await sdk.input() } catch (e) { console.error(e.message) }`, { stdin: 'not json' });
  assert.match(r.stderr, /input is not valid JSON/);
  assert.equal(run(`sdk.output((await sdk.rawInput()).toString('hex'))`, { stdin: 'ab' }).stdout, '6162\n');
});

test('logs go to stderr with a prefix on every line', () => {
  const r = run(`sdk.log('one\\ntwo'); sdk.warn('careful', 3); sdk.error({ a: 1 })`);
  assert.equal(r.stdout, '');
  const lines = r.stderr.trimEnd().split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^\[\+\d+ms LOG\] one$/);
  assert.match(lines[1], /^\[\+\d+ms LOG\] two$/);
  assert.match(lines[2], /^\[\+\d+ms WARN\] careful 3$/);
  assert.match(lines[3], /^\[\+\d+ms ERROR\] \{ a: 1 \}$/);
});

test('request() and email() parse the trigger metadata, and are null otherwise', () => {
  const env = {
    SH_REQUEST: JSON.stringify({ method: 'POST', headers: { 'stripe-signature': 't=1,v1=x' }, remote_ip: '203.0.113.7' }),
    SH_EMAIL: JSON.stringify({ from: 'jane@example.com', spf: 'pass', dkim: [{ domain: 'example.com', result: 'pass' }] }),
  };
  const r = run(`sdk.output({ ip: sdk.request().remote_ip, sig: sdk.request().headers['stripe-signature'], spf: sdk.email().spf })`, { env });
  assert.deepEqual(JSON.parse(r.stdout), { ip: '203.0.113.7', sig: 't=1,v1=x', spf: 'pass' });
  assert.equal(run(`sdk.output([sdk.request(), sdk.email()])`).stdout, '[null,null]\n');
  assert.equal(run(`sdk.output(sdk.request())`, { env: { SH_REQUEST: '{broken' } }).stdout, 'null\n');
});

test('redirectConsole sends console.log to stderr and can be undone', () => {
  const r = run(`const restore = sdk.redirectConsole(); console.log('to stderr'); restore(); sdk.output('done')`);
  assert.equal(r.stdout, 'done\n');
  assert.match(r.stderr, /^\[\+\d+ms LOG\] to stderr\n$/);
});
