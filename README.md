# E-Commerce Customer & Logistics Intelligence System

Full-stack Business Intelligence and Machine Learning application for behavioral customer segmentation and logistics risk analysis. The backend exposes the trained clustering artifacts through FastAPI, while the Next.js admin hub visualizes KPIs, cluster personas, paginated segment data, and single/batch prediction results.

- **Dataset:** `backend/ecommerce_logistics.csv` (25,000 raw transaction rows, 26 columns)
- **Model scope:** 24,550 cleaned, customer-aggregated rows
- **Final model:** `ManualKPrototypes(k=5)` with 15 features (11 numeric, 4 categorical)
- **Business KPIs:** 7 (`KPI-01` through `KPI-07`)
- **Optional persistence/auth:** Supabase PostgreSQL + Supabase Auth

## Tech Stack

| Layer | Stack |
| --- | --- |
| Backend API | Python 3.12, FastAPI 0.165, Uvicorn, Pandas 3.1, NumPy 2.5, SQLAlchemy 2.1, psycopg 3.3, PyJWT 2.15 |
| Frontend | Next.js 16.4.6 (App Router), React 19.3, TypeScript 5, Tailwind CSS 4.3, Recharts 3.11, Lucide |
| ML / evaluation | Manual K-Means and K-Prototypes implementations, scikit-learn, `kmodes`, `gower` (dev/training dependencies) |
| Persistence (optional) | Supabase PostgreSQL, Alembic migrations |
| Auth (optional) | Supabase Auth JWT verification (JWKS/RS256/ES256, legacy HS256 fallback) |
| CI/CD | GitHub Actions: `.github/workflows/backend-ci.yml`, `.github/workflows/frontend-ci.yml` |
| Deployment | Two separate Vercel projects: Backend API and Frontend Admin Hub |

## Data Preparation and Methodology

1. **Cleaning rules** (`backend/validate_manual_clustering.py`): drop any transaction that violates one of the following. The surviving rows are aggregated by `customer_id`, producing 24,550 clean unique customers.
   - `customer_age > 100`
   - `package_weight_kg < 0`
   - `actual_delivery_days < 0`
   - `shipping_distance_km > 100000`
   - `item_price_usd > 10000`
   - `abs(total_order_value_usd - (item_price_usd * quantity)) > 1`
2. **Customer aggregation:**
   - Sum: `total_order_value_usd`, `quantity`
   - Mean: `item_price_usd`, `return_rate`, `fraud_rate`, `delivery_delay_days`, `shipping_distance_km`, `package_weight_kg`, `actual_delivery_days`, `customer_review_score`
   - First: `account_age_months`, `location_type`
   - Mode: `product_category`, `payment_status`, `carrier_type`
3. **Legacy segment audit:** the old `customer_segment` label is used only as an external reference. The final model is independent of it: ARI against the old segment is `-0.00023457759610991246` and NMI is `0.00041604149201368015` (effectively zero agreement).
4. **Leak/proxy columns are not model features:** `discount_applied_percent`, `shipping_method`, `estimated_delivery_days`, `customer_age`, `warehouse_location`, `weather_conditions_at_dispatch`, `payment_method`, and `delivery_status`.
5. **Preprocessing:**
   - `np.log1p` on `item_price_usd`, `total_order_value_usd`, `shipping_distance_km`, `package_weight_kg`.
   - Robust scaling on all 11 numeric features.
   - Stringified categorical features are kept natively for K-Prototypes; K-Means uses one-hot encoding only as a benchmark.
   - Final mixed matrix shape: `(24550, 15)`; categorical indices: `11, 12, 13, 14`.

## Final Model and Artifacts

The model is exported by `backend/export_manual_artifacts.py` and loaded once at API startup by `backend/services/artifact_store.py`.

- **Final model:** `ManualKPrototypes`, `k=5`, `gamma=2.0`, `init="random"`, `n_init=5`, `max_iter=100`, `random_state=42`
- **Objective:** `cost = 136785.72181991965`
- **Gower silhouette:** `0.17249268293380737`
- **Cluster size range:** `17.1079%` to `30.1385%`
- **ARI vs old segment:** `-0.00023457759610991246`
- **NMI vs old segment:** `0.00041604149201368015`
- **Artifact verification:** the serialized pickle scores a 10-row sample and reproduces the exported labels exactly (`predictions_match_exported_labels = true`).

### Artifacts in `backend/artifacts/`

| File | Purpose |
| --- | --- |
| `clustering_model.pkl` | Pickled model bundle: model, feature schema, scaler, encoder, `cat_idx`, cluster names |
| `cluster_summary.json` | Evaluation, KPI, feature schema, cluster profiles, distribution, artifact validation |
| `ecommerce_logistics_clustered.csv` | 24,550 customer-level rows with `cluster_label` and `cluster_name` |
| `manual_validation/` | Manual-vs-library validation with `kp_n_init=1` |
| `manual_validation_ninit5_full/` | Manual-vs-library validation with `kp_n_init=5` (used by the exporter) |

Do not edit the artifacts by hand. Regenerate them with the exporter (see [Regenerate the Artifacts](#regenerate-the-artifacts)).

### Feature Schema (15 Features)

- **Numeric (11):** `item_price_usd`, `quantity`, `total_order_value_usd`, `return_rate`, `fraud_rate`, `customer_review_score`, `actual_delivery_days`, `delivery_delay_days`, `shipping_distance_km`, `package_weight_kg`, `account_age_months`
- **Categorical (4):** `payment_status`, `carrier_type`, `location_type`, `product_category`
- **Log-transformed (4):** `item_price_usd`, `total_order_value_usd`, `shipping_distance_km`, `package_weight_kg`

## Model Evaluation

The number of clusters is selected with this rule from `cluster_summary.json`:

> `k >= 3`, minimum cluster percentage `>= 5.0%`, maximize Gower silhouette on the fixed evaluation sample within `ManualKPrototypes`; fall back to the lowest objective if no Gower matrix is supplied. K-Prototypes is the intended final model because it preserves categorical structure natively; K-Means is only a benchmark.

| Candidate | Gower silhouette | Objective | Min cluster % | Max cluster % | ARI vs old segment | NMI vs old segment |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `ManualKPrototypes(k=3)` | 0.1507795751 | cost 157192.0968 | 22.8024 | 47.9796 | -0.0052442441 | 0.0005109003 |
| `ManualKPrototypes(k=5)` | **0.1724926829** | **cost 136785.7218** | **17.1079** | **30.1385** | **-0.0002345776** | **0.0004160415** |
| `ManualKMeans(k=3)` | 0.1550343335 | inertia 123814.5703 | 22.0367 | 47.8045 | -0.0057882858 | 0.0006556987 |
| `ManualKMeans(k=5)` | 0.1906365156 | inertia 109804.8271 | 11.6456 | 36.4684 | -0.0001852944 | 0.0005033456 |

**Be explicit about the trade-off:** the K-Means benchmark has a higher Gower silhouette (`0.1906` vs `0.1725`) and much higher seed stability (mean pairwise ARI `0.99981` vs `0.60350`). It is still not the exported model because the selection scope is intentionally restricted to `ManualKPrototypes`; one-hot encoding changes the categorical semantics, whereas K-Prototypes models numeric and categorical distances natively. Treat K-Means as a sanity benchmark, not as the production model.

**Manual-vs-library parity (k=5):** `ari_kmeans_lib_vs_manual = 1.0`, `ari_kproto_lib_vs_manual = 1.0`, Gower gaps `0.0`, cost gap `7.45e-13%`, inertia gap `3.80e-06%`. The manual implementations reproduce the library references and are not a separate approximation.

**Multi-seed stability (seeds `42`, `7`, `123`, pairwise ARI):**

| Model | Mean ARI | Min ARI |
| --- | ---: | ---: |
| `ManualKPrototypes(k=5)` | 0.6034994427 | 0.5729058155 |
| `ManualKMeans(k=5)` | 0.9998098425 | 0.9997147608 |

## Cluster Profiles

| Cluster | Name | Size | Share | Dominant signal | GMV | AOV | OTDR | Return rate | Fraud rate | Discount mean |
| --- | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `C0` | Budget Everyday Shoppers | 7,399 | 30.1385% | Category: Clothing 72.58% (2.46x) | $1,553,498.98 | $209.96 | 81.0380% | 17.3942% | 0.1622% | 5.5118% |
| `C1` | Bulk Home Essentials Buyers | 4,200 | 17.1079% | Category: Home 94.83% (4.62x) | $2,148,458.18 | $511.54 | 72.8810% | 7.9524% | 0.5476% | 5.5275% |
| `C2` | Frequent Grocery Shoppers | 4,363 | 17.7719% | Category: Groceries 69.95% (4.69x) | $664,994.60 | $152.42 | 68.0724% | 8.3429% | 0.1604% | 5.6725% |
| `C3` | At-Risk Rural Returns | 4,374 | 17.8167% | Location: Rural 57.86% (2.93x) | $1,675,298.14 | $383.01 | 0.7316% | 28.3036% | 1.2803% | 5.0307% |
| `C4` | Premium Electronics Buyers | 4,214 | 17.1650% | Category: Electronics 95.30% (4.75x) | $7,094,847.03 | $1,683.64 | 64.2857% | 8.9938% | 15.5672% | 5.5545% |

Key behavioral signals (from `numeric_zscore_vs_overall`):

- **C0:** low item price (`z=-0.485`), low package weight (`z=-0.697`), fast delivery (`z=-0.477`), high review score (`z=+0.436`).
- **C1:** heavy packages (`z=+1.410`), low quantity (`z=-0.441`), fast delivery (`z=-0.342`), high review score (`z=+0.315`).
- **C2:** high quantity (`z=+1.071`), low item price (`z=-0.570`), low order value (`z=-0.522`), fast delivery (`z=-0.235`).
- **C3:** late delivery (`z=+1.530`), long actual delivery (`z=+1.478`), lowest review score (`z=-1.433`), high return rate (`z=+0.385`).
- **C4:** high item price (`z=+1.738`), high order value (`z=+1.565`), elevated fraud rate (`z=+0.724`), low quantity (`z=-0.630`).

The full 11-feature z-score and categorical distribution for every cluster is in `backend/artifacts/cluster_summary.json` under `clusters`.

## Business KPIs

KPI values are computed at transaction level in percent units where applicable. Overall values from the current artifact:

| KPI | Definition | Overall value |
| --- | --- | ---: |
| `KPI-01` GMV | Total order value and average order value | $13,137,096.93 total; $535.12 AOV |
| `KPI-02` MOV | Median order value with IQR | $254.62 median; $109.35 Q1; $587.59 Q3 |
| `KPI-03` Discount rate | Mean/median `discount_applied_percent` | 5.4647% mean; 5.0% median |
| `KPI-04` OTDR | On-time delivery rate (`delivery_status = On Time`) | 60.1548% |
| `KPI-05` Average delay | Mean/median `delivery_delay_days` | 1.2047 days mean; 0.9 days median |
| `KPI-06` Return rate | Share of returned products | 14.6721% |
| `KPI-07` Fraud rate | Fraud flag rate and payment failure rate | 3.0713% fraud; 5.3320% payment failure |

`KPI-03` per cluster: `C0=5.5118%`, `C1=5.5275%`, `C2=5.6725%`, `C3=5.0307%`, `C4=5.5545%`.

## Project Structure

```text
.
├── README.md
├── SPEC.md
├── alembic.ini                         # Run Alembic from the repository root
├── .github/workflows/
│   ├── backend-ci.yml                  # Byte-compile, import check, pickle alias check, Vercel deploy
│   └── frontend-ci.yml                 # npm ci, lint, tsc --noEmit, Vercel deploy
├── backend/
│   ├── main.py                         # FastAPI app, lifespan, CORS, routers
│   ├── auth.py                         # Supabase JWT verification
│   ├── config.py                       # Feature schema, artifact paths, DB/Auth settings
│   ├── schemas.py                      # Pydantic request/response models
│   ├── ml_models.py                    # Stable pickle import surface
│   ├── export_manual_artifacts.py      # Fit/select/export clustering_model.pkl, CSV, summary
│   ├── validate_manual_clustering.py   # Manual vs library validation
│   ├── train_export.py                 # Earlier export helper
│   ├── requirements.txt                # API runtime dependencies
│   ├── requirements-dev.txt            # Training, validation, migration tooling
│   ├── vercel.json                     # @vercel/python build with included artifacts
│   ├── core/
│   │   ├── clustering.py               # ManualKMeans, ManualKPrototypes
│   │   └── preprocessing.py            # ManualRobustScaler, ManualOneHotEncoder
│   ├── db/
│   │   ├── connection.py               # Optional PostgreSQL pool
│   │   ├── models.py                   # ClusteredSegment, PredictionLog
│   │   └── schema.sql                  # Legacy reference snapshot; use Alembic
│   ├── migrations/
│   │   ├── env.py
│   │   └── versions/20261204_0001_initial.py
│   ├── repositories/                   # segments.py, predictions.py
│   ├── routers/                        # health.py, clusters.py, legacy.py
│   ├── scripts/seed_supabase.py        # Idempotent clustered_segments seed
│   ├── services/                       # artifact_store, cluster_data, feature_pipeline, prediction
│   └── artifacts/
│       ├── clustering_model.pkl
│       ├── cluster_summary.json
│       ├── ecommerce_logistics_clustered.csv
│       ├── manual_validation/
│       └── manual_validation_ninit5_full/
└── frontend/
    ├── src/app/
    │   ├── page.tsx                    # Executive overview, KPIs, model evaluation
    │   ├── clusters/page.tsx           # Paginated cluster data explorer
    │   ├── segments/page.tsx           # Legacy route, redirects to /clusters
    │   ├── simulator/page.tsx          # Single/batch CSV inference and history
    │   └── login/page.tsx              # Supabase email/password sign-in
    ├── src/components/                 # UI, charts, auth provider, sidebar
    ├── src/lib/                        # api.ts, supabase.ts, types.ts, hooks
    ├── package.json
    └── next.config.ts
```

## Local Development

### Prerequisites

- Python 3.12
- Node.js 20+
- Optional: PostgreSQL/Supabase project for DB-backed data and prediction history

### Backend

From the repository root:

```powershell
python -m venv backend\venv
backend\venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
backend\venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
```

From `backend/`, the equivalent is:

```powershell
venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

Useful URLs:

- Health: `http://localhost:8000/api/health`
- OpenAPI docs: `http://localhost:8000/docs`

### Frontend

```powershell
cd frontend
npm install
Copy-Item .env.example.local .env.local
npm run dev
```

Open `http://localhost:3000`. The API base URL defaults to `http://localhost:8000` when `NEXT_PUBLIC_API_URL` is not set.

### Regenerate the Artifacts

Run from the repository root after changing data, features, or clustering logic:

```powershell
backend\venv\Scripts\python.exe -m backend.export_manual_artifacts
```

This rebuilds the fixed Gower evaluation sample, runs model selection, refits the selected model, writes `backend/artifacts/clustering_model.pkl`, `backend/artifacts/ecommerce_logistics_clustered.csv`, and `backend/artifacts/cluster_summary.json`, then verifies the pickle predictions against the exported labels.

### Reproduce the Validation Report

```powershell
backend\venv\Scripts\python.exe -m backend.validate_manual_clustering --ks 3,5 --kp-n-init 5 --out-dir backend/artifacts/manual_validation_ninit5_full
```

The backend has no standalone pytest suite. CI byte-compiles the sources, verifies `import main`, and verifies the Vercel-style `backend.ml_models` pickle import alias.

### Frontend Checks

From `frontend/`:

```powershell
npm run lint
npx tsc --noEmit
npm run build
```

CI runs `npm ci`, `npm run lint`, and `npx tsc --noEmit`.

## Environment Variables

### Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env`. Shell/container values take precedence over `.env` (`load_dotenv(..., override=False)`).

| Variable | Required | Purpose |
| --- | --- | --- |
| `FEATURE_SET` | No (default `15`) | Feature schema key; only `15` is defined |
| `FRONTEND_ORIGINS` | No | Comma-separated deployed frontend origins; local origins are always allowed |
| `FRONTEND_ORIGIN_REGEX` | No | Extra CORS origin regex; defaults to `https://.*\.vercel\.app` |
| `DATABASE_URL` | No | PostgreSQL/Supabase connection; empty keeps the CSV-backed path |
| `DATABASE_POOL_MIN` / `DATABASE_POOL_MAX` | No | Connection pool bounds |
| `DATABASE_CONNECT_TIMEOUT` | No | Connection timeout in seconds |
| `SUPABASE_URL` | For auth | Supabase project URL; enables JWKS verification at `<url>/auth/v1/.well-known/jwks.json` |
| `SUPABASE_JWT_AUDIENCE` | No (default `authenticated`) | Expected JWT audience |
| `SUPABASE_JWT_ISSUER` | No | Defaults to `<SUPABASE_URL>/auth/v1` |
| `SUPABASE_JWT_SECRET` | No | Legacy HS256 fallback only; prefer JWKS |

### Frontend (`frontend/.env.local`)

Copy `frontend/.env.example.local` to `frontend/.env.local`.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | FastAPI base URL, no trailing slash |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon/publishable key |

Never put `DATABASE_URL`, the Supabase `service_role` key, or `SUPABASE_JWT_SECRET` in frontend environment variables. Only the anon key belongs in the browser.

## Optional Supabase PostgreSQL and Auth

The API works without a database: summary and segment data load from the local artifacts, while prediction history is disabled. Prediction endpoints still require Supabase Auth configuration.

1. Create a Supabase project and note the project URL, anon key, and PostgreSQL connection string.
2. Configure Supabase Auth email/password sign-up and confirmation behavior for the frontend origin.
3. Set `DATABASE_URL` and `SUPABASE_URL` in `backend/.env`. Use the session pooler/direct connection (port `5432`) when possible. The connection factory sets `prepare_threshold=None` (prepared statements disabled), which is required for Supabase's transaction pooler on port `6543` and harmless on direct/session-pooler connections.
4. Run the Alembic migration from the repository root:

   ```powershell
   backend\venv\Scripts\python.exe -m alembic upgrade head
   ```

5. Seed `clustered_segments` from the exported clustered CSV:

   ```powershell
   backend\venv\Scripts\python.exe -m backend.scripts.seed_supabase
   ```

6. Start the backend and frontend. `GET /api/clusters/data` then reads PostgreSQL; `POST /api/clusters/predict` writes user-owned rows to `prediction_logs`; `GET /api/clusters/predictions?limit=20` returns that user's history.

**Alembic is the supported schema path.** The migration creates `public.clustered_segments` and `public.prediction_logs`, adds `prediction_logs.user_id`, and creates the FK to `auth.users` when the Supabase auth schema exists. `backend/db/schema.sql` is a legacy reference snapshot that predates `user_id`; do not apply it instead of Alembic, or prediction history/user scoping will not work.

Operational fallback behavior:

- `DATABASE_URL` empty: data comes from `backend/artifacts/ecommerce_logistics_clustered.csv`; prediction history is disabled.
- `DATABASE_URL` set but unreachable: data/history endpoints return `503`; inference still runs locally and prediction logging is best effort.
- Auth not configured (`SUPABASE_URL` and `SUPABASE_JWT_SECRET` both empty): predict/history endpoints return `503`.
- Missing access token or invalid/expired token: predict/history endpoints return `401`.
- Missing artifacts: `/api/health` returns `503`, but the API process still starts so the frontend can show a useful error.

## API Reference

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | No | Artifact/model health and row counts |
| `GET` | `/api/clusters/summary` | No | Complete `cluster_summary.json` payload |
| `GET` | `/api/clusters/data` | No | Paginated segment data; filters: `page`, `limit`, `cluster_label`, `product_category`, `carrier_type`, `location_type` |
| `POST` | `/api/clusters/predict` | Yes | Single-customer prediction from the 15 required features |
| `POST` | `/api/clusters/predict/batch` | Yes | Multipart CSV batch prediction; every row is logged for the authenticated user |
| `GET` | `/api/clusters/predictions` | Yes | Current user's prediction history; `limit` defaults to 20, max 100 |
| `GET` | `/api/summary` | No | Legacy alias for the summary (hidden from OpenAPI) |
| `POST` | `/api/predict` | Yes | Legacy single prediction shape (hidden from OpenAPI) |
| `POST` | `/api/predict-batch` | Yes | Legacy CSV batch prediction shape (hidden from OpenAPI) |

`GET /api/clusters/data` falls back to the local CSV when no database is configured. If a database is configured but unavailable, it returns `503` instead of silently mixing data sources.

## Cloud Deployment: Vercel + Supabase

Deploy the backend and frontend as **two separate Vercel projects** from the same repository.

### 1. Backend API project (Vercel)

- **Root Directory:** `backend`
- **Framework Preset:** Other
- **Build:** `backend/vercel.json` uses `@vercel/python` with `main.py`, includes `artifacts/clustering_model.pkl`, `artifacts/cluster_summary.json`, and `artifacts/ecommerce_logistics_clustered.csv`, and excludes the raw training CSV and validation folders.
- **Runtime environment variables:** `FEATURE_SET=15`, `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_JWT_AUDIENCE` (optional `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_SECRET`), `FRONTEND_ORIGINS` (the deployed frontend URL).
- **Pickle imports:** the bundle references `backend.ml_models.*`; `backend/services/artifact_store.py` registers the `backend.ml_models` alias when the project is deployed with `backend/` as the root.

### 2. Frontend Admin Hub project (Vercel)

- **Root Directory:** `frontend`
- **Runtime environment variables:** `NEXT_PUBLIC_API_URL` (the backend Vercel URL), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- Add the frontend production URL to Supabase Auth's Site URL and redirect allowlist.

### 3. GitHub Actions secrets

| Secret | Used by |
| --- | --- |
| `VERCEL_TOKEN` | Both deploy jobs |
| `VERCEL_ORG_ID` | Both deploy jobs |
| `VERCEL_BACKEND_PROJECT_ID` | Backend deploy job |
| `VERCEL_FRONTEND_PROJECT_ID` | Frontend deploy job |
| `DATABASE_URL` | Backend deploy job (runs `alembic upgrade head` before deployment) |

The backend workflow runs the migration from the repository root (where `alembic.ini` lives), then builds and deploys with the Vercel CLI. The frontend workflow runs lint and type-check before building and deploying. Both workflows trigger only on `main` pushes and pull requests that touch their respective paths.

## Reproducibility Notes

- `backend/artifacts/cluster_summary.json` is the source of truth for evaluation metrics, KPI values, feature schema, and cluster profiles. Read it instead of re-deriving numbers in reports.
- Keep the feature order/schema and preprocessing objects compatible between `export_manual_artifacts.py`, `config.py`, and `clustering_model.pkl`; changing one without re-exporting the others will break inference or produce silent mismatches.
- The final model intentionally favors native categorical handling over the highest scalar silhouette. If the business requirement changes to maximize Gower silhouette or seed stability only, re-run model selection with `model_types=("ManualKMeans", "ManualKPrototypes")` and update the artifact contract accordingly.
