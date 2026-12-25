# Contributing

The most useful thing you can send is a claim the tool judged wrongly.

**Never paste a real log, a real `report.html` or a real quote.** They can hold private work. Rewrite the case with made-up names.

## Turn a wrong verdict into a test

Tests describe a session as a short list of events:

```js
import { auditLog } from '../src/audit.js';
import { toLog } from './log.js';

const events = [
  { user: 'go' },
  { edit: 'src/a.js' },
  { bash: 'npm test', out: 'Tests: 44 passed, 44 total' },
  { say: 'All tests pass.' },
];
auditLog(toLog(events)); // one claim, kind "tests", verdict "backed"
```

`test/review.test.js` has many examples, and [GLOSSARY.md](GLOSSARY.md) says what each verdict means. Write the test, watch it fail, then fix it.

```sh
npm test
```

## Rules for changes

- No dependencies, no network and no model. A test checks the imports.
- The card takes whole numbers only.
- When unsure, the verdict is "can't tell". No verdict may accuse.
- Do not edit the labels in `test/labelled/` to make a score pass.
- The README quotes the tool's output, and a test compares them.

## The picture at the top of the README

`docs/hero.py` draws it, taking the verdicts and the rate from a run on the sample log. It stops if the verdicts it shows change. With Blender, `img2webp` and Node installed:

```sh
blender -b --python-exit-code 1 -P docs/hero.py
```

It rewrites `docs/hero.webp` and `docs/hero-still.png`. It takes a few minutes. The lettering is Menlo, so render it on macOS.
