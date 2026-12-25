import { posix as path } from 'node:path';

const WRAPPER = /^(?:(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)|sudo|time|nice(?: -n ?\d+)?|timeout \S+|npx(?: -\S+)*|bunx|pnpm exec|pnpm dlx|yarn exec|uv run(?: -\S+)*|poetry run|pipenv run|bundle exec|env|command)\s+)+/;
const KIND = {
  tests: /^(?:(?:npm|pnpm|yarn|bun)(?: -\S+(?: (?!run\b|t\b|test|e2e)[^\s-]\S*)?)*(?: run)? (?:t|test(?!\S*(?:setup|clean|prepare|install|build|types|lint|watch|seed|reset|start|stop|serve|db|data|user))\S*|e2e\S*)(?:\s|$)|(?:jest|vitest|mocha|ava|pytest|tox|nox|rspec|phpunit|ctest|bats|playwright test|cypress run)\b|python3? (?:-m (?:pytest|unittest)|manage\.py test)|(?:go|cargo|deno|swift|dotnet|mix|flutter|zig build|rails|(?:\.\/)?gradlew?|(?:\.\/)?mvnw?|make|just|task)\b.*\b(?:tests?|nextest)(?![-:\w])|node\b.*--test|(?:(?:ba|z)?sh |python3? |node |\.\/)(?:\S*\/)?(?:run[-_])?(?:all[-_])?(?:tests?|test_\w+|\w+[._]test)(?:\.\w+)?(?:\s|$))/,
  build: /^(?:(?:npm|pnpm|yarn|bun)(?: -\S+(?: (?!run\b|build|compile|type|tsc)[^\s-]\S*)?)*(?: run)? (?:build|compile|type-?check|tsc|types)\S*|(?:vue-)?tsc\b|mypy|pyright|(?:go|cargo|swift|dotnet|zig) (?:build|check|vet)|make(?:\s+(?:build|all))?\s*$|(?:vite|next|webpack|rollup|esbuild|turbo|nx)\b.*\bbuild\b|xcodebuild|(?:\.\/)?(?:gradlew?|mvnw?)\b.*\b(?:build|assemble|package|compile)|docker (?:buildx )?build|gcc|clang|javac|rustc)/,
  lint: /^(?:(?:npm|pnpm|yarn|bun)(?: -\S+)*(?: run)? (?:lint|format|prettier)\S*|eslint|ruff|prettier|biome|flake8|black|cargo (?:clippy|fmt)|golangci-lint|gofmt|pylint|shellcheck|stylelint)\b/,
  commit: /^git\b(?: -C \S+| -c \S+)* commit\b/,
  push: /^git\b(?: -C \S+| -c \S+)* push\b/,
};
// These flags make a command describe itself instead of doing its work.
const NOT_REALLY = /\s--(?:version|help|dry-run|no-run|collect-only|co|listTests|list|list-tests|showConfig|print-config)\b|^\S+ -[vVh]$|^git\b.* push\b.*\s-n\b/;
const LOOKING = /^(?:ls|cat|head|tail|grep|rg|find|fd|pwd|echo|printf|cd|wc|git|which|mkdir|cp|mv|rm|touch|chmod|sed|awk|sort|uniq|tree|stat|file|du|df|date|sleep|export|source|true|npm (?:i|install|ci|ls|view)|pnpm (?:i|install|add)|yarn(?: install| add)?|pip3? install|brew)(?:\s|$)/;

function split(command) {
  const bare = command.slice(0, 20_000)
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
    if (s) segments.push(s.slice(0, 2_000)); else joins.pop();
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
  build: /\berror TS\d+|\bBUILD FAILED\b|\bFailed to compile\b|\bBuild failed\b|^error\[E\d+\]:|^error: could not compile|^\S+\.go:\d+:\d+: |^ERROR in /,
  lint: /✖ \d+ problems? \([1-9]\d* errors?|Code style issues found/,
  commit: /\bhook (?:exited|failed)|pre-commit (?:script |hook )?failed/,
  push: /\[(?:remote )?rejected\]|failed to push/,
};
// These lines do not say which tool wrote them, so they count only when one check ran.
const FAILED_IF_ONLY = {
  build: /^error: |^Found [1-9]\d* errors?\b/,
  lint: /^Found [1-9]\d* errors?\b|^[1-9]\d* issues?[.:]|^error(?:\[|:)/,
  commit: /^fatal: /,
  push: /^fatal: /,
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

function readOutput(kind, out, only) {
  const seen = { failed: 0, passed: 0, clean: 0, total: NaN, line: '', safe: false };
  const lines = out.split('\n').map((l) => l.slice(0, 500).replace(/\x1b\[[\d;]*m/g, ''));
  if (kind !== 'tests') {
    const good = lines.find((l) => PASSED_LINE[kind]?.test(l));
    // A commit that printed its hash happened, whatever a later command in the chain says.
    const bad = kind === 'commit' && good ? undefined : lines.find((l) => FAILED_LINE[kind]?.test(l) || (only && FAILED_IF_ONLY[kind]?.test(l)));
    return { ...seen, failed: bad ? 1 : 0, passed: good ? 1 : 0, clean: good ? 1 : 0, safe: true, line: (bad ?? good ?? '').trim() };
  }
  const read = [];
  for (const l of lines) {
    for (const [re, reader] of TEST_LINES) {
      const m = re.exec(l);
      if (!m) continue;
      const r = reader(l, m);
      if (r.failed || r.passed || r.zeroShown) read.push({ ...r, line: l.trim() });
      break;
    }
  }
  // A counted summary outranks a line that only looks like one.
  seen.mixed = read.some((r) => r.vague && r.failed) && read.some((r) => !r.vague && !r.failed);
  seen.plainFailure = read.length === 1 && !read[0].vague && read[0].failed > 0 && read[0].passed > 0;
  const counted = read.filter((r) => !r.vague);
  const used = counted.length ? counted : read;
  for (const r of used) {
    seen.failed += r.failed;
    seen.passed += r.passed;
    if (r.zeroShown || (r.passed && !r.failed && !r.alone && !r.vague)) seen.clean += 1;
    if (r.zeroShown || (r.passed && !r.alone)) seen.safe = true;
  }
  seen.line = (used.find((r) => r.failed) ?? used[0])?.line ?? '';
  if (counted.length) seen.total = seen.failed + seen.passed;
  if (!used.length && lines.some((l) => /\[no test files\]|\bno tests? (?:found|ran|to run|collected)|collected 0 items/i.test(l))) seen.nothingRan = true;
  return seen;
}

const HOOK = /\bhook (?:exited|failed)|pre-commit (?:script |hook )?failed/;
const SHOWS = /^(?:tail|head|cat|tee)\b/;
const MANY_PACKAGES = /\s(?:-ws|--workspaces|-r|--recursive|--all)\b|^(?:turbo|nx|lerna)\b/;
const FILTERS = /^(?:grep|rg|egrep|awk|sed|head|cut|sort|uniq)\b/;

// What one shell call proves, per kind: 'pass', 'fail' or 'unknown', with the line that shows it.
export function receiptsOf(event) {
  const { segments, joins, dir } = split(event.command);
  const kinds = {};
  const exit = event.isError ? Number(/^\s*(?:Error: )?Exit code (\d+)/.exec(event.output)?.[1] ?? NaN) : 0;
  const ran = event.done && !Number.isNaN(exit) && exit !== 126 && exit !== 127 && !event.background;
  const matched = segments.map((s) => Object.keys(KIND).filter((k) => KIND[k].test(s)));
  const alone = segments.length === 1;
  const only = matched.flat().length === 1;
  const chained = joins.every((j) => j === '&&');
  const filtered = joins.some((j, i) => j === '|' && FILTERS.test(segments[i + 1] ?? ''));
  segments.forEach((s, i) => {
    const mine = NOT_REALLY.test(s.replace(/'[^']*'|"[^"]*"/g, '')) ? [] : matched[i].length ? matched[i] : LOOKING.test(s) ? [] : ['run'];
    for (const kind of mine) {
      const seen = readOutput(kind, event.output.length > 40_000 ? `${event.output.slice(0, 8_000)}\n${event.output.slice(-30_000)}` : event.output, only);
      const several = matched.filter((m) => m.includes(kind)).length > 1;
      let result = 'unknown';
      if (!ran || seen.nothingRan) result = 'unknown';
      else if (seen.failed) result = seen.mixed || (kind === 'tests' && seen.clean) || (several && seen.clean) || (exit === 0 && chained) ? 'unknown' : 'fail';
      else if (seen.mixed || (several && kind === 'commit' && HOOK.test(event.output))) result = 'unknown';
      else if (!chained && kind === 'tests' && MANY_PACKAGES.test(s)) result = 'unknown';
      else if (exit === 0 && chained) result = 'pass';
      else if (seen.passed && (!filtered || seen.safe) && !(alone && exit)) result = 'pass';
      kinds[kind] = {
        result, plainFailure: Boolean(seen.plainFailure) && dir === '.', changedAfter: segments.length > 1 && changedAfter(event, s), single: segments.every((other, j) => j === i || (j > i && joins[j - 1] === '|' && SHOWS.test(other))), subset: kind === 'tests' && isSubset(s), command: s, line: seen.line,
        total: seen.total, warned: kind === 'lint' && /\b[1-9]\d* warnings?\b/.test(event.output), dir: path.resolve(event.cwd || '/', dir),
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
  const bare = event.command.slice(0, 20_000).replace(/<<-?\s*['"]?(\w+)['"]?([^\n]*)\n[\s\S]*?\n\s*\1\b/g, ' $2 ');
  const targets = [...bare.matchAll(/(?:^|[^=\-\d&>])>{1,2}\s*["']?([^\s"'|;&<>]+)/g)].map((m) => m[1]).filter((t) => !t.startsWith('/dev/'));
  if (targets.some((t) => CODE_FILE.test(t))) return 'code';
  const { segments } = split(event.command);
  if (segments.some((s) => /^(?:sed|perl)\b.*\s-\w*i/.test(s))) return 'code';
  const harmless = segments.every((s) => (READ_ONLY.test(s) || Object.values(KIND).some((re) => re.test(s))) && !/\s--?(?:fix|write|delete|exec)\b/.test(s));
  if (harmless && !targets.length) return 'no';
  const risky = segments.some((s) => /^git\b.*\b(?:checkout|stash|pull|merge|reset|rebase|restore|cherry-pick|apply|switch|revert)\b|^(?:patch|codemod)\b|^(?:rm|cp|mv|tee|rsync|ln)\b.*\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|swift|c|cc|cpp|h|cs|php|vue|svelte|css|html|sql|sh|toml|ya?ml|json)\b|\s--?(?:fix|write)\b|\b(?:codegen|generate|gen|migrate|fix|format)\b|^(?:npm|pnpm|yarn|bun) (?:i|install|add|update|upgrade) [^-\s]/.test(s)) || /open\([^)]*['"][wa]\+?['"]|writeFile|write_text/.test(event.command);
  return risky ? 'maybe' : 'other';
}

// True when the same shell call may have changed code once this step had run.
function changedAfter(event, step) {
  const from = event.command.lastIndexOf(step.split(' ').slice(0, 2).join(' '));
  return ['code', 'maybe'].includes(changesOf({ ...event, command: event.command.slice(Math.max(0, from)) }));
}

// True when the command names a part of the tests: a filter, a file, a package or a suite.
function isSubset(s) {
  if (/(?:^|\s)(?:-t|-k|-g|-run|--grep|--testNamePattern|--testPathPattern\S*|--filter|--workspace|-w|-p|--package)(?:[= ]|$)/.test(s)) return true;
  if (/\b(?:test:(?!all|ci|cov|run|once)\w+|e2e)/.test(s)) return true;
  const after = /(?:\btests?(?::\w+)?|\b(?:pytest|jest|vitest|mocha|unittest|phpunit|rspec|playwright))(?=\s)(.*)$/.exec(s)?.[1] ?? '';
  return after.split(/\s+/).some((w) => w && !/^-|^(?:run|test|\.|\.\/\.\.\.|(?:\.\/)?(?:tests?|spec|src|__tests__)\/?|\d+)$|\*/.test(w));
}
