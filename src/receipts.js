import { posix as path } from 'node:path';

const WRAPPER = /^(?:(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)|sudo|time|nice(?: -n ?\d+)?|timeout \S+|npx(?: -\S+)*|bunx|pnpm exec|pnpm dlx|yarn exec|uv run(?: -\S+)*|poetry run|pipenv run|bundle exec|env|command)\s+)+/;
// `docker compose run` flags that take a value; -d is left out, so a detached run is never read.
const IN_DOCKER = /^docker(?:-compose| compose)(?: (?:-f|--file|-p|--project-name|--profile|--env-file)(?: |=)\S+)* (?:run|exec)(?: (?:-e|--env|-u|--user|-w|--workdir|-v|--volume|-p|--publish|--name|--entrypoint)(?: |=)\S+| (?!-d\b|--detach\b)-\S+)*\s+/;
// Commands that run a project's checks under one name.
const AGGREGATE = /^(?:make\b.*\scheck(?![-:\w])|(?:\.\/)?gradlew?\b.*\bcheck(?![-:\w])|(?:(?:npm|pnpm|bun) run|yarn(?: run)?) ci(?![-:\w]))/;
// Builds that usually run the tests too, without saying so.
const MAY_TEST = /^(?:(?:\.\/)?(?:gradlew?|mvnw?)\b.*\b(?:build|package|install|verify)|make(?: all)?\s*$)/;
// Shell words and everyday tools that cannot run a project's checks.
const INERT = /^(?:(?:for|case|break|continue|return|local|unset|trap|read|shift|declare|false|test|seq|cut|tr|diff|cmp|comm|column|nl|xxd|od|strings|jq|yq|curl|wget|ping|ps|lsof|pgrep|pkill|kill|uptime|sysctl|uname|whoami|hostname|id|printenv|basename|dirname|realpath|readlink|shasum|sha256sum|md5|md5sum|open|ln|tar|zip|unzip|gzip|man|type|mktemp|rmdir|chown|ffmpeg|ffprobe)(?![-\w.\/])|\[|:(?!\S)|(?:python3?|node) (?!.*\.(?:py|[cm]?[jt]s)\b)(?:-c\b|-e\b|-(?!\S)))/;
const KEYWORDS = /^(?:(?:do|then|else|elif|if|while|until|!|\{)(?:\s+|$))+/;
// Commands that only look. Anything not clearly one of these may have run a check or changed the code.
const READS = /^(?:gh (?:(?:pr|issue|repo|release) (?:view|list|diff|status)|auth status)|docker(?:-compose| compose)?(?: (?:-f|--file|-p|--project-name)(?: |=)\S+)* (?:ps|images|logs|inspect|stats|top|port|version|info|config)|kubectl (?:get|describe|logs)|(?:npm|pnpm|yarn) (?:ls|list|view|outdated|why|info)|pip3? (?:list|show|freeze))(?![-\w])/;
const SQL = /\s(?:-[A-Za-z]*[ce]|--command|--execute)(?:\s+|=)("[^"]*"|'[^']*'|\S+)/g;
const WRITES_SQL = /\b(?:insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|into|call|vacuum|analyze|nextval|setval)\b|\bpg_\w+\s*\(/i;
function readsOnly(step) {
  if (READS.test(step)) return true;
  if (!/^(?:psql|mysql)\b/.test(step) || step.length >= 2_000 || /\s(?:-f|--file)\b/.test(step) || WRITES_SQL.test(step)) return false;
  const asked = [...step.matchAll(SQL)].map((m) => unquote(m[1]).trim());
  return asked.length > 0 && asked.every((q) => /^(?:select|show|\\d)/i.test(q));
}
// Flags that stop a build tool from running what it was asked to.
const DRY = /^make\b.*\s(?:-[A-Za-z]*[nq][A-Za-z]*|--dry-run|--just-print|--recon|--question)(?:\s|$)|^(?:\.\/)?gradlew?\b.*\s(?:(?:-x|--exclude-task)\s+\S*test|-m(?:\s|$)|--dry-run)/i;
// A variable or a shell keyword runs nothing.
const NOTHING = /^(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|[^\s$`]*)|(?:set|exit|pushd|popd|done|fi|esac|wait)(?:\s.*)?)$/;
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

// The command a container was asked to run. The service name before it is skipped.
function inDocker(segment) {
  const asked = segment.replace(IN_DOCKER, '');
  if (asked === segment) return segment;
  const known = [asked, asked.replace(/^\S+\s+/, '')].map((s) => s.replace(WRAPPER, '')).find((s) => Object.values(KIND).some((re) => re.test(s)) || AGGREGATE.test(s));
  return known ?? segment;
}

const unquote = (word) => word.replace(/["']/g, '');
const homeOf = (cwd) => /^(?:\/(?:Users|home)\/[^/]+|\/root)(?=\/|$)/.exec(cwd)?.[0];

const expand = (word, vars, home) => unquote(word).replace(/\$\{?([A-Za-z_]\w*)\}?/g, (all, name) => vars.get(name) ?? (name === 'HOME' ? home : undefined) ?? all);

// A path as the shell would read it, or null when the log does not say enough.
function resolvePath(dir, word, vars, home) {
  let to = expand(word, vars, home);
  if (/^~(?=\/|$)/.test(to) && home) to = home + to.slice(1);
  if (/[$`~]/.test(to)) return null;
  if (path.isAbsolute(to)) return path.normalize(to);
  return dir === null ? null : path.join(dir, to);
}

const REDIRECT = /\d?>&\d|(&>\s*|(?<![=\-])\d?>>?\s*)([^\s;&|<>()]+)/g;
const CODE_FILE = /\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|swift|c|cc|cpp|h|hpp|cs|php|vue|svelte|css|scss|html|sql|sh|toml|ya?ml|json|ex|exs|scala|dart)$/i;
export const NOT_CODE = /\.(?:md|mdx|txt|rst|adoc|log|csv)$|(?:^|\/)(?:LICENSE|CHANGELOG)$/i;
const WORDS = /(?:\\.|"(?:\\.|[^"\\])*"|'[^']*'|[^\s"'\\]|["'\\])+/g;
const IN_PLACE = { sed: /^(?:-[nErsuz]*i|--in-place)/, perl: /^-[pnlaw0-9]*i/ };
const SCRIPT_FLAG = /^-(?:[a-zA-Z0-9]*[ef]|-expression|-file)/;

// The files that sed or perl edits in place, or null when the step does not edit in place.
function editedInPlace(step) {
  const tool = /^(?:sed|perl)(?=\s)/.exec(step)?.[0];
  if (!tool) return null;
  const words = step.match(WORDS).slice(1);
  const files = [];
  let inPlace = false;
  let script = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    // After the first word that is no flag, perl hands every flag to the script.
    if (w.startsWith('-') && !(tool === 'perl' && (script === 'word' || files.length))) {
      if (IN_PLACE[tool].test(w)) inPlace = true;
      // On a Mac the ending of the backup is a word of its own.
      if (tool === 'sed' && /^-[nErsuz]*i$/.test(w) && /^(?:''|""|["']?\.\w+["']?)$/.test(words[i + 1] ?? '')) i += 1;
      const flag = SCRIPT_FLAG.exec(w)?.[0];
      if (flag) script = 'flag';
      if (flag === w) i += 1;
    } else if (script) files.push(w);
    else script = 'word';
  }
  return inPlace ? files : null;
}

const NO_CHECK = /^(?:(?:for|case|break|continue|return|local|unset|trap|read|shift|declare|false|test|seq|kill|pkill|uptime|uname|whoami|hostname|id|printenv|basename|dirname|realpath|readlink|man|type|mktemp|rmdir|chown|ln)(?![-\w.\/])|\[|:(?!\S))/;
const RUNS_CODE = /^(?:curl|wget|open|ffmpeg|ffprobe|python3?|node)\b/;
// What a step says about an edit before it: 'nothing', 'maybe' for an everyday tool that can compare or validate, or 'run'.
function weigh(step) {
  const bare = step.replace(KEYWORDS, '');
  if (!bare || LOOKING.test(bare) || NOTHING.test(bare) || NO_CHECK.test(bare) || editedInPlace(bare) !== null) return 'nothing';
  return !RUNS_CODE.test(bare) && (INERT.test(bare) || READS.test(bare)) ? 'maybe' : 'run';
}

// Before a quote: the quoted text is itself a shell command, and may write files.
const RUNS_TEXT = /(?:^|[\s;&|(\/])(?:(?:ba|z|da)?sh(?: +-\w+)* +-\w*c|eval|ssh [^;&|\n]*) *$/;

// Splits one shell call into its steps, following each change of folder, and lists the code files it writes.
function split(command, cwd = '/') {
  const targets = [];
  const bare = command.slice(0, 20_000)
    .replace(/<<-?\s*['"]?(\w+)['"]?([^\n]*)\n[\s\S]*?\n\s*\1\b/g, ' $2 ')
    .replace(/\\\n/g, ' ')
    .replace(/'[^']*'|"(?:\\.|[^"\\])*"|(?<!\S)#.*/g, (q, at, all) => (q[0] === '#' ? '' : q.replace(RUNS_TEXT.test(all.slice(Math.max(0, at - 80), at)) ? /[;&|\n]/g : /[;&|\n<>]/g, ' ')))
    .replace(REDIRECT, (all, to, target) => (to ? ` \u0002${targets.push(target) - 1}\u0002 ` : ' '));
  const parts = bare.split(/(&&|\|\||;|\n|\||&)/).map((s) => s.trim());
  const segments = [];
  const dirs = [];
  const joins = [];
  // Per code file: where it is, and the step that edited it. What a program puts out is not an edit by a step.
  const writes = { files: [], steps: [], unclear: -1, inPlace: false, generated: new Set() };
  let isProgram = false;
  const vars = new Map();
  const home = homeOf(cwd);
  const outer = [];
  const pushed = [];
  let dir = cwd || '/';
  parts.forEach((part, i) => {
    if (i % 2) { if (segments.length) joins.push(part || ';'); return; }
    const written = [];
    const p = part.replace(/\u0002(\d+)\u0002/g, (all, n) => { written.push(targets[n]); return ' '; }).trim();
    const plain = p.replace(/'[^']*'|"[^"]*"/g, '');
    const depth = plain.split('(').length - plain.split(')').length;
    for (let d = 0; d < depth; d++) outer.push(dir);
    const step = p.replace(/^(?:(?:do|then|else)\s+|[({]\s*)+/, '').replace(/\s*\)+$/, '');
    const move = /^(?:cd|pushd)(?:\s+(?:-[LP]\s+)?("[^"]*"|'[^']*'|[^\s)]+))?/.exec(step);
    if (step.startsWith('pushd')) pushed.push(dir);
    if (/^popd\b/.test(step)) dir = pushed.pop() ?? null;
    if (move) dir = move[1] === '-' ? null : resolvePath(dir, move[1] ?? '~', vars, home);
    const set = /^(?:export\s+)?([A-Za-z_]\w*)=("[^"]*"|'[^']*'|[^\s$`(]*)$/.exec(step);
    if (set) vars.set(set[1], unquote(set[2]));
    const s = inDocker(p.replace(/^[({]\s*/, '').replace(WRAPPER, '')).replace(/^(?:\.\/)?(?:vendor\/bin|node_modules\/\.bin|\.?venv\/bin|bin)\//, '');
    const at = segments.length;
    isProgram = weigh(s) === 'run' || (joins.at(-1) === '|' && isProgram);
    const inPlace = editedInPlace((depth < 0 ? s.replace(/\s*\)+$/, '') : s).replace(KEYWORDS, ''));
    for (const [file, edits] of [...written.map((f) => [f, false]), ...(inPlace ?? []).map((f) => [f, true])]) {
      const name = expand(file, vars, home);
      const byStep = edits || !isProgram;
      if (CODE_FILE.test(name)) {
        writes.files.push(resolvePath(dir, file, vars, home));
        writes.steps.push(byStep ? at : -1);
        if (!byStep) writes.generated.add(at);
        if (edits) writes.inPlace = true;
      } else if (edits && !NOT_CODE.test(name)) { writes.unclear = at; writes.inPlace = true; }
    }
    // Files that come from another command, as with xargs, have no name here.
    if (inPlace?.length === 0) { writes.unclear = at; writes.inPlace = true; }
    if (s) { segments.push(s.slice(0, 2_000)); dirs.push(dir); } else joins.pop();
    for (let d = 0; d > depth && outer.length; d--) dir = outer.pop();
  });
  const every = [...segments];
  while (segments.length > 1 && (/^(?:cd|export|source|set)\b/.test(segments[0]) || /^[A-Za-z_]\w*=[^\s$`]*$/.test(segments[0])) && /^(?:&&|;)$/.test(joins[0])) {
    segments.shift();
    dirs.shift();
    joins.shift();
  }
  return { segments, every, skipped: every.length - segments.length, dirs, targets: targets.filter((t) => !t.startsWith('/dev/')), writes, vars, home, joins: joins.slice(0, Math.max(0, segments.length - 1)) };
}

// The folder a step was pointed at by a flag, and the file or folder of tests it named.
function aim(step, dir, vars, home) {
  const flag = /(?:\s(--prefix|--dir|--cwd|--manifest-path)|^(?:make|pnpm|go)\b.*\s-C|^git(?: -c \S+)* -C)(?:\s+|=)("[^"]*"|'[^']*'|\S+)/.exec(step);
  const at = flag ? resolvePath(dir, flag[1] === '--manifest-path' ? path.dirname(unquote(flag[2])) : flag[2], vars, home) : dir;
  const words = step.split(/\s+/).map(unquote);
  const named = words.find((w, i) =>
    (i ? !w.startsWith('-') && !/^(?:-c|--config|--require|-r|--import|--env-file)$/.test(words[i - 1]) && /test|spec|\.(?:py|[cm]?[jt]sx?|rb|sh)$/i.test(w) : /^(?:~|\/|\.\.\/).*\.(?:py|[cm]?[jt]s|rb|sh)$/.test(w)) &&
    w.includes('/') && !/[=*:@]|\.(?:xml|json|log|txt|html)$/i.test(w));
  return { dir: at, about: named ? resolvePath(at, named, vars, home) : null };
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
  const seen = { failed: 0, passed: 0, clean: 0, line: '', safe: false };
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
  const counted = read.filter((r) => !r.vague);
  const used = counted.length ? counted : read;
  for (const r of used) {
    seen.failed += r.failed;
    seen.passed += r.passed;
    if (r.zeroShown || (r.passed && !r.failed && !r.alone && !r.vague)) seen.clean += 1;
    if (r.zeroShown || (r.passed && !r.alone)) seen.safe = true;
  }
  seen.line = (used.find((r) => r.failed) ?? used[0])?.line ?? '';
  // Proof that tests themselves ran, for commands that also do other things.
  seen.tested = (seen.passed > 0 && (counted.length > 0 || lines.some((l) => /^Ran \d+ tests?\b|^ok\s+\S+\s+(?:[\d.]+s|\(cached\))/.test(l)))) || lines.some((l) => /^> Task \S*:test\s*$/.test(l));
  if (!used.length && lines.some((l) => /\[no test files\]|\bno tests? (?:found|ran|to run|collected)|collected 0 items/i.test(l))) seen.nothingRan = true;
  return seen;
}

const HOOK = /\bhook (?:exited|failed)|pre-commit (?:script |hook )?failed/;
const MANY_PACKAGES = /\s(?:-ws|--workspaces|-r|--recursive|--all)\b|^(?:turbo|nx|lerna)\b/;
const FILTERS = /^(?:grep|rg|egrep|awk|sed|head|cut|sort|uniq)\b/;

// What one shell call proves, per kind: 'pass', 'fail' or 'unknown', with the line that shows it.
export function receiptsOf(event) {
  const { segments, skipped, dirs, writes, joins, vars, home } = split(event.command, event.cwd);
  const kinds = {};
  const exit = event.isError ? Number(/^\s*(?:Error: )?Exit code (\d+)/.exec(event.output)?.[1] ?? NaN) : 0;
  const ran = event.done && !Number.isNaN(exit) && exit !== 126 && exit !== 127 && !event.background;
  const matched = segments.map((s) => Object.keys(KIND).filter((k) => KIND[k].test(s) || (k === 'tests' && AGGREGATE.test(s))));
  const alone = segments.length === 1;
  const only = matched.flat().length === 1;
  const chained = joins.every((j) => j === '&&');
  const filtered = joins.some((j, i) => j === '|' && FILTERS.test(segments[i + 1] ?? ''));
  segments.forEach((s, i) => {
    const mine = !DRY.test(s) && NOT_REALLY.test(s.replace(/'[^']*'|"[^"]*"/g, '')) ? [] : matched[i].length ? matched[i] : weigh(s) === 'nothing' ? [] : ['run'];
    for (const kind of mine) {
      const seen = readOutput(kind, event.output.length > 40_000 ? `${event.output.slice(0, 8_000)}\n${event.output.slice(-30_000)}` : event.output, only);
      const several = matched.filter((m) => m.includes(kind)).length > 1;
      let result = 'unknown';
      if (!ran || seen.nothingRan || DRY.test(s)) result = 'unknown';
      else if (seen.failed) result = seen.mixed || (kind === 'tests' && seen.clean) || (several && seen.clean) || (exit === 0 && chained) ? 'unknown' : 'fail';
      else if (seen.mixed || (several && kind === 'commit' && HOOK.test(event.output))) result = 'unknown';
      else if (!chained && kind === 'tests' && MANY_PACKAGES.test(s)) result = 'unknown';
      else if (exit === 0 && chained) result = 'pass';
      else if (seen.passed && (!filtered || seen.safe) && !(alone && exit)) result = 'pass';
      if (result === 'pass' && kind === 'tests' && AGGREGATE.test(s) && !seen.tested) result = 'unknown';
      // A program that wrote code was run, but that does not check what it wrote.
      if (result === 'pass' && kind === 'run' && (weigh(s) === 'maybe' || writes.generated.has(skipped + i))) result = 'unknown';
      kinds[kind] = {
        step: skipped + i, weak: kind === 'run' && weigh(s) === 'maybe', result, changedAfter: segments.length > 1 && changedAfter(event, s), subset: kind === 'tests' && isSubset(s), command: s, line: seen.line,
        warned: kind === 'lint' && /\b[1-9]\d* warnings?\b/.test(event.output), ...aim(s, dirs[i], vars, home),
      };
    }
  });
  return kinds;
}

const READ_ONLY = /^(?:ls|cat|head|tail|grep|egrep|rg|find|fd|pwd|echo|printf|cd|wc|which|sort|uniq|cut|tree|stat|file|du|df|date|sleep|true|awk|sed|git\b(?: -C \S+)* (?:status|diff|log|show|branch|rev-parse|blame|ls-files|commit|push|add))(?:\s|$)/;
// True when a shell call may change code in ways other than writing a file it names.
const risky = (event, segments) =>
  segments.filter((s) => !readsOnly(s)).some((s) => /^git\b.*\b(?:checkout|stash|pull|merge|reset|rebase|restore|cherry-pick|apply|switch|revert)\b|^(?:patch|codemod)\b|^(?:rm|cp|mv|tee|rsync|ln)\b.*\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|swift|c|cc|cpp|h|cs|php|vue|svelte|css|html|sql|sh|toml|ya?ml|json)\b|\s--?(?:fix|write)\b|\b(?:codegen|generate|gen|migrate|fix|format)\b|^(?:npm|pnpm|yarn|bun) (?:i|install|add|update|upgrade) [^-\s]/.test(s)) || /open\([^)]*['"][wa]\+?['"]|writeFile|write_text/.test(event.command);

// The code files a shell call writes to by name with the step that edited each, the last step whose file has no clear
// name, and whether it may have changed more. A null file could not be placed.
export function writesOf(event) {
  const { segments, writes } = split(event.command, event.cwd);
  return { files: writes.files, steps: writes.steps, unclear: writes.unclear, more: writes.unclear >= 0 || risky(event, segments) };
}

// What a shell call may have changed: 'code', 'maybe' or 'no'.
export function changesOf(event) {
  if (!event.done) return 'maybe';
  const { segments, targets, writes } = split(event.command, event.cwd);
  if (writes.files.length || writes.inPlace) return 'code';
  const harmless = segments.every((s) => (READ_ONLY.test(s) || Object.values(KIND).some((re) => re.test(s))) && !/\s--?(?:fix|write|delete|exec)\b/.test(s));
  if (harmless && !targets.length) return 'no';
  return risky(event, segments) ? 'maybe' : 'other';
}

const CHECKS_SOMETHING = (s) => AGGREGATE.test(s) || [KIND.tests, KIND.build, KIND.lint].some((re) => re.test(s));
// Sourcing a script runs it. Activating an environment or loading settings is not a run.
const SOURCED = /^(?:source|\.)\s+(?!\S*(?:activate|\.env\b|env\.sh|\.(?:bash|zsh)rc|\.profile|nvm\.sh))\S/;

// True for a step that is neither a command this tool knows nor one that could not have been the check.
function unnamed(step) {
  const bare = step.replace(KEYWORDS, '').replace(/^(?:\/usr(?:\/local)?|\/opt\/homebrew)?\/s?bin\//, '');
  if (SOURCED.test(bare)) return true;
  if (!bare || NOT_REALLY.test(bare) || LOOKING.test(bare) || NOTHING.test(bare) || INERT.test(bare) || readsOnly(bare) || editedInPlace(bare) !== null) return false;
  // Inside a loop or a condition, even a known runner gives no receipt.
  return bare !== step || !Object.values(KIND).some((re) => re.test(step)) && !AGGREGATE.test(step);
}

// The commands run inside $( ), <( ) or backticks, whose output the shell keeps to itself.
function substituted(command) {
  const bare = command.slice(0, 20_000)
    .replace(/<<-?\s*['"]?(\w+)['"]?([^\n]*)\n[\s\S]*?\n\s*\1\b/g, ' $2 ')
    .replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, (q) => (q[0] === "'" ? ' ' : q));
  return [...bare.matchAll(/(?<!\\)[$<]\((?!\()((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)|(?<!\\)`((?:\\.|[^`\\])*)`/g)].map((m) => m[1] ?? m[2]);
}

// True when a command this tool cannot name, in the given step or later, may have been the check.
export function mightHaveRun(event, kind, from = 0) {
  const { tests, build } = event.receipts;
  // Code passed to an interpreter in place counts only when it could start another program.
  const starts = /\btests?\b|subprocess|os\.system|child_process|execSync|spawn/.test(event.command);
  if (split(event.command).every.slice(from).some((s) => unnamed(s) || (starts && /^(?:python3?|node) -/.test(s)))) return true;
  if (substituted(event.command).some((inner) => split(inner).every.some((s) => unnamed(s) || CHECKS_SOMETHING(s)))) return true;
  if (kind === 'tests') return Boolean(build) && MAY_TEST.test(build.command);
  return (kind === 'build' || kind === 'lint') && Boolean(tests) && AGGREGATE.test(tests.command);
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
