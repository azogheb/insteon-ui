# Dependency updates — todo (see dependencies_design.md for detail)

## v0.4.1 — security + in-range updates
- [x] Backend: uv lock --upgrade
- [x] Frontend: npm update within ranges
- [x] Audits re-run (npm, pip-audit)
- [x] Full suites + docker build green
- [ ] Bump 0.4.1, merge, tag, push (tag alone)
- [ ] Release workflow publishes image + GitHub Release

## Next — major upgrades
- [ ] vite 8 + vitest 5 + plugin-vue 6 + @quasar/vite-plugin 2
- [ ] pinia 4
- [ ] vue-router 5
- [ ] @quasar/extras 2
- [ ] Playwright 1.66
