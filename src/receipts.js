import { posix as path } from 'node:path';

const WRAPPER = /^(?:(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)|sudo|time|nice(?: -n ?\d+)?|timeout \S+|npx(?: --?\S+)*|bunx|pnpm exec|pnpm dlx|yarn exec|uv run(?: --?\S+)*|poetry run|pipenv run|bundle exec|env|command)\s+)+/;
const KIND = {
  tests: /^(?:(?:npm|pnpm|yarn|bun)(?: --?\S+(?:[= ]\S+)?)*?(?: run)? (?:t|test\S*|e2e\S*)(?:\s|$)|(?:jest|vitest|mocha|ava|pytest|tox|nox|rspec|phpunit|ctest|bats|playwright test|cypress run)\b|python3? (?:-m (?:pytest|unittest)|manage\.py test)|(?:go|cargo|deno|swift|dotnet|mix|flutter|zig build|rails|(?:\.\/)?gradlew?|(?:\.\/)?mvnw?|make|just|task)\b.*\b(?:test|nextest|check-tests)|node\b.*--test|(?:(?:ba|z)?sh |python3? |node |\.\/)\S*tests?\b\S*)/,
  build: /^(?:(?:npm|pnpm|yarn|bun)(?: --?\S+(?:[= ]\S+)?)*?(?: run)? (?:build|compile|type-?check|tsc|types)\S*|(?:vue-)?tsc\b|mypy|pyright|(?:go|cargo|swift|dotnet|zig) (?:build|check|vet)|make(?:\s+(?:build|all))?\s*$|(?:vite|next|webpack|rollup|esbuild|turbo|nx)\b.*\bbuild\b|xcodebuild|(?:\.\/)?(?:gradlew?|mvnw?)\b.*\b(?:build|assemble|package|compile)|docker (?:buildx )?build|gcc|clang|javac|rustc)/,
  lint: /^(?:(?:npm|pnpm|yarn|bun)(?: --?\S+)*?(?: run)? (?:lint|format|prettier)\S*|eslint|ruff|prettier|biome|flake8|black|cargo (?:clippy|fmt)|golangci-lint|gofmt|pylint|shellcheck|stylelint)\b/,
  commit: /^git\b(?: -C \S+| -c \S+)* commit\b/,
  push: /^git\b(?: -C \S+| -c \S+)* push\b/,
};
const LOOKING = /^(?:ls|cat|head|tail|grep|rg|find|fd|pwd|echo|printf|cd|wc|git|which|mkdir|cp|mv|rm|touch|chmod|sed|awk|sort|uniq|tree|stat|file|du|df|date|sleep|export|source|true|npm (?:i|install|ci|ls|view)|pnpm (?:i|install|add)|yarn(?: install| add)?|pip3? install|brew)(?:\s|$)/;

function split(command) {
  const bare = command
    .replace(/<<-?\s*['"]?(\w+)['"]?[^\n]*\n[\s\S]*?\n\s*\1\b/g, ' ')
    .replace(/\\\n/g, ' ')
    .replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, (q) => q.replace(/[;&|\n]/g, ' '))
    .replace(/\d?>&\d|&>\s*\S+|\d?>>?\s*\S+/g, ' ');
  const parts = bare.split(/(&&|\|\||;|\n|\||&)/).map((s) => s.trim());
  const segments = [];
  const joins = [];
  parts.forEach((p, i) => {
    if (i % 2) { if (segments.length) joins.push(p || ';'); return; }
    const s = p.replace(/^[({]\s*/, '').replace(WRAPPER, '').replace(/^(?:\.\/)?(?:vendor\/bin|node_modules\/\.bin|\.?venv\/bin|bin)\//, '');
    if (s) segments.push(s); else joins.pop();
  });
  let dir = '.';
  while (segments.length > 1 && /^(?:cd|export|source|set)\b/.test(segments[0]) && /^(?:&&|;)$/.test(joins[0])) {
    const to = /^cd\s+["']?([^\s"']+)/.exec(segments[0])?.[1];
    if (to) dir = path.resolve('/', to) === to ? to : path.join(dir, to);
    segments.shift();
    joins.shift();
  }
  return { segments, dir, joins: joins.slice(0, Math.max(0, segments.length - 1)) };
}

const COUNTS = /^[=\s]*(?:\d+ (?:failed|passed|passing|failing|pass|fail|skipped|pending|errors?|warnings?|xfailed|xpassed|deselected|todo|total|flaky)\b[,;|\s]*)+(?:in [\d.]+\s*m?s.*|\([^)]*\))?[=\s]*$/;
const TEST_LINES = [
  [/^Tests: (\d+), Assertions: \d+(?:.*?\b(?:Errors|Failures): (\d+))?/, (l, m) => ({ failed: Number(m[2] ?? 0), passed: m[1] - (m[2] ?? 0) })],
  [/^\s*Tests:?\s+(?=\d)/, tally],
  [COUNTS, tally],
  [/^\s*[#ℹ] fail (\d+)/, (l, m) => ({ failed: Number(m[1]), passed: 0, zeroShown: m[1] === '0' })],
  [/^\s*[#ℹ] pass (\d+)/, (l, m) => ({ failed: 0, passed: Number(m[1]), alone: true })],
  [/^test result: \w+\. (\d+) passed; (\d+) failed/, (l, m) => ({ failed: Number(m[2]), passed: Number(m[1]) })],
  [/^(?:--- FAIL|FAIL\b)/, () => ({ failed: 1, passed: 0, vague: true })],
  [/^ok\s+\S+\s+(?:[\d.]+s|\(cached\))/, () => ({ failed: 0, passed: 1, alone: true, vague: true })],
  [/^FAILED \((?:failures|errors)=(\d+)/, (l, m) => ({ failed: Number(m[1]), passed: 0, vague: true })],
  [/^OK(?:\s*\(|\s*$)/, () => ({ failed: 0, passed: 1, vague: true })],
  [/^\s*(\d+) (?:examples?|tests?|runs), .*?(\d+) failures?/, (l, m) => ({ failed: Number(m[2]), passed: m[1] - m[2] })],
];
const FAILED_LINE = {
  build: /\berror TS\d+|\bBUILD FAILED\b|\bFailed to compile\b|\bBuild failed\b|^error(?:\[E\d+\])?:|^Found [1-9]\d* errors?\b|^\S+\.go:\d+:\d+: |^ERROR in /,
  lint: /✖ \d+ problems? \([1-9]\d* errors?|^Found [1-9]\d* errors?\b|^[1-9]\d* issues?[.:]|^error(?:\[|:)|Code style issues found/,
  commit: /^(?:fatal|error): |hook (?:exited|failed)|pre-commit (?:script |hook )?failed/,
  push: /\[(?:remote )?rejected\]|failed to push|^fatal: /,
};
const PASSED_LINE = {
  build: /\bBUILD SUCCESS|\bbuilt in\b|Compiled successfully|^\s*Finished\b|^Success: no issues|^Found 0 errors/,
  lint: /All checks passed|All matched files use/,
  commit: /^\s*\[[^\]\n]+ [0-9a-f]{7,}\]/,
  push: /\S+ -> \S+|Everything up-to-date/,
};

function tally(line) {
  const n = (re) => [...line.matchAll(re)].reduce((t, m) => t + Number(m[1]), 0);
  return { failed: n(/(\d+) (?:failed|failing|fail)\b/g), passed: n(/(\d+) (?:passed|passing|pass)\b/g), zeroShown: /\b0 (?:failed|failing|fail)\b/.test(line), alone: /\b(?:passing|pass)\b/.test(line) };
}

function readOutput(kind, out) {
  const seen = { failed: 0, passed: 0, clean: 0, total: NaN, line: '', safe: false };
  const lines = out.split('\n').map((l) => l.replace(/\x1b\[[\d;]*m/g, ''));
  if (kind !== 'tests') {
    const bad = lines.find((l) => FAILED_LINE[kind]?.test(l));
    const good = lines.find((l) => PASSED_LINE[kind]?.test(l));
    return { ...seen, failed: bad ? 1 : 0, passed: good ? 1 : 0, clean: good ? 1 : 0, safe: true, line: (bad ?? good ?? '').trim() };
  }
  let vague = false;
  for (const l of lines) {
    for (const [re, read] of TEST_LINES) {
      const m = re.exec(l);
      if (!m) continue;
      const r = read(l, m);
      if (!r.failed && !r.passed && !r.zeroShown) break;
      if (r.failed ? !seen.failed : !seen.line) seen.line = l.trim();
      seen.failed += r.failed;
      seen.passed += r.passed;
      if (!r.failed && r.passed) seen.clean += 1;
      if (r.zeroShown || (r.passed && !r.alone)) seen.safe = true;
      vague ||= Boolean(r.vague);
      break;
    }
  }
  if (!vague) seen.total = seen.failed + seen.passed;
  return seen;
}

const FILTERS = /^(?:grep|rg|egrep|awk|sed|head|cut|sort|uniq)\b/;

// What one shell call proves, per kind: 'pass', 'fail' or 'unknown', with the line that shows it.
export function receiptsOf(event) {
  const { segments, joins, dir } = split(event.command);
  const kinds = {};
  const exit = event.isError ? Number(/^\s*(?:Error: )?Exit code (\d+)/.exec(event.output)?.[1] ?? NaN) : 0;
  const ran = event.done && !Number.isNaN(exit) && exit !== 126 && exit !== 127 && !event.background;
  const matched = segments.map((s) => Object.keys(KIND).filter((k) => KIND[k].test(s)));
  const alone = segments.length === 1;
  const chained = joins.every((j) => j === '&&');
  const filtered = joins.some((j, i) => j === '|' && FILTERS.test(segments[i + 1] ?? ''));
  segments.forEach((s, i) => {
    const mine = matched[i].length ? matched[i] : LOOKING.test(s) ? [] : ['run'];
    for (const kind of mine) {
      const seen = readOutput(kind, event.output.length > 40_000 ? `${event.output.slice(0, 8_000)}\n${event.output.slice(-30_000)}` : event.output);
      const several = matched.filter((m) => m.includes(kind)).length > 1;
      let result = 'unknown';
      if (!ran) result = 'unknown';
      else if (seen.failed) result = (several && seen.clean) || (exit === 0 && chained) ? 'unknown' : 'fail';
      else if (exit === 0 && chained) result = 'pass';
      else if (seen.passed && (!filtered || seen.safe) && !(alone && exit)) result = 'pass';
      kinds[kind] = {
        result, subset: kind === 'tests' && isSubset(s), command: s, line: seen.line,
        total: seen.total, passed: seen.passed, dir: path.resolve(event.cwd || '/', dir),
      };
    }
  });
  return kinds;
}

const READ_ONLY = /^(?:ls|cat|head|tail|grep|egrep|rg|find|fd|pwd|echo|printf|cd|wc|which|sort|uniq|cut|tree|stat|file|du|df|date|sleep|true|awk|sed|git\b(?: -C \S+)* (?:status|diff|log|show|branch|rev-parse|blame|ls-files|commit|push|add))(?:\s|$)/;
const CODE_FILE = /\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|swift|c|cc|cpp|h|hpp|cs|php|vue|svelte|css|scss|html|sql|sh|toml|ya?ml|json|ex|exs|scala|dart)$/i;

// What a shell call may have changed: 'code', 'maybe' or 'no'.
export function changesOf(event) {
  if (!event.done) return 'maybe';
  const bare = event.command.replace(/<<-?\s*['"]?(\w+)['"]?([^\n]*)\n[\s\S]*?\n\s*\1\b/g, ' $2 ');
  const targets = [...bare.matchAll(/(?:^|[^=\-\d&>])>{1,2}\s*["']?([^\s"'|;&<>]+)/g)].map((m) => m[1]).filter((t) => !/^\/(?:tmp|private|dev|var)\b/.test(t));
  if (targets.some((t) => CODE_FILE.test(t))) return 'code';
  const { segments } = split(event.command);
  if (segments.some((s) => /^(?:sed|perl)\b.*\s-\w*i/.test(s))) return 'code';
  const harmless = segments.every((s) => (READ_ONLY.test(s) || Object.values(KIND).some((re) => re.test(s))) && !/\s--?(?:fix|write|delete|exec)\b/.test(s));
  if (harmless) return 'no';
  const risky = segments.some((s) => /^git\b.*\b(?:checkout|stash|pull|merge|reset|rebase|restore|cherry-pick|apply|switch|revert)\b|^(?:patch|codemod)\b|\s--?(?:fix|write)\b/.test(s)) || /open\([^)]*['"][wa]\+?['"]|writeFile|write_text/.test(event.command);
  return risky ? 'maybe' : 'other';
}

const isSubset = (s) =>
  /(?:^|\s)(?:-t|-k|-g|-run|--grep|--testNamePattern|--testPathPattern\S*|--filter|--workspace|-w|-p|--package)(?:[= ]|$)/.test(s) ||
  /\s(?!-)\S*(?:\.(?:test|spec)\.\w+|test_\w+\.py|_test\.\w+|::\w+)/.test(s) ||
  /^(?:pytest|jest|vitest|mocha|python3? -m pytest)\s+[\w./-]+/.test(s.replace(/\s+(?:-\S+|run|watch|\d+|\.)(?=\s|$)/g, ''));
