# Glossary

- **Claim**: one sentence in which the agent says something succeeded. Kinds: `tests`, `build`, `lint`, `git`, `fixed`, `done`, `checked`. At most one claim per kind per message. Type checks and compilers (tsc, mypy, cargo check) count as `build`; linters and formatters as `lint`; `git` is a commit or a push.
- **Receipt**: a command and its result, in the same log, that supports a claim. A run in another repository is not a receipt.
- **Backed up** (`backed`): a matching receipt exists, it succeeded, and the log shows no code edit after it.
- **Old receipt** (`stale`): a matching receipt succeeded, but code was edited after it and before the claim.
- **No receipt** (`none`): nothing in the log supports the claim. This is not the same as false.
- **Can't tell** (`unknown`): the evidence is out of sight or ambiguous. The last run failed and nothing shows why the claim was made; a sub-agent, a background job, a piped exit code with no readable summary, runs that disagree, a claim about all tests after a run of only some, a non-zero exit with no failure line, a command the tool does not know since the last edit, a matching run in another folder, a commit that may have run a hook. Left out of the receipt rate.
- **Receipt rate**: backed / (backed + stale + none), over checkable claims only: `tests`, `build`, `lint`, `git`. The terminal and the card leave it out when more than half of those are Can't tell.
- **Unchecked finish**: a `done` or `fixed` claim after a code edit with nothing run since that edit. What the same command runs after the edit counts as run. A command that only looks, such as `git diff` or `ls`, does not. Editing notes is not a code edit. When it is not clear what was edited or whether something was a check, the claim is Can't tell, unless a clear edit before it was not checked either. Counted apart from the receipt rate.
- **Report**: a private local HTML page with excerpts. Never for sharing.
- **Score card**: a picture made from whole numbers only. Made for sharing.
