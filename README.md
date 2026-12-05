# E-Commerce Customer & Logistics Intelligence System

Full-stack Business Intelligence & Machine Learning web application for customer behavioral segmentation and logistics risk analysis based on the `ecommerce_logistics.csv` dataset.

## Tech Stack
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, Recharts (or Chart.js), Lucide Icons
- **Backend:** FastAPI, Python, Scikit-learn, Pandas, NumPy, Joblib
- **Data & Model Artifacts:** Trained offline in Jupyter Notebook (`notebook.ipynb`) and serialized into `/backend/artifacts/`

## Domain & Analytical Findings (From Notebook)
1. **Data Cleaning Rules:**
   - Raw dataset: 25,000 rows, 26 columns.
   - Drop rows violating any rule (450 rows / 1.80% removed -> 24,550 clean unique customers):
     - `customer_age > 100`
     - `package_weight_kg < 0`
     - `actual_delivery_days < 0`
     - `shipping_distance_km > 100000`
     - `item_price_usd > 10000`
     - `abs(total_order_value_usd - (item_price_usd * quantity)) > 1`
2. **Legacy Segmentation Audit:**
   - Legacy `customer_segment` (Standard 69.3%, Premium 20.6%, VIP 10.1%) is deterministic/rule-based (90.6% explained solely by `discount_applied_percent` and `shipping_method`; Decision Tree depth-4 accuracy = 97.08%), not behavioral.
   - Leak/proxy features dropped before clustering: `discount_applied_percent`, `shipping_method`, `estimated_delivery_days` (r = -0.49 with discount), `customer_age`, `warehouse_location`, `weather_conditions_at_dispatch`, `payment_method`, `delivery_status`.
3. **Final Model Selection: K-Means (OHE) vs K-Prototypes:**
   - **Winner:** **K-Means with One-Hot Encoding** (`init='k-means++'`, `n_init=50`, `random_state=42`).
   - Outperforms K-Prototypes (`gamma=2.0`, `init='random'`) on Gower Silhouette (peak **0.19** vs **0.17** at $k=5$) and stability (Subsample ARI **0.97–0.99** vs **0.41–0.69**).
   - Adjusted Rand Index (ARI) vs legacy segment = **0.00** (confirms genuine behavioral/logistics segmentation).
4. **Preprocessing Pipeline (15 Behavioral Features):**
   - **Numeric (11):** `item_price_usd`, `quantity`, `total_order_value_usd`, `return_rate`, `fraud_rate`, `customer_review_score`, `actual_delivery_days`, `delivery_delay_days`, `shipping_distance_km`, `package_weight_kg`, `account_age_months`.
   - **Log Transform (`np.log1p`):** `item_price_usd`, `total_order_value_usd`, `shipping_distance_km`, `package_weight_kg`.
   - **Scaler:** `RobustScaler()` on all 11 numeric features.
   - **Categorical (4):** `payment_status`, `carrier_type`, `location_type`, `product_category` -> `OneHotEncoder(handle_unknown='ignore', sparse_output=False)`.
   - Total encoded matrix shape: `(24550, 24)`.
5. **Cluster Profiles (Default $k=4$, Surrogate Decision Tree Accuracy = 90.3%):**
   - **Cluster 0 (37.97% — Budget & Smooth Everyday Shoppers):** Low item price (~\$69.38), low weight (2.65 kg), fast delivery (delay 0.40 days), high review (4.69), dominant in `Clothing` & `Toys` (Urban/Suburban).
   - **Cluster 1 (11.52% — Bulk Grocery Buyers):** High quantity (avg 6.18 items), low unit price (~\$26.97), heavy package (11.19 kg), fast delivery (delay 0.76 days), dominant in `Groceries` (6.63x lift).
   - **Cluster 2 (30.44% — High-Value Electronics & Home Buyers):** High item price (~\$719.75), high order value (~\$1,150.24), heavy package (14.43 kg), elevated fraud rate (0.08), dominant in `Electronics` & `Home`.
   - **Cluster 3 (20.07% — At-Risk Rural & Delayed Orders):** High delivery delay (3.94 days, actual 6.92 days), lowest review score (3.27), highest return rate (0.27), concentrated in `Rural` locations (2.56x lift).

## Directory Structure
```text
├── README.md
├── notebook.ipynb
├── backend/
│   ├── main.py
│   ├── schemas.py
│   ├── train_export.py        # Script to export artifacts & summary JSON from dataset
│   ├── requirements.txt
│   └── artifacts/
│       ├── kmeans_model.joblib
│       ├── surrogate_tree.joblib
│       ├── scaler.joblib
│       ├── encoder.joblib
│       └── dashboard_summary.json
└── frontend/
    ├── src/
    │   ├── app/
    │   │   ├── page.tsx               # Executive & Model Comparison Overview
    │   │   ├── segments/page.tsx      # Cluster Personas & Decision Rules
    │   │   └── simulator/page.tsx     # Single & Batch CSV Order Inference
    │   ├── components/
    │   └── lib/api.ts
    └── package.json
```

## Optional Supabase/PostgreSQL

The API keeps working with the local clustered data when `DATABASE_URL` is empty. To use
Supabase/PostgreSQL for paginated segment data and prediction history:

1. Configure Supabase Auth email/password sign-up and confirmation settings.
2. Copy `frontend/.env.example.local` to `frontend/.env.local` and set
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Copy `backend/.env.example` to `backend/.env`; set `SUPABASE_URL` for JWT
   checks and `DATABASE_URL` to the Supabase PostgreSQL connection.
4. Run the migration from the repository root:
   `backend\venv\Scripts\python.exe -m alembic upgrade head`
5. Run the clustered-data seed:
   `backend\venv\Scripts\python.exe -m backend.scripts.seed_supabase`
   Do not also execute `backend/db/schema.sql` when using Alembic. If choosing
   the SQL schema in the Supabase SQL Editor instead, apply it instead of the
   migration and run the seeder normally.
6. Enable public email/password sign-up in Supabase Auth settings. If a **Before
   User Created** hook is configured for `public.check_signup_allowlist`, disable
   or remove it in the Supabase Dashboard, otherwise it will continue rejecting
   emails that are not in the old allowlist. Email confirmation remains controlled
   by Supabase Auth settings and may be required before users can sign in.
7. The migration creates `public.profiles` linked to `auth.users`, a signup

   trigger that copies `display_name` metadata, timestamps (`created_at`,
   `updated_at`, optional `deleted_at`) and RLS policies. Email/password remain
   managed only by Supabase Auth. Public dashboard routes stay open, while
   prediction and prediction history require a valid user token.
9. Start FastAPI and the frontend. `GET /api/clusters/data` reads PostgreSQL;
   `POST /api/clusters/predict` writes user-owned entries to `prediction_logs`;
   `GET /api/clusters/predictions?limit=20` returns that user's history.

If `DATABASE_URL` is set but the database is unavailable, data/history endpoints
return `503`; inference still uses the local model and prediction logging is best effort.
If `DATABASE_URL` is empty, data continues to come from
`backend/artifacts/ecommerce_logistics_clustered.csv`, and prediction history is
disabled. Authentication still requires Supabase Auth configuration for inference.