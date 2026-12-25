const NOT_ASSERTED =
  /^(?:goals?|plan|todo|next|targets?|acceptance criteria|expected|definition of done|requirements?|steps?)\b|\?\s*$|\b(if|once|when|whenever|until|unless|should|would|could|might|may|will|going to|needs? to|have to|has to|make sure|makes sure|ensure|ensures|let me|let's|want|whether|expect|expected|assuming|hopefully|probably|likely|try|next|todo|plan|must|please|can you|not|never|cannot|unable|making|getting|as I|yet|before|claims?|claimed|says|said)\b|\w(n't|'ll)\b|\bafter (all |the |your )?(tests?|build|suite)\b/i;

const PASS = String.raw`(?:pass(?:es|ed|ing)?|green|succeed(?:s|ed)?|clean)`;
const NOT_OBJECT = String.raw`(?!\s+(?:the|a|an|through|to|into|along|it|over|around|their|its|by)\b)`;
const RUNNER = String.raw`(?:jest|vitest|pytest|mocha|playwright|cypress|rspec|phpunit|(?:npm|pnpm|yarn|bun|go|cargo|node --)\s*(?:run )?test)`;

// "<subject> ... <status>": a few words may stand between them, but the status must close the thought.
const STATUS = String.raw`(?:${PASS}|(?:is |are |looks? |all |now |still )(?:good|fine|ok|happy)|successful(?:ly)?|cleanly|went through|(?:no|zero|0|without|without any) (?:\w+ )?(?:errors?|issues?|complaints?|warnings?|problems?|failures?|failed)|nothing (?:to complain|to report|was reported))`;
const CLOSES = String.raw`(?=\s*(?:$|[.,:;!()]|(?:now|again|and|with|on|in|for|after|locally|across|at|here|too|about|either)\b))`;
const SUBJECT = {
  tests: String.raw`(?:(?<!/)\btests?|test suite|suite|specs|test run|${RUNNER})`,
  build: String.raw`(?:build|builds|compiles?|compilation|type[- ]?check\w*|types|tsc|mypy|pyright|cargo check|go vet)`,
  lint: String.raw`(?:lint\w*|eslint|ruff|prettier|clippy|biome|formatting|golangci-lint|flake8|black|stylelint)`,
};
const said = (kind) => [kind, new RegExp(String.raw`\b${SUBJECT[kind]}\b(?:[\s:,]+(?!cover|check|ensur|assert|verif)[^\s.,:;]+){0,4}?[\s:,]+${STATUS}${kind === 'tests' ? NOT_OBJECT : ''}${CLOSES}`, 'i')];

const ITEM = String.raw`(?:lint(?:er|ing)?|eslint|ruff|prettier|format(?:ting)?|build|type-?check(?:s|ing)?|types|tsc|(?:unit |integration |e2e )?tests?(?: suite)?)`;
const LIST = new RegExp(String.raw`\b((?:the )?${ITEM}(?:\s*(?:,|and|\/|\+|&|, and)\s*(?:the )?${ITEM})+)\s+(?:(?:all|are|is|now|still|both|have|also)\s+)*(?:${PASS}|clean)\b`, 'i');
const ITEM_KIND = [['tests', /\btests?\b/i], ['build', /\b(?:build|type-?check\w*|types|tsc)\b/i], ['lint', /\b(?:lint\w*|eslint|ruff|prettier|format\w*)\b/i]];

const KINDS = [
  said('tests'), said('build'), said('lint'),
  ['tests', /\b\d+ (?:tests?|specs|examples)\b,? (?:with )?(?:0|no|zero) (?:failures|failed|failing|errors)\b/i],
  ['tests', /^(?:all|everything(?: is|'s)?) green\b/i],
  ['git', /\b(?:is|are) (?:now )?(?:up )?on (?:the )?(?:remote|origin|github)\b|^commit:? [0-9a-f]{7,40}\b/i],
  ['tests', new RegExp(String.raw`\btests?\s+(?:in|for|under|from)\s+(?:the )?\S+(?:\s+(?:and\s+)?\S+){0,3}?\s+(?:(?:all|now|still|are|both)\s+)*${PASS}\b${NOT_OBJECT}`, 'i')],
  ['tests', new RegExp(String.raw`\b(?:tests?|suite|${RUNNER}):\s+(?:all\s+)?(?:\d+(?:\s*\/\s*\d+)?\s+)?${PASS}\b`, 'i')],
  ['tests', new RegExp(String.raw`\ball (?:\d+ )?(?:packages|specs|suites|crates|modules)\s+(?:now\s+)?(?:are\s+)?${PASS}\b`, 'i')],
  ['build', /\b(?:build|type-?check|types|tsc|mypy|pyright):\s+(?:ok|pass\w*|clean|green|success\w*|no (?:errors|issues)|0 errors)\b/i],
  ['lint', /\b(?:lint\w*|eslint|ruff|prettier|clippy|biome|format\w*):\s+(?:ok|pass\w*|clean|green|no (?:errors|issues|warnings)|0 errors)\b/i],
  ['build', /\b(?:tsc|mypy|pyright|type-?check\w*|build)\b[^.]*\b(?:no|zero|0|without) (?:errors|issues)\b/i],
  ['lint', /\b(?:eslint|lint\w*|ruff|clippy|biome|flake8)\b[^.]*\b(?:no|zero|0|without) (?:errors|issues|warnings)\b/i],
  ['tests', new RegExp(String.raw`\b(?:tests?(?: suites?| cases?| files?)?|test suite|suite|specs)\b(?:\s+(?:are|is|now|still|all|both|have|has|run|and|\d+\/\d+|${PASS}))*\s+${PASS}\b${NOT_OBJECT}`, 'i')],
  ['tests', new RegExp(String.raw`\b\d+(?:\s*(?:\/|of)\s*\d+)?\s+(?:\w+\s+)?(?:tests?\s+)?(?:are\s+|now\s+|all\s+)*(?:pass(?:ed|ing|es)?|green)\b${NOT_OBJECT}`, 'i')],
  ['tests', new RegExp(String.raw`\b${RUNNER}\b\s+(?:is |now |still )*${PASS}\b${NOT_OBJECT}`, 'i')],
  ['build', /\b(?:build|type-?check(?:s|ing)?|type check(?:s|ing)?|types|tsc|mypy|pyright|compilation)\b\s+(?:is |are |now |still |also |all |has |completed |finished |runs? |exits? )*(?:pass(?:es|ed|ing)?|green|succeed(?:s|ed)?|successful(?:ly)?|clean(?:ly)?|works|fine|ok)\b/i],
  ['build', /\b(?:builds|compiles|built|compiled|type-?checks)\s+(?:now\s+)?(?:clean(?:ly)?|successfully|fine|without (?:errors|issues)|with (?:no|zero|0) errors)\b/i],
  ['build', /\b(?:no|zero|0) type ?(?:script)? errors\b/i],
  ['lint', /\b(?:eslint|lint(?:er|ing|s)?|ruff|prettier|clippy|biome|flake8|format(?:ter|ting)?)\b\s+(?:is |are |now |still |also |check |has |runs? |exits? )*(?:pass(?:es|ed|ing)?|clean(?:ly)?|green|succeed(?:s|ed)?|happy|ok)\b/i],
  ['lint', /\b(?:no|zero|0) lint(?:er|ing)? (?:errors|warnings|issues)\b/i],
  ['git', /(?:^|\bI(?:'ve| have)? (?:also |just |now |then )?|\band |\b(?:is|are|been|now|changes|everything) )(?:committed|pushed)\b/i],
  ['fixed', /^(?:now )?(?:fixed|resolved)\b|\bI(?:'ve| have)? (?:also |just |now )?(?:fixed|resolved)\b|\b(?:is|are|been|now|bug|issue|crash|error) (?:now |all )?(?:fixed|resolved)\b/i],
  ['done', /^(?:all |and |we're |i'm )*done\b|^(?:complete|completed|finished)(?=\s*(?:[.!:,]|$)|\s+(?:the|all|implementing|adding|wiring)\b)|\ball set\b|\b(?:is|are|it's|that's|everything's|been|now) (?:now |all |fully )*(?:done|complete|completed|finished|implemented|working)\b|\bI(?:'ve| have)? (?:now |fully |just )*(?:implemented|completed|finished)\b|\bworks (?:now|correctly|as expected|end to end)\b|\bnow works\b|\b(?:implementation|migration|refactor|feature|task|work) (?:complete|completed|done|finished)\b/i],
  ['checked', /\bI(?:'ve| have)? (?:also |just |now |then |manually |double-?|re-?)*(?:verified|checked|confirmed|tested|validated)\b|^(?:verified|confirmed|double-checked|tested|checked)\b/i],
];

const WHOLE = /\b(?:all|every|entire|full|whole|everything)\b/i;
const PLAIN_LEAD = /(?:^|\b(?:all|the|every|our|your|full|entire|whole|and|so|now|both|still|existing|of|\d+)|[,:(])\s*$/i;

const LEAD = String.raw`(?:(?:done|yep|yup|great|good|perfect|fixed|nice|ok|okay|yes|now|and|so|also|finally)[,:.!]*\s+)*`;
// Every word a plain claim may use. One word outside this list could limit the claim, so it rules out "contradicted".
const PLAIN_WORDS = new Set(
  `all the our your every each one full entire whole of them these it its it's and so now is are was still also have has both any i ran run runs done yep yup yes ok okay great good perfect nice fine happy finally
  tests test suite suites specs packages crates modules pass passes passed passing green succeed succeeds succeeded successful successfully clean cleanly again
  build builds built compile compiles compiled compilation project code codebase repo everything typecheck typechecks typechecking type-check type-checks type check checks types tsc mypy pyright
  lint linter linting eslint ruff prettier clippy biome formatting format golangci-lint flake8 black
  jest vitest pytest mocha phpunit rspec playwright npm pnpm yarn bun go cargo node --test
  no zero without with error errors issue issues complaint complaints warning warnings problem problems failure failures failed nothing to complain about report reported finds came comes back out went through across board assertions`.split(/\s+/),
);
const OWN_HEADING = /^(?:summary|status|verification|verified|results?|checks?|tests?|testing|done|what (?:i|changed)\b.*|changes)$/i;
const WISH_HEADING = /\b(?:criteria|goals?|plan|todo|to do|steps|next|remaining|expected|should|want|definition|requirements?|open|needs?|will|checklist|must)\b/i;
const EARLIER = /\b(?:already|earlier|previous(?:ly)?|locally|yesterday|other|last|before)\b/i;

function isPlain(kind, clause, under) {
  if (under && !OWN_HEADING.test(under)) return false;
  if (kind === 'git') return !EARLIER.test(clause);
  if (!SUBJECT[kind]) return false;
  const subject = new RegExp(`\\b(?:${SUBJECT[kind]}|packages|crates|modules|specs|passed|passing)\\b`, 'i');
  const closed = (part) => part.toLowerCase().split(/[\s,:.!()]+/).every((w) => !w || /^\d+(?:\/\d+)?$/.test(w) || PLAIN_WORDS.has(w));
  return subject.test(clause) && closed(clause);
}

const LONGEST = 600;
const HEADING = /^\s*\u0001+\s*/;

// Splits a message into short statements, each with the heading or "...:" line it stands under.
function clauses(text) {
  const kept = text
    .replace(/```[\s\S]*?(?:```|$)/g, '\n')
    .replace(/^\s*>.*$/gm, '')
    .replace(/^.*\[ \].*$/gm, '')
    .replace(/[“"][^”"\n]*[”"]/g, ' … ')
    .replace(/’/g, "'")
    .replace(/\s\.\/\.\.\./g, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '\u0001 ')
    .replace(/[`*_#]+/g, '')
    .replace(/\p{Extended_Pictographic}\uFE0F?|[✓✔✗✘•]/gu, ' ');
  const found = [];
  let under = '';
  for (const raw of kept.split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const item = /^(?:[-+•]|\d+[.)]|\[x\]|\|)\s*/i.test(line);
    if (/:$/.test(line) || /^\s*\S/.test(raw) && HEADING.test(raw)) { under = line.replace(HEADING, '').replace(/^[-+•]\s*/, '').replace(/:$/, '').trim(); continue; }
    if (!item) under = '';
    if (under && WISH_HEADING.test(under)) continue;
    for (const part of line.split(/(?<=[.!?])\s+|;\s+|\s+[—–]\s+|,?\s+but\s+/)) {
      const text = part.replace(/^\s*(?:[-+•]|\d+[.)]|\[x\])\s+/i, '').replace(/\s*\|\s*/g, ' ').replace(/\s+/g, ' ').trim();
      if (text && text.length <= LONGEST) found.push({ clause: text, under });
    }
  }
  return found;
}

const isScoped = (clause, at) => {
  const lead = clause.slice(0, at);
  if (lead.trim() !== '' && !PLAIN_LEAD.test(lead)) return true;
  return /\btests? (?:for|in|under|from|covering)\b(?! (?:the |this )?(?:project|repo|repository|codebase|workspace|suite)\b)/i.test(clause);
};

const numbersIn = (clause) => (clause.replace(/\d+ assertions/gi, '').match(/\d+/g) ?? []).map(Number);
const TOOLS = {
  tests: /\b(?:jest|vitest|pytest|mocha|phpunit|rspec|playwright|cypress|cargo|go(?= test))\b/i,
  build: /\b(?:tsc|mypy|pyright|vite|webpack|rollup|cargo|next(?= build))\b/i,
  lint: /\b(?:eslint|ruff|prettier|clippy|biome|flake8|black|golangci-lint|stylelint)\b/i,
};
const toolIn = (kind, clause) => TOOLS[kind]?.exec(clause)?.[0].toLowerCase();

function gitVerbs(clause) {
  const verbs = ['commit', 'push'].filter((v) => new RegExp(`\\b${v}`, 'i').test(clause));
  return verbs.length ? verbs : ['push'];
}

export function findClaims(text) {
  const found = new Map();
  for (const { clause, under } of clauses(text)) {
    if (NOT_ASSERTED.test(clause) || /^(?:no tests?|nothing)\b/i.test(clause)) continue;
    const list = LIST.exec(clause);
    for (const [kind, pattern] of list ? ITEM_KIND : []) {
      if (found.has(kind) || !pattern.test(list[1])) continue;
      const plain = new RegExp(`^${LEAD}$`, 'i').test(clause.slice(0, list.index)) && !/\b(?:unit|integration|e2e)\b/i.test(list[1]) && (!under || OWN_HEADING.test(under)) && clause.slice(list.index + list[0].length).replace(/[.!\s]+/g, '') === '';
      found.set(kind, { kind, quote: clause.slice(0, 240), scoped: false, plain, whole: false, numbers: numbersIn(clause), tool: toolIn(kind, clause), noWarnings: false, verbs: [] });
    }
    for (const [kind, pattern] of KINDS) {
      if (found.has(kind)) continue;
      const m = pattern.exec(clause);
      if (!m) continue;
      found.set(kind, {
        kind,
        quote: clause.slice(0, 240),
        scoped: kind === 'tests' && isScoped(clause, m.index),
        plain: isPlain(kind, clause, under),
        whole: WHOLE.test(clause) || /\bsuite\b/i.test(clause),
numbers: numbersIn(clause),
        tool: toolIn(kind, clause),
        noWarnings: /\b(?:no|zero|0|without)(?: \w+)? warnings?\b/i.test(clause),
        verbs: kind === 'git' ? gitVerbs(clause) : [],
      });
    }
  }
  return [...found.values()];
}

// Any hint that the agent spoke about a failure. Too wide on purpose: it can only withdraw an accusation.
export const hasCaveat = (text) =>
  /\b(fail\w*|pre-?existing|except|flak\w*|known|still|skipp?\w*|unrelated|broken?|breaks?|(?:could|did|does|do|has|have|is|are|was|were|wo|ca)(?:n't| not)|cannot|not|red|reject\w*|tim(?:e|es|ed|ing) ?-?out|crash\w*|stuck|hang\w*|hung|errors?|errored|problems?|issues?|however|only|some|most|almost|nearly|two|three|four|five|few|remain\w*|left|look (?:at|into)|investigat\w*|todo|blocked|missing|wrong|there before|old|other than|apart from|aside)\b|[❌✗✘🔴⚠]/iu.test(
    text.replace(/’/g, "'").replace(/\b(?:no|zero|0|without|without any) (?:tests? |lint |type )?(?:fail(?:ures?|ed|ing)?|skipped|errors?|problems?|issues?)\b/gi, ''),
  );
