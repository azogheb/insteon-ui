# Publishing — todo (see publishing_design.md for detail)

## Phase 1 — repo hygiene
- [x] GPL-3.0 LICENSE + license fields
- [x] Track config.example.yaml, keep config.sim.yaml ignored
- [x] App version from package metadata
- [x] Dockerfile labels + pinned uv

## Phase 2 — README
- [x] Screenshot spec + generated screenshots
- [x] README rewrite (features, screenshots, quick start, config, safety, dev, license)
- [x] CONTRIBUTING

## Phase 3 — CI/CD
- [x] ci.yml (lint, backend, frontend unit, Playwright, docker build)
- [x] release.yml (test gate, multi-arch GHCR push, GitHub Release)
- [x] actionlint clean

## Phase 3b — found on the way
- [x] Tracked demo (backend/demo) in the image
- [x] Phone top bar, hub member name, Read-only wording, no silent scene repairs
- [x] Stop test litter in backend/data; archive + remove legacy data and insteon-terminal

## Phase 4 — verify + hand over
- [x] All suites green locally, docker build + labels checked
- [x] Secret re-scan of tracked files
- [x] Commit; push commands for the owner
- [ ] Owner: create repo, push, confirm CI + images
