# AI COO

[![CI](https://github.com/uzairnazir2002/AI-COO/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/uzairnazir2002/AI-COO/actions/workflows/ci.yml)

One place for a small business to see its cash, people and stock, and what needs attention next.

![A walk through the demo: today's numbers, a problem found, a question answered from real records, and the months ahead](docs/images/demo.webp)

**[Watch the video](docs/images/demo.mp4)** or [run it yourself](#run-it) and press **Try the live demo**.

AI COO is a multi-tenant web app. Each organization gets its own data, members and roles.

> **Status:** in active development. Forecasts are simple averages of past months. Not yet recommended for managing
> real money.

## What it does

| Area | Features |
| --- | --- |
| Money | Transactions, CSV import, budgets, cash runway, forecasts, bank and Stripe connections |
| People | Employees, attendance, leave, payroll with payslips, HR policies and announcements |
| Stock | Items, movements, purchase orders and stock-out risk |
| Attention | Alerts, weekly PDF reports, notifications, and an AI assistant that answers from real data, shows its sources and asks before it changes anything |
| Demo | One click opens a private made-up business that deletes itself after a day ([how it works](docs/operations/demo.md)) |
| Control | Owner, editor, manager and viewer roles, MFA, audit log, encrypted personal data |

| Today | Ask in your own words |
| --- | --- |
| ![The Today page with cash, problems and a chart](docs/images/today.webp) | ![An answer with its sources](docs/images/assistant.webp) |
| **Months ahead** | **Dark mode, on a phone** |
| ![The forecast page with two charts](docs/images/forecast.webp) | ![The Today page on a phone in dark mode](docs/images/phone.webp) |

## Run it

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) and nothing else.

```bash
git clone https://github.com/uzairnazir2002/AI-COO.git
cd AI-COO
cp .env.example .env
docker compose up --build
```

Open <http://localhost:3000> and press **Try the live demo**. You get your own copy of a made-up cleaning company with a
year of history, and no account is needed. Or create an account to start empty.

Emails are not sent in development. To confirm a new account, open
`http://localhost:8000/api/v1/auth/dev/confirmation-token?email=YOUR_EMAIL`, copy the token, and on the
confirmation page paste it under "I have a long code from a link".

**Port already in use?** Change the ports at the top of `.env`, then run the last command again.

## How it works

```mermaid
flowchart LR
    Browser --> Web[Website<br/>Next.js]
    Browser --> API[API<br/>FastAPI]
    API --> DB[(PostgreSQL)]
    API -->|limits, live updates| Redis[(Redis)]
    DB -->|saved tasks| Worker[Background worker<br/>Celery]
    Redis --> Worker
    Worker -->|reports| Files[(File storage<br/>MinIO)]
    Worker --> Mail[Email]
    API -->|only the facts needed| AI[AI service<br/>Gemini, then Groq]
    API & Worker <--> Outside[Banks and Stripe]
```

Three choices worth knowing:

- **Every number can explain itself.** Money is calculated in the database, never by the AI. Each figure shows its formula
  and the records behind it.
- **The AI can't invent figures.** It reads real records through fixed, permission-checked tools. Numbers in its answer are
  compared with those records, and it asks before it changes anything.
- **Background work isn't lost.** A task is saved together with the change that caused it, then retried until it succeeds or
  is set aside for a person to check.

| Folder | Contents |
| --- | --- |
| `frontend/` | Next.js, React and Tailwind website, plus Playwright tests |
| `backend/app/api` | HTTP routes and permission checks |
| `backend/app/domain` | Business rules, database access and models |
| `backend/app/jobs` | Background work such as reports and alerts |
| `backend/migrations` | Database changes |
| `docs/` | Guides and the [full reference](docs/reference.md) |

## Develop and test

You need Python 3.12 or newer and Node 20.

```bash
# Backend
cd backend
python -m venv ../.venv
../.venv/Scripts/activate        # macOS and Linux: source ../.venv/bin/activate
pip install -r requirements-dev.lock
pytest app/tests -q

# Website
cd frontend
npm ci
npm run check
```

Package versions are locked. After changing `backend/pyproject.toml`, run `make lock`
(needs [uv](https://docs.astral.sh/uv/)).

## How it is checked

Every pull request must pass these on GitHub ([details](docs/operations/ci_env_gated_lanes.md)):

- Server tests against a real PostgreSQL and Redis
- Browser tests of the full app, including sign-in, the demo, payroll and leave
- Accessibility rules (WCAG 2.2 AA) on 20 pages, in light and dark
- Saved pictures of the main pages, to catch design mistakes
- Database changes applied, undone and applied again

## Deploying

Set `ENV=production`. The app then refuses to start until it has a strong `SECRET_KEY`, its own storage login,
encryption keys (`make pii-key`) and signed Stripe webhooks. Every setting is described in
[.env.example](.env.example).

- [Roles and permissions](docs/RBAC_MATRIX.md)
- [Backup and restore](docs/operations/backup_restore.md)
- [Release checklist](docs/operations/release_checklist.md)
- [Load testing](docs/performance.md)
