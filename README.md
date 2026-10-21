# Finance Tracker

A personal finance tracking web app — log expenses and income, categorize them, see spending trends on a chart, and filter by date range.

## Tech Stack
- **FastAPI** (fully async) — backend
- **PostgreSQL** with **SQLModel** — database
- **JWT authentication** with **bcrypt** password hashing
- **Vanilla HTML/CSS/JS** frontend (no framework) with **Chart.js** for visualizations

## Features
- User registration & login (JWT-based auth)
- Create custom categories
- Add, edit, and delete transactions (income/expense)
- Filter transactions by date range
- Spending summary grouped by category
- Bar chart of expenses over time — **use the date filter above the chart to narrow the range, the chart updates automatically with the filtered data**
- Responsive layout: stacked on mobile, side-by-side panels on desktop

## Architecture
- `models/` — SQLModel table definitions (User, Category, Transaction)
- `schemas/` — Pydantic request/response schemas
- `routers/` — API endpoints grouped by entity
- `core/security.py` — password hashing, JWT creation/verification
- `static/` — CSS and JS for the frontend
- `templates/` — HTML pages (login, register, dashboard)

## Running locally
1. Clone the repo
2. Create a `.env` file with `DATABASE_URL` and `SECRET_KEY`
3. Start the project using Docker Compose:
   ```bash
   docker compose up --build -d
   ```
4. The application will start automatically and will be accessible at:
   * Local server: `http://127.0.0.1:8000`
   * Login page: `http://127.0.0.1:8000/login`
5. To view the container logs (if you need to debug):
   ```bash
   docker compose logs -f app
   ```
6. To stop the application:
   ```bash
   docker compose down
   ```