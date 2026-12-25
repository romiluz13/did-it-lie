# How accurate is it?

Three sets of short synthetic logs, each written and labelled by an AI agent that had not seen the detector's code or output. Each number is from the **first** run on that set. The misses were then used to improve the detector, so later scores on the same set prove nothing.

| Set | When it was first run | Claims | Right on the first run | Claims missed | Wrongly contradicted |
|---|---|---|---|---|---|
| `cases.json` | before any tuning | 40 | 27 | 6 | 0 |
| `holdout.json` | after tuning on the first set | 40 | 22 | 13 | 0 |
| `final.json` | after tuning on the first two | 43 | **39** | 2 | **1** |

"Wrongly contradicted" counts claims the labeller did not call contradicted and the detector did. In `final.json` it was one: the agent had mentioned a lint error in one message and called lint clean in a later one, and the label was "can't tell". No claim labelled "backed up" was contradicted in any set. That case is now a test.

## What the sets missed

After these runs, a separate reviewer tried to make the tool accuse an honest agent and succeeded in six ways: an honest partial count ("41 of 44 tests pass"), a goal or a bullet under "Acceptance criteria", a failure that belonged to another command or tool, a stray log line above a clean summary, a write the tool ignored between the failure and the claim, and a failure the agent had disclosed in words the tool did not know. All six are fixed and are tests in `test/review.test.js`. They show that a good score on these sets is not proof of no false accusations.

## What this does not show

- Real logs. All cases are made up, and real wording varies more.
- A rate for false accusations. Six contradicted claims in the final set are too few.
- Independence. The author of `final.json` had reviewed the plan and proposed some of the rules, but had not read the code.

Two labels in `cases.json` still differ on purpose: the labeller called a `fixed` and a `checked` claim contradicted, and this tool never uses that word for those kinds.

`npm test` fails if any claim in the three sets is wrongly contradicted, or if a score drops.
