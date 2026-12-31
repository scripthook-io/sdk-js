# @scripthook/sdk

The optional helper for JavaScript and TypeScript functions on [ScriptHook](https://scripthook.io).

A ScriptHook function is a plain program: it reads its input on stdin, writes its result to
stdout, and logs to stderr. This package is a small layer over those three streams, with no
dependencies.

```js
import { input, output, log } from '@scripthook/sdk';

const { n } = await input();
log('doubling', n);
output({ doubled: n * 2 });
```

Because it's just streams, the same file runs anywhere:

```bash
echo '{"n": 21}' | node index.js
# {"doubled":42}
```

(Recent Node versions run an `import` like this in a `.js` file as it is. Older ones need
`"type": "module"` in your package.json.)

## Install

On ScriptHook there's nothing to install: the build adds this package from your import, like any
dependency. Install it
locally for editor types, or to run a function on your own machine:

```bash
npm install @scripthook/sdk
```

## API

| | |
|---|---|
| `await input()` | stdin parsed as JSON (`null` when it's empty) |
| `await rawInput()` | stdin as a `Buffer`, for the exact bytes (to verify a signature, for example) |
| `output(value)` | writes the result: a string as-is, a `Buffer` verbatim, anything else as JSON. Call it once |
| `output(value, { status, headers })` | also sets a webhook's HTTP status and headers |
| `log()`, `warn()`, `error()` | log lines on stderr, never mixed into the output |
| `request()` | the webhook request that started the run (method, URL, headers, caller IP), or `null` |
| `email()` | the envelope of the email that started the run (sender, subject, SPF and DKIM results), or `null` |
| `redirectConsole()` | sends `console.log` to stderr too, for running off-platform |

TypeScript types are included. Full docs: [docs.scripthook.io](https://docs.scripthook.io/languages/javascript).

## License

MIT
