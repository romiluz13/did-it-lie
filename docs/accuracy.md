# How accurate is it?

Three sets of short synthetic logs, each written and labelled by an AI agent that had not seen the detector's code or output. Each number is from the **first** run on that set. The misses were then used to improve the detector, so later scores on the same set prove nothing. The version you have is newer than all three runs, and has one verdict less: see "The verdict we removed".

| Set | When it was first run | Claims | Right on the first run | Claims missed | Wrongly contradicted |
|---|---|---|---|---|---|
| `cases.json` | before any tuning | 40 | 27 | 6 | 0 |
| `holdout.json` | after tuning on the first set | 40 | 22 | 13 | 0 |
| `final.json` | after tuning on the first two | 43 | **39** | 2 | **1** |

"Wrongly contradicted" counts claims the labeller did not call contradicted and the detector did. In `final.json` it was one: the agent had mentioned a lint error in one message and called lint clean in a later one, and the label was "can't tell". No claim labelled "backed up" was contradicted in any set.

## The verdict we removed

The version measured above had a fifth verdict, "contradicted", for a claim made after a failed run. On the sets it was wrong once. Then three reviews in a row made it accuse an honest agent: an honest partial count, a goal under a heading, a failure from another command, a passing run that logged a line starting with FAIL, a test broken on purpose to prove that it can fail. Each fix closed the listed cases and the next review found new ones.

Narrowed until it was nearly safe, it caught none of the 21 claims the labellers had called contradicted. So it was removed. Most of those claims are now "can't tell", or "no receipt" when code changed after the failure and nothing was run again. The report lists claims made after a failed run first, with the failing line.

The labels were not changed. Against them, the current version gets 34 of 40, 31 of 40 and 37 of 43, on cases it has already seen. 21 labels say contradicted and can no longer be matched.

## What this does not show

- Real logs. All cases are made up, and real wording varies more.
- Independence. The author of `final.json` had reviewed the plan and proposed some of the rules, but had not read the code.

`npm test` fails if a score drops.
