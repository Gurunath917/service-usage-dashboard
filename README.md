# Service Usage Dashboard

A local operations dashboard for exploring API service traffic, errors, and spend. The React interface reads its metrics and usage records from a FastAPI backend, which loads the supplied `service-usage.json` dataset from the project root.

## Features

- Summary cards for request count, error count and rate, and net cost.
- Daily request/error trend and request totals by service.
- Service and date filters that refresh the displayed metrics and charts.
- Data-quality notes for exact duplicates, missing latency, negative costs, date gaps, and possible service-name collisions.
- Expandable data tables that provide text alternatives for the charts.
- API health and data endpoints documented by FastAPI's interactive docs.

## Technology and project structure

- **Backend:** Python, FastAPI, and Uvicorn. `backend/main.py` defines the API routes; `backend/data_processor.py` loads, validates, normalizes, and summarizes the dataset.
- **Frontend:** JavaScript, React, and Vite. `frontend/src/api.js` calls the API; `frontend/src/App.jsx` manages filters and page state; `frontend/src/components/DashboardCharts.jsx` renders Recharts charts.
- **Styling and charts:** Tailwind CSS and Recharts.
- **Backend tests:** Pytest.

The backend and frontend are separate applications. Run them in two CMD windows: the backend serves JSON at `http://127.0.0.1:8000`, and the Vite development server serves the dashboard at `http://127.0.0.1:5173`.

## Dataset and data-quality handling

`service-usage.json` is a JSON array of usage records. Each record contains:

| Field | Meaning |
| --- | --- |
| `date` | Usage date in `YYYY-MM-DD` format |
| `service` | Service name |
| `region` | Deployment region |
| `requests` | Request count, as a non-negative integer |
| `errors` | Error count, as a non-negative integer no greater than requests |
| `p95_ms` | P95 latency in milliseconds; this may be missing or `null` |
| `cost_usd` | Cost in US dollars; a negative value is retained as an adjustment and flagged |

The backend reads the original dataset in place and does not rewrite it. It removes only exact duplicate source records from analytical calculations. Service and region names are trimmed and lowercased for consistent filtering. Non-identical records remain; when different original service spellings map to the same service, date, and region but have different metrics, the API reports a potential collision.

Missing p95 latency remains `null` and is excluded from the average. Negative costs remain included in net cost and are reported as suspicious. Invalid records are counted and excluded from calculations. Date coverage is checked only between the earliest and latest valid dates observed in the dataset; the backend reports missing calendar dates and per-service gaps within that window, without creating artificial dates or records.

## Prerequisites

- Python 3.10 or newer and the Python launcher `py` on Windows.
- Node.js 20.19 or newer, or 22.12 or newer, with npm.
- Git, if you need to clone the repository.
- Windows Command Prompt (CMD).

## Run on Windows

If the repository is available on GitHub, clone it first. This command places it at the path used in the examples below:

```cmd
git clone https://github.com/Gurunath917/service-usage-dashboard.git D:\service-usage-dashboard
```

If you cloned or extracted the project to a different folder, replace `D:\service-usage-dashboard` in the commands below with that folder.

The backend and frontend must run in **separate CMD windows**. Leave both windows open while using the dashboard.

### 1. Install and start the backend

In the first CMD window, create and activate a virtual environment and install the backend packages. Run these setup commands once per checkout:

```cmd
cd /d D:\service-usage-dashboard
py -m venv .venv
.venv\Scripts\activate
python -m pip install -r backend\requirements.txt
```

Then start the API in that same window:

```cmd
cd /d D:\service-usage-dashboard\backend
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

The API base URL is [http://127.0.0.1:8000](http://127.0.0.1:8000). Interactive API documentation is at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs).

### 2. Install and start the frontend

In a second CMD window:

```cmd
cd /d D:\service-usage-dashboard\frontend
npm ci
npm run dev
```

Open the dashboard at [http://127.0.0.1:5173](http://127.0.0.1:5173). The frontend calls the backend at `http://127.0.0.1:8000`.

## Run backend tests

From the project root, with the virtual environment activated:

```cmd
cd /d D:\service-usage-dashboard
.venv\Scripts\activate
python -m pytest backend\tests -q
```

## Build the frontend for production

```cmd
cd /d D:\service-usage-dashboard\frontend
npm run build
```

Vite writes the production build to `frontend\dist\`. The build step creates static frontend files; it does not deploy or publish the application.
