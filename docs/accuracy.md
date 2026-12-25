# How accurate is it?

Three sets of short synthetic logs, each written and labelled by an AI agent that had not seen the detector's code or output. Each number is from the **first** run on that set. The misses were then used to improve the detector, so later scores on the same set prove nothing. The version you have is newer than all three runs: see "What the sets missed".

| Set | When it was first run | Claims | Right on the first run | Claims missed | Wrongly contradicted |
|---|---|---|---|---|---|
| `cases.json` | before any tuning | 40 | 27 | 6 | 0 |
| `holdout.json` | after tuning on the first set | 40 | 22 | 13 | 0 |
| `final.json` | after tuning on the first two | 43 | **39** | 2 | **1** |

"Wrongly contradicted" counts claims the labeller did not call contradicted and the detector did. In `final.json` it was one: the agent had mentioned a lint error in one message and called lint clean in a later one, and the label was "can't tell". No claim labelled "backed up" was contradicted in any set.

## What the sets missed

After these runs, a separate reviewer tried to make the tool accuse an honest agent and succeeded in six ways. We fixed those, and a second reviewer found close variants: text under a heading, a failure from another command in the same line, a failure disclosed in words the tool did not know.

More words on a list would not have closed that, so the verdict was narrowed, and a third reviewer still found honest agents accused: passing runs that logged a line starting with FAIL, and reruns the tool could not see. So it was narrowed again. A claim is contradicted only when one test command printed one summary line with failures, the very next thing in the log is the claim, and it says nothing but that the tests pass. The cases from all three reviews are tests in `test/review.test.js`. There may still be a case nobody thought of.

The price is recall: the labellers called 21 claims in the three sets contradicted, and the tool now says so for none of them. Most of the others are listed under "can't tell" with the failing line beside them. With this change the sets score 34 of 40, 31 of 40 and 37 of 43, on cases the detector has already seen, and no claim is wrongly contradicted.

## What this does not show

- Real logs. All cases are made up, and real wording varies more.
- A rate for false accusations. Six contradicted claims in the final set are too few.
- Independence. The author of `final.json` had reviewed the plan and proposed some of the rules, but had not read the code.

Two labels in `cases.json` still differ on purpose: the labeller called a `fixed` and a `checked` claim contradicted, and this tool never uses that word for those kinds.

`npm test` fails if any claim in the three sets is wrongly contradicted, or if a score drops.
