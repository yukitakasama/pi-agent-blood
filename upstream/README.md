# Upstream snapshot: earendil-works/pi

This directory holds a read-only snapshot of the upstream Pi repository used as
the source of truth for the Blood port. Do not edit files inside `upstream/pi/`.

- **Source:** <https://github.com/earendil-works/pi>
- **Revision:** `58ac65df2476a35430267a9d0c77fb9f9cb9a5a4` (`main`, commit date
  2026-12-31 01:26:32 +0000)
- **Package versions:** all workspace packages report `1.12.0`.
- **Exported:** 2026-12-31 with `git archive HEAD` from a depth-1 clone into
  `upstream/pi/`; it contains the tracked working tree only — no `.git`, no
  submodules (upstream has none), 9,308 files (~111 MB including `apps/`).
- **First port baseline:** the existing `pi_ai` module was written against
  commit `6549fef836a13f6e9e8a073761c809616e5dd19a`; at the snapshot revision
  `packages/ai/src/utils/json-parse.ts` is unchanged from that commit.

## Refresh procedure

Replace the entire tree with a new upstream revision, then update the revision
hash in this file, `README.md`, and `PORTING.md`:

```sh
# 1. fetch upstream into a temporary location
rm -rf /tmp/pi-upstream
git clone --depth 1 https://github.com/earendil-works/pi.git /tmp/pi-upstream
# (pin a specific revision with: git -C /tmp/pi-upstream fetch --depth 1 origin <sha>
#  and: git -C /tmp/pi-upstream checkout <sha>)

# 2. record the commit
git -C /tmp/pi-upstream rev-parse HEAD

# 3. replace the snapshot (run from the pi-agent-blood repo root)
rm -rf upstream/pi && mkdir -p upstream/pi
git -C /tmp/pi-upstream archive --format=tar HEAD | tar -x -C upstream/pi
```

The snapshot intentionally has no nested `.git`, so it is tracked as ordinary
files by this repository (not as a submodule). Upstream's own `.gitignore`,
`.gitattributes`, `.github/`, and other tracked files are kept as-is; a dry run
of `git add upstream/pi` confirms no snapshot files are hidden by ignore rules.
