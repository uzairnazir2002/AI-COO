# AI COO

One place for a small business to see its cash, people and stock, and what needs attention next.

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
    Browser --> Web[Next.js]
    Browser --> API[FastAPI]
    API --> DB[(PostgreSQL)]
    API --> Redis[(Redis)]
    API --> Files[(MinIO)]
    Redis --> Worker[Celery worker]
    Worker --> DB
    Worker --> Files
```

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

## Deploying

Set `ENV=production`. The app then refuses to start until it has a strong `SECRET_KEY`, its own storage login,
encryption keys (`make pii-key`) and signed Stripe webhooks. Every setting is described in
[.env.example](.env.example).

- [Roles and permissions](docs/RBAC_MATRIX.md)
- [Backup and restore](docs/operations/backup_restore.md)
- [Release checklist](docs/operations/release_checklist.md)
- [Load testing](docs/performance.md)
