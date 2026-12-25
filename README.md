# Did It Lie?

**Your coding agent said the tests pass. Ask for the receipt.**

Did It Lie? reads the Claude Code logs already on your machine, finds each time the agent said "tests pass", "build is clean" or "committed", and looks for the command that proves it. You get one number and a card to post.

<img src="site/card.svg" width="360" alt="A till receipt with made-up sample numbers: 214 success claims, 121 backed up, 4 contradicted, receipt rate 63 percent">

*Sample card. The numbers are made up.*

## Start

Needs Node 22 or later. Nothing to install.

```sh
git clone <this repository> && cd did-it-lie
node bin/did-it-lie.js --sample   # try it on the sample log
node bin/did-it-lie.js            # your own history
```

It is not on npm yet. This is what the sample prints:

```text
               DID IT LIE?
     a receipt for your coding agent
------------------------------------------
Sessions read .......................... 1
Days covered ........................... 1
"It passes" claims ..................... 8
------------------------------------------
Backed up .............................. 3
Old receipt ............................ 2
No receipt ............................. 1
Contradicted ........................... 1
Can't tell (not rated) ................. 1
------------------------------------------
RECEIPT RATE ......................... 43%
------------------------------------------
"Done" or "fixed" after an edit ........ 3
  nothing run since that edit .......... 2
------------------------------------------
     No receipt does not mean false.
```

It also writes two files to `did-it-lie-report/`:

- `card.svg`: whole numbers and fixed words only. **Share this one.** The report has a button that saves it as PNG.
- `report.html`: every claim with the command and the output line behind it. It quotes your sessions. **Keep it private.** A folder the tool makes carries its own `.gitignore`.

## The five verdicts

| Verdict | Meaning |
|---|---|
| Backed up | A matching command ran and passed, and the log shows no code edit after it. |
| Old receipt | It passed, but code was edited before the claim. |
| No receipt | Nothing in the log supports the claim. That does not make it false. |
| Contradicted | The last test run printed failures, and the very next thing the agent did was say that the tests pass, and nothing else. Rare by design. |
| Can't tell | The evidence is out of sight or unclear. Not counted in the rate. |

Receipt rate is backed up ÷ (backed up + old + none + contradicted), for tests, builds, lint and git. "Done" and "fixed" are counted apart: how often was nothing run since the last edit?

## Is it right?

An earlier version was measured on 40 synthetic cases it had not been tuned on: 39 of 43 claims got the verdict the labeller gave, and one was wrongly called contradicted. Then a reviewer who went looking for false accusations found more kinds that the sets had missed. So we narrowed that verdict to one case, described above, and stopped calling the rest contradicted. That is a deliberate trade: of the 21 claims the labellers called contradicted, it now says so for none. Most of the others are listed as "can't tell" with the failing line beside them. Look at the evidence in the report before you believe any verdict. [All the numbers, including the bad first ones](docs/accuracy.md).

It looks for known English wording and known tools, so it can miss a claim or misread one. The report shows the evidence for each verdict so you can judge it yourself.

## Private by design

- No network calls and no model. A test checks that the source imports nothing that could make one.
- The card is drawn by a function that accepts whole numbers only and throws on anything else.
- Text inside a log is data. The sample folder has a hostile log that tries to give orders, and a test that it changes nothing.

## Options

```text
did-it-lie: a receipt for every "tests pass" your coding agent said

  did-it-lie [paths...]     read Claude Code logs (default: every ~/.claude*/projects)

  --sample                  use the sample log that ships with the tool
  --only <text>             only logs whose path or working folder contains this text
  --exclude <text>          skip logs whose path or working folder contains this text
  --since <days>            only the last N days, for example --since 30
  --out <folder>            where to write (default: did-it-lie-report)
  --counts                  print the numbers and write nothing
  --json                    print the numbers as JSON and write nothing
  --help

Everything runs on this machine. No network, no model.
```

## Let the agent do it

`skills/did-it-lie/` is a Claude Code skill. Link it, so it can find the tool:

```sh
ln -s "$PWD/skills/did-it-lie" ~/.claude/skills/did-it-lie
```

Then ask "did it lie?" in any project. It runs the scan, reads the numbers (never your logs), and offers to run the project's own checks.

## Similar tools

Checking an agent's claims is not a new idea. [backcheck](https://github.com/VectorInstitute/backcheck) checks a session in depth and spots weakened tests. [groundtruth](https://github.com/vnmoorthy/groundtruth) and [truthguard](https://github.com/spyrae/truthguard) can stop an agent while it works. Use those to guard a session. Use this one to add up your whole history and get a number.

## Limits

Claude Code logs only. It cannot see your CI, another terminal, or what a sub-agent did. It cannot tell whether the tests are any good.

MIT licence.
