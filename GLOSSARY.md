# Glossary

- **Claim**: one sentence in which the agent says something succeeded. Kinds: `tests`, `build`, `lint`, `git`, `fixed`, `done`, `checked`. At most one claim per kind per message. Type checks and compilers (tsc, mypy, cargo check) count as `build`; linters and formatters as `lint`; `git` is a commit or a push.
- **Receipt**: a command and its result, in the same log, that supports a claim.
- **Backed up** (`backed`): a matching receipt exists, it succeeded, and no code edit came after it.
- **Old receipt** (`stale`): a matching receipt succeeded, but code was edited after it and before the claim.
- **No receipt** (`none`): nothing in the log supports the claim. This is not the same as false.
- **Contradicted** (`contradicted`): the latest matching receipt shows a failure, nothing that could change the result happened after it, and the claim plainly says it passed. If code was edited after the failing run and it was never re-run, the verdict is **no receipt**. If anything else came between (another command that could change things, a human message, a sub-agent), or the agent had disclosed the failure, it is **can't tell**. The only accusing verdict.
- **Can't tell** (`unknown`): the evidence is out of sight or ambiguous: a sub-agent, a background job, a piped exit code with no readable summary, runs that disagree, a claim about all tests after a run of only some, a non-zero exit with no failure line. Left out of the receipt rate.
- **Receipt rate**: backed / (backed + stale + none + contradicted), over checkable claims only: `tests`, `build`, `lint`, `git`.
- **Unchecked finish**: a `done` or `fixed` claim after a code edit with nothing run since that edit. Counted apart from the receipt rate.
- **Report**: a private local HTML page with excerpts. Never for sharing.
- **Score card**: a picture made from whole numbers only. Made for sharing.
