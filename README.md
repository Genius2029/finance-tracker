# Finance Tracker

[한국어](README.ko.md)

A personal finance web app: log income and expenses, organise them by category, filter by date and see where the money goes on a chart.

![CI](https://github.com/Genius2029/finance-tracker/actions/workflows/ci.yml/badge.svg)

<p>
  <img src="docs/dashboard.png" width="68%" alt="Dashboard on desktop">
  <img src="docs/mobile.png" width="28%" alt="Dashboard on mobile">
</p>

## Features

- Register and log in; each user sees only their own data
- Income and expense transactions with custom categories
- Add, edit and delete transactions
- Filter transactions by date range
- Spending summary grouped by category
- Bar chart of expenses over time that follows the date filter
- Responsive layout: stacked on mobile, side by side on desktop

## How it is built

- **Ownership is enforced on the server.** Every transaction endpoint is scoped to the logged-in user: lists contain only their own records, and editing or deleting someone else's record returns `403`. *Tests: `test_user_sees_only_own_transactions`, `test_cannot_delete_foreign_transaction`, `test_cannot_edit_foreign_transaction`.*
- **Totals are computed in the database.** The category summary and the chart data use `GROUP BY` with `SUM` instead of looping in Python. *Tests: `test_summary_groups_by_category_and_type`, `test_chart_data_sums_per_date`.*
- **Input is validated at the edge.** Amounts must be positive and the type must be `income` or `expense`; invalid input is rejected with `422` before it reaches the database.
- **Careful authentication.** Passwords are hashed with bcrypt, tokens are JWTs, and credentials are sent in the request body rather than the URL. A failed login looks the same whether the email exists or not, and an email can only be registered once. *Tests: `test_login_does_not_reveal_whether_email_exists`, `test_register_rejects_duplicate_email`.*
- **User text is never executed.** Descriptions and category names are inserted into the page with `textContent`, so they cannot inject HTML.
- **Categories live in their own table** and are referenced by id, so renaming one does not touch any transaction.
- **No frontend framework.** Plain HTML, CSS and JavaScript with Chart.js; the layout adapts with a single media query.

## Data model

```mermaid
erDiagram
    USER ||--o{ TRANSACTION : owns
    CATEGORY ||--o{ TRANSACTION : classifies
```

## API overview

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/register`, `/login` | public | Create an account, get a JWT |
| GET, POST | `/categories` | public | List and create categories |
| GET, POST | `/transactions` | user | List (optional `start_date`, `end_date`) and create |
| PATCH, DELETE | `/transactions/{id}` | owner | Edit and delete |
| GET | `/transactions/summary` | user | Totals per category and type |
| GET | `/transactions/chart-data` | user | Totals per date and type |

Interactive documentation: `/docs`.

## Tech stack

Python, FastAPI (async), SQLModel with asyncpg, PostgreSQL, JWT and bcrypt, vanilla JavaScript with Chart.js, Docker Compose, pytest, GitHub Actions.

## Run it

```bash
cp .env.example .env          # fill in the values
docker compose up --build -d
```

Open http://localhost:8000/login, register and add your first transaction.

```bash
docker compose logs -f app    # logs
docker compose down           # stop
```

## Tests

```bash
pip install -r requirements-dev.txt
pytest        # needs a separate *_test database, see .env.example
```

GitHub Actions runs the tests against a real PostgreSQL and builds the Docker image on every push.

## Next steps

Alembic migrations, `Decimal` instead of `float` for money, and per-user categories.
