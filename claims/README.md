# Module claims

One file per claimed module, so two people do not port the same upstream file.
A claim has two parts:

1. **An open GitHub issue** with the `claim` label, titled `claim: <pkg>/<module>`
   (benchmarks: `claim: bench <pkg>/<module>`, `Kind: benchmark`). This is the
   live source of truth: `gh issue list --state open --label claim` shows every
   module currently being worked on, merged or not.
2. **A claim file** in this directory, `claims/<pkg>-<module>.md` (benchmark:
   `claims/<pkg>-<module>-bench.md`), added in the task workspace/change. It
   lands on `main` with the work PR and records who claimed what.

Before starting work, check both. Do not start a module whose claim issue is
open. A claim is released when its work merges into the main workspace (the PR
body says `Closes #<issue>`) or when the owner closes the issue as abandoned.
The claim rules are in `docs/workflow.md`; the tool-first steps an agent runs
are in `prompts/port-module.md` and `docs/blood-anything.md`.

## File format

Copy `claims/TEMPLATE.md` to `claims/<pkg>-<module>.md` (for example
`claims/ai-streaming-json-parser.md`; benchmark:
`claims/ai-streaming-json-parser-bench.md`) and fill in every field:

| Field | Meaning |
|---|---|
| `kind` | `port` or `benchmark` |
| `module` | upstream path(s) under `upstream/pi/` |
| `blood` | target path(s) under `packages/` |
| `owner` | GitHub handle or agent session |
| `branch` | branch or JJ bookmark the work happens on |
| `issue` | the claim issue number |
| `date` | claim date (UTC, `YYYY-MM-DD`) |

Modules merged before this process existed (`json-parse`) do not get retroactive
claim files.
