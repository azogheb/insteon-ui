# Contributing

Thanks for helping! A few things keep this project reliable on real hardware.

## Before you start
- **Bugs:** open an issue with what you did, what you expected and what happened. For anything
  involving the hub, attach the relevant lines of `data/logs/hub-audit.log`, which records every
  hub operation and every byte sent and received. Mask the hub's IP if you want to, but there
  are no credentials in it.
- **Features:** larger changes start as a short design note. See the `docs/*_design.md` files:
  the goal, the approach and why, the decisions (including the rejected options) and how to
  verify it. The matching `*_todo.md` is one-line checkboxes only.

## Working on the code
```bash
cd backend && uv sync && uv run pytest && uv run ruff check .
cd frontend && npm ci && npm test && npx playwright install chromium && npm run test:e2e
```
- `backend/insteon_ui/protocol/` and `devices/` carry a **100% coverage gate**. New code there
  comes with tests.
- Behaviour that touches the hub is tested against the **simulated hub**
  (`transport/simhub.py`). When real hardware does something surprising, teach the simulator to
  do the same, so the test fails first, then fix the code.
- UI changes come with a Playwright test in `frontend/e2e/`. If they change what the README
  shows, regenerate the screenshots:
  `SCREENSHOTS=1 npx playwright test readme-shots --project=chromium`.
- Never commit a real `config.yaml` or anything from `data/`. Hub credentials live there.

## Pull requests
CI must be green: lint, backend tests, Vitest, Playwright and the Docker build. Keep PRs
focused; one feature or fix each.

By contributing you agree that your contribution is licensed under the
[GPL-3.0-or-later](LICENSE).
