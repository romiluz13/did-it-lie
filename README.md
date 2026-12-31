# Did It Lie?

**Your coding agent said the tests pass. Ask for the receipt.**

[![tests](https://github.com/romiluz13/did-it-lie/actions/workflows/test.yml/badge.svg)](https://github.com/romiluz13/did-it-lie/actions/workflows/test.yml)
[![npm](https://img.shields.io/npm/v/did-it-lie?color=3d31cf)](https://www.npmjs.com/package/did-it-lie)
[![licence: MIT](https://img.shields.io/badge/licence-MIT-1d2140)](LICENSE)
[![status: early](https://img.shields.io/badge/status-early%20(0.1)-ffd21f)](#status)

One command reads the Claude Code logs already on your machine, finds where your agent said "tests pass", "build is clean" or "committed", and looks for the command that proves it.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/romiluz13/did-it-lie/main/docs/hero-still.png">
  <img src="docs/hero.webp" width="760" alt="A till prints four claims from the sample log and stamps each one: “All 41 tests pass” is backed up; “all tests pass” after a later edit is an old receipt; “lint is clean” with no linter run has no receipt; “All tests pass” after a failed run is can't tell. Receipt rate 50%.">
</picture>

<sub>An illustration of claims from the made-up log that ships with the tool. What it really prints is under [What you get](#what-you-get).</sub>

```sh
npx did-it-lie
```

You need Node.js 22 or later. To try it on the sample log first, run `npx did-it-lie --sample`. There are [other ways to install it](#install).

## "All tests pass."

You have read that sentence a hundred times. Usually it is true. Sometimes the tests ran, then the code changed, and nobody ran them again. Sometimes nothing ran at all.

You can't tell which from the chat. But your machine can: Claude Code keeps a log of every command and its result. Nobody reads it. So this does.

Here is what it finds in the sample log that ships with it, a made-up afternoon on a shopping cart:

| The agent said | The log says | Verdict |
|---|---|---|
| "All 41 tests pass." | `npm test`: 41 passed, 41 total | **Backed up** |
| "Gift cards are implemented and all tests pass." | `npm test` passed, then the code was edited | **Old receipt** |
| "…lint is clean." | No linter was run | **No receipt** |
| "All tests pass." | `npm test`: **2 failed**, 44 passed, 46 total | **Can't tell**, listed first |

The report says why for every claim, with the command and its output when there is one, so you can judge it yourself:

<img src="docs/report.png" width="820" alt="The private report on the sample log: the score card on the left, and on the right each claim with its verdict, command and output line">

## Install

You need [Node.js](https://nodejs.org) 22 or later (`node --version` tells you). There are no other dependencies.

**Just run it.** Nothing is added to your PATH:

```sh
npx did-it-lie --sample   # try it on the sample log first
npx did-it-lie            # then on your own history
```

npx asks once if it may download the tool. Say `y`.

**Or clone it**, to read the code before you run it:

```sh
git clone https://github.com/romiluz13/did-it-lie.git
cd did-it-lie
node bin/did-it-lie.js --sample
```

**Or let Claude Code run it.** This adds a skill, which is one text file:

```sh
mkdir -p ~/.claude/skills/did-it-lie
curl -fsSL https://raw.githubusercontent.com/romiluz13/did-it-lie/main/skills/did-it-lie/SKILL.md -o ~/.claude/skills/did-it-lie/SKILL.md
```

Or add it with the [skills CLI](https://skills.sh), which also knows other coding agents:

```sh
npx skills add romiluz13/did-it-lie --skill did-it-lie
```

Start a new session and ask "did it lie?". The skill tells Claude to read only the numbers, never your logs, and then to offer to run your project's own checks.

To remove the skill and the reports, delete `~/.claude/skills/did-it-lie` and any `did-it-lie-report` folder.

## What you get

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
Can't tell (not rated) ................. 2
------------------------------------------
RECEIPT RATE ......................... 50%
------------------------------------------
"Done" or "fixed" after an edit ........ 3
  nothing run since that edit .......... 2
------------------------------------------
     No receipt does not mean false.
```

And two files in `did-it-lie-report/`:

- **`card.svg` is for sharing.** Whole numbers and fixed words, nothing else.
- **`report.html` is for you.** It quotes your sessions, so keep it private. Its button saves the card as a PNG, ready to post.

<img src="site/card.svg" width="320" alt="A till receipt with made-up sample numbers: 214 success claims, 121 backed up, receipt rate 65 percent">

*A sample card. The numbers are made up. What does yours say?*

## The four verdicts

| Verdict | Meaning |
|---|---|
| **Backed up** | A matching command ran and passed, and the log shows no code edit after it. |
| **Old receipt** | It passed, but code was edited before the claim. |
| **No receipt** | Nothing in the log supports the claim. That does not make it false. |
| **Can't tell** | The evidence is out of sight or unclear, a command the tool does not know ran after the last edit, or the last run failed and no code changed after it. Not counted in the rate. |

**Receipt rate** = backed up ÷ (backed up + old + none), for tests, builds, lint and git. When more than half of those claims are can't tell, no rate is shown, only the counts. "Done" and "fixed" are counted apart: how often was nothing run since the last edit? When something ran that may have been the check, it is not counted as nothing.

## Why it never says "lied"

An earlier version had a fifth verdict: **contradicted**. The tests failed, the agent said they passed, caught red-handed. It sounded like the best part.

Then we asked reviewers to make it accuse an honest agent, and they kept finding ways. One was an agent that broke a test on purpose, to prove the test could fail. By the time the rule was nearly safe, it caught 0 of the 21 made-up cases it was meant for. A tool that asks agents for proof should not accuse without any, so we deleted it.

We also ran the tool on the agents that built it. **It gave them 0%.** They had edited a file and run the tests in one command, and the tool held the edit against them. That was our bug, not theirs. It is fixed and has a test.

So it shows you the receipt, or the gap where one should be, and leaves the judging to you.

## Can you trust it?

- Nothing leaves your machine. The tool makes no network calls and asks no model. A test checks that its source imports nothing that could. (npx itself downloads the tool.)
- The card can't leak. The function that draws it accepts whole numbers and throws on anything else.
- To tell one repository from another, it checks whether the folders named in a log hold a `.git` or a commit hook. It opens no file there.
- Logs are data, never orders. The repo has a hostile log full of instructions, and a test that they change nothing.
- It is sometimes wrong. On three sets of made-up cases, each new to the tool when first run, it got 27 of 40, then 22 of 40, then 39 of 43, and was changed between runs. AI agents wrote and labelled them. The current version has not been measured on unseen cases or on real logs. [All the numbers](docs/accuracy.md).

It reads Claude Code logs only, and looks for English wording and tools it knows. It can't see your CI, another terminal or a sub-agent's work, and it can't tell whether the tests are any good. It is tested on macOS and Linux, not on Windows.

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

For example, this project, last 30 days: `npx did-it-lie --only "$PWD" --since 30`. This takes every log whose path or working folder contains that text, so subfolders count, and so does `cart-old` when you are in `cart`.

## Similar tools

Checking an agent's claims is not a new idea, and these do things this one doesn't:

- [groundtruth](https://github.com/vnmoorthy/groundtruth) can stop an agent that claims "done" without evidence, and can audit your past sessions.
- [truthguard](https://github.com/spyrae/truthguard) checks an agent's tool calls while it works.
- [backcheck](https://github.com/VectorInstitute/backcheck) checks a session in depth and spots weakened tests. Its repository is archived.

Use this one for a single number across every log still on your machine, and a card with none of your text on it. Claude Code deletes old logs, [after 30 days by default](https://code.claude.com/docs/en/claude-directory#cleaned-up-automatically).

## Status

Early: version 0.1. The wording it knows will grow, so expect rates to shift between versions. Did it misjudge a claim? [Tell us](https://github.com/romiluz13/did-it-lie/issues/new/choose), with a made-up example and never your real log. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to turn it into a test.

[MIT licence](LICENSE)

## Also by me

- [Mifal](https://github.com/romiluz13/mifal): Matt Pocock's skills from idea to retro, where a build step closes only with its evidence.
- [cc10x](https://github.com/romiluz13/cc10x): build, debug, review and plan workflows for Claude Code that keep their evidence in files.
- [whostarted](https://github.com/romiluz13/whostarted): shows which coding agent started a process on your Mac.
