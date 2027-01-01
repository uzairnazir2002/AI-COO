# GitHub checks

Every pull request runs these, and all must pass before merging:

| Job | What it checks |
| --- | --- |
| `backend` | All server tests, with a real PostgreSQL and Redis |
| `frontend` | Code rules and the website build |
| `migration-safety` | Database changes can be applied, undone and applied again |
| `playwright-e2e-smoke` | Every browser test against the full app in Docker, including accessibility (WCAG 2.2 AA) and live updates |
| `playwright-cookie-csrf` | Sign-in with cookies, and protection against forged requests |
| `playwright-visual` | Pages look the same as the saved pictures, in light and dark |
| `precommit` | Python style (`ruff.toml`) |
| `secret-hygiene` | No secrets in the example settings |

## Checks that need an outside account

These run only when switched on with a repository variable or from "Run workflow".

| Job | Variable | Secrets |
| --- | --- | --- |
| `plaid-epic-a` | `CI_E2E_PLAID_LANE=1` | `PLAID_CLIENT_ID`, `PLAID_SECRET` |
| `ai-live-mode` | `CI_AI_LIVE_MODE_LANE=1` | `AI_OPENAI_API_KEY` |
| `stripe-epic-b` | `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (any value) | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` |

## Updating the saved pictures

The pictures in `frontend/e2e/__screenshots__` come from the GitHub computer, because letters look slightly different on
Windows. After a change on purpose, download the `playwright-visual-report` file of the failed run and replace the old
pictures with the new ones.
