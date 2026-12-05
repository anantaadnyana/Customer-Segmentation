# SPEC.md — Sistem Analitik Business Intelligence & Segmentasi Pelanggan E-Commerce (K-Prototypes)

Dokumen ini adalah spesifikasi teknis lengkap (*single source of truth*) untuk membangun ulang dan menyinkronkan sistem **Segmentasi Ulang Pelanggan E-Commerce** agar 100% selaras dengan metodologi, temuan empiris, dan rancangan arsitektur pada **Laporan Final Project**.

---

## 1. Gambaran Umum Arsitektur & Tech Stack

Sistem dibangun dalam arsitektur *monorepo* terpisah antara **Backend Data Science & API** dan **Frontend Web Terintegrasi (Single-Role Unified Interface)**:

* **Backend & Data Science (`backend/`):**
  * Bahasa: Python 3.10+
  * Library ML & Data: `pandas`, `numpy`, `scikit-learn`, `kmodes` (`KPrototypes`), `gower`, `joblib`
  * Web Framework: `FastAPI`, `uvicorn`, `pydantic`, `python-multipart`
  * Artefak Model Utama: `backend/artifacts/kprototype_model_pack.pkl` & `backend/artifacts/dashboard_summary.json`
* **Frontend (`src/`):**
  * Framework: Next.js (App Router), React, TypeScript
  * Styling & Visualisasi: Tailwind CSS, Recharts / Lucide Icons
  * Fitur Utama: Modul Dashboard Business Intelligence (OLAP & Diagnostik Segmen Lama) + Modul Inferensi & Simulasi Pelanggan Baru (Single & Batch CSV).

---

## 2. Kamus Data & Aturan Pembersihan (*Data Cleaning*)

### 2.1 Struktur Dataset Mentah
* **Sumber:** `ecommerce_logistics.csv` (25.000 baris $\times$ 26 kolom).
* **Daftar Kolom Wajib:** `customer_id`, `customer_age`, `account_age_months`, `customer_segment`, `location_type`, `order_id`, `product_category`, `item_price_usd`, `quantity`, `total_order_value_usd`, `discount_applied_percent`, `payment_method`, `payment_status`, `warehouse_location`, `shipping_distance_km`, `package_weight_kg`, `shipping_method`, `weather_conditions_on_dispatch` (atau `weather_conditions_at_dispatch`), `carrier_type`, `estimated_delivery_days`, `actual_delivery_days`, `delivery_delay_days`, `delivery_status`, `customer_review_score`, `product_returned`, `fraud_flag`.

### 2.2 Aturan Validasi & Eliminasi Anomali (Wajib Menghasilkan 24.550 Baris Bersih)
Baris transaksi mentah **wajib dihapus** jika melanggar salah satu kondisi domain berikut (total tereliminasi: 450 baris / 1,8%, menyisakan **24.550 baris bersih**):
1. **Missing Value / Duplikat:** Terdapat nilai `NaN` pada kolom wajib atau duplikasi `order_id`.
2. **Usia Pelanggan Tidak Valid:** `customer_age > 100` atau `customer_age < 18`.
3. **Berat Paket Tidak Valid:** `package_weight_kg <= 0` (batas wajar: $0,10 \text{ kg} \le \text{weight} \le 40,00 \text{ kg}$).
4. **Durasi Pengiriman Tidak Valid:** `actual_delivery_days <= 0` (batas wajar: $1 \le \text{days} \le 13$).
5. **Jarak Pengiriman Ekstrem:** `shipping_distance_km > 5000` atau `shipping_distance_km <= 0` (batas wajar: $5,00 \text{ km} \le \text{distance} \le 3.500,00 \text{ km}$).
6. **Harga Satuan Ekstrem:** `item_price_usd > 5000` atau `item_price_usd <= 0` (batas wajar: $\$5,00 \le \text{price} \le \$1.999,61$).
7. **Inkonsistensi Kalkulasi Matematis:** $| \text{total\_order\_value\_usd} - (\text{item\_price\_usd} \times \text{quantity}) | > 1.0$.

---

## 3. Rekayasa Fitur & Pipeline Prapemrosesan (*Data Preparation*)

### 3.1 Seleksi Fitur (15 Fitur Perilaku Murni)
Dari 26 kolom awal, **11 kolom dibuang** untuk mencegah *data leakage* dan *noise*:
* **Dibuang karena Data Leakage (3 fitur):** `discount_applied_percent`, `shipping_method`, `estimated_delivery_days` (karena berkorelasi buatan $r = -0,49$ akibat *hardcoded VIP rule*).
* **Dibuang karena Noise (4 fitur):** `customer_age`, `payment_method`, `warehouse_location`, `weather_conditions_on_dispatch`.
* **Dibuang karena ID / Label / Outcome (4 fitur):** `customer_id`, `order_id`, `customer_segment` (disimpan terpisah hanya untuk audit ARI/NMI), `delivery_status`.

### 3.2 Pembagian Fitur untuk Model K-Prototypes (9 Numerik + 6 Kategorikal)
Berbeda dengan K-Means yang memakai One-Hot Encoding, **K-Prototypes menggunakan 15 fitur asli tanpa OHE**:
* **9 Fitur Numerik (`NUMERIC_FEATURES`):**
  1. `item_price_usd`
  2. `quantity`
  3. `total_order_value_usd`
  4. `customer_review_score`
  5. `actual_delivery_days`
  6. `delivery_delay_days`
  7. `shipping_distance_km`
  8. `package_weight_kg`
  9. `account_age_months`
* **6 Fitur Kategorikal (`CATEGORICAL_FEATURES`):**
  1. `return_flag` (hasil pemetaan dari `product_returned`: nilai `1`/`True`/`"Yes"` $\rightarrow$ `"Yes"`, selainnya $\rightarrow$ `"No"`)
  2. `fraud_flag` (hasil pemetaan dari `fraud_flag`: nilai `1`/`True`/`"Yes"` $\rightarrow$ `"Yes"`, selainnya $\rightarrow$ `"No"`)
  3. `payment_status` (`"Success"`, `"Failed"`)
  4. `carrier_type` (`"Internal_Fleet"`, `"Third_Party_Ground"`, `"Third_Party_Air"`)
  5. `location_type` (`"Urban"`, `"Suburban"`, `"Rural"`)
  6. `product_category` (`"Clothing"`, `"Home"`, `"Electronics"`, `"Toys"`, `"Groceries"`)

### 3.3 Transformasi Matematis
1. **Skewness Correction (`LOG_FEATURES`):** Terapkan transformasi $\ln(1 + x)$ (`np.log1p(np.maximum(x, 0))`) pada 4 fitur *right-skewed*:
   * `item_price_usd`
   * `total_order_value_usd`
   * `shipping_distance_km`
   * `package_weight_kg`
2. **Scaling Numerik (`RobustScaler`):** Terapkan `RobustScaler()` hanya pada ke-9 `NUMERIC_FEATURES` menggunakan rumus:
   $$x' = \frac{x - Q_2(x)}{Q_3(x) - Q_1(x)}$$
3. **Konversi Matriks Campuran:** Gabungkan array numerik hasil scaling (indeks kolom `0..8`) dan array string kategorikal (indeks kolom `9..14`) menjadi matriks objek NumPy berdimensi `(N, 15)` dengan indeks kategorikal `CAT_INDICES = [9, 10, 11, 12, 13, 14]`.

---

## 4. Arsitektur Data OLAP (*Star Schema*) & KPI Bisnis

Untuk mendukung filtering dinamis pada Dashboard BI, data bersih (24.550 baris) yang telah dilabeli `new_cluster_segment` dimodelkan ke dalam **Star Schema**:

1. **`Fact_Orders`:** `order_id`, `customer_id`, `total_order_value_usd`, `item_price_usd`, `quantity`, `discount_applied_percent`, `shipping_distance_km`, `package_weight_kg`, `estimated_delivery_days`, `actual_delivery_days`, `delivery_delay_days`, `customer_review_score`, `is_returned` (0/1), `is_fraud` (0/1).
2. **`Dim_Customer`:** `customer_id`, `customer_age`, `account_age_months`, `location_type`, `customer_segment` (segmen historis: Standard/Premium/VIP), `new_cluster_segment` (ID klaster 0/1/2), `persona_name`.
3. **`Dim_Product`:** `product_category`.
4. **`Dim_Logistics`:** `warehouse_location`, `shipping_method`, `carrier_type`, `weather_conditions_on_dispatch`, `delivery_status`.
5. **`Dim_Payment`:** `payment_method`, `payment_status`.

### Definisi Matematis 5 KPI Utama Dashboard:
* **Total Revenue:** $\sum \text{total\_order\_value\_usd}$
* **Average Order Value (AOV):** $\frac{\sum \text{total\_order\_value\_usd}}{N}$
* **Return Rate (%):** $\frac{\sum \text{is\_returned}}{N} \times 100$
* **Fraud Rate (%):** $\frac{\sum \text{is\_fraud}}{N} \times 100$
* **Average Delivery Delay (Hari):** $\frac{\sum \text{delivery\_delay\_days}}{N}$

---

## 5. Spesifikasi Detail Fungsi Backend (`backend/`)

Implementasikan modul backend secara modular dalam struktur berikut:
* `backend/pipeline.py` — Fungsi prapemrosesan, Star Schema builder, evaluasi Gower, dan pelatihan model.
* `backend/train_export.py` — Script CLI untuk menjalankan seluruh eksperimen dan mengekspor artefak.
* `backend/schemas.py` — Validasi skema request/response Pydantic.
* `backend/main.py` — Server FastAPI untuk Dashboard BI dan inferensi real-time/batch.

### 5.1 Spesifikasi Manual Fungsi di `backend/pipeline.py`

#### 1. `clean_and_validate_data(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]`
* **Tujuan:** Membersihkan dataset mentah sesuai 7 aturan kualitas data pada Bagian 2.2.
* **Logika Internal:**
  * Salin dataframe dan hitung `expected_total = item_price_usd * quantity`.
  * Buat mask boolean untuk masing-masing pelanggaran: usia (`< 18` atau `> 100`), berat (`<= 0`), durasi aktual (`<= 0`), jarak (`<= 0` atau `> 5000`), harga (`<= 0` atau `> 5000`), dan selisih total pesanan (`abs(total_order_value_usd - expected_total) > 1.0`).
  * Hitung jumlah pelanggaran per kategori untuk laporan audit kualitas data.
  * Filter baris valid dan pastikan jumlah baris akhir adalah `24550` (untuk dataset standar).
* **Return:** Tuple `(clean_df, quality_report_dict)`.

#### 2. `aggregate_to_customer_level(clean_df: pd.DataFrame) -> pd.DataFrame`
* **Tujuan:** Mengagregasi transaksi ke level unik `customer_id` dan menstandarkan flag biner/kategorikal.
* **Logika Internal:**
  * Konversi `product_returned` dan `fraud_flag` menjadi kolom numerik `is_returned` (`0`/`1`) dan `is_fraud` (`0`/`1`).
  * Lakukan `.groupby("customer_id", sort=False)` dengan agregasi: `mean` untuk harga/skor/durasi/jarak/berat/rate, `sum` untuk `quantity` dan `total_order_value_usd`, `first` untuk `account_age_months`, dan `mode` (modus pertama) untuk fitur kategorikal serta `customer_segment` (segmen lama) dan `discount_applied_percent` (hanya disimpan sebagai kolom referensi audit).
  * Tambahkan kolom kategorikal eksplisit `return_flag` (`"Yes"` jika `is_returned >= 0.5` else `"No"`) dan `fraud_flag` (`"Yes"` jika `is_fraud >= 0.5` else `"No"`).
* **Return:** `customer_df` (24.550 baris unik).

#### 3. `preprocess_mixed_features(df: pd.DataFrame, scaler: RobustScaler | None = None, fit: bool = True) -> tuple[np.ndarray, RobustScaler]`
* **Tujuan:** Menyiapkan matriks data campuran `(N, 15)` untuk pelatihan maupun inferensi K-Prototypes.
* **Logika Internal:**
  * Ambil salinan `df[NUMERIC_FEATURES]`. Terapkan `np.log1p(np.maximum(col, 0))` pada keempat kolom di `LOG_FEATURES`.
  * Jika `fit=True`: inisialisasi `scaler = RobustScaler()` dan jalankan `num_scaled = scaler.fit_transform(num_df)`. Jika `fit=False`: jalankan `num_scaled = scaler.transform(num_df)`.
  * Ambil salinan `df[CATEGORICAL_FEATURES]`, pastikan tipe string bersih (`"Yes"`/`"No"` untuk `return_flag` dan `fraud_flag`), konversi ke `cat_array = cat_df.astype(str).to_numpy(dtype=object)`.
  * Gabungkan secara horizontal: `mixed_matrix = np.hstack([num_scaled.astype(object), cat_array])`.
* **Return:** Tuple `(mixed_matrix, scaler)`.

#### 4. `compute_gower_silhouette(customer_df: pd.DataFrame, labels: np.ndarray, sample_size: int = 3000, random_state: int = 42) -> float`
* **Tujuan:** Menghitung metrik evaluasi objektif *Precomputed Silhouette Score* berbasis *Gower's Distance* pada ruang data campuran.
* **Logika Internal:**
  * Ambil sampel acak sebanyak `min(sample_size, len(customer_df))` baris menggunakan `np.random.RandomState(random_state)`.
  * Siapkan subset dataframe berisi 9 fitur numerik + 6 fitur kategorikal (pastikan tipe data numerik `float64` dan kategorikal `str`).
  * Definisikan `cat_features = [False]*9 + [True]*6`.
  * Hitung matriks jarak simetris `dist_matrix = gower.gower_matrix(sub_df, cat_features=cat_features)`.
  * Hitung dan kembalikan `float(silhouette_score(dist_matrix, labels[idx], metric="precomputed"))`.

#### 5. `train_and_evaluate_kprototypes(customer_df: pd.DataFrame, mixed_matrix: np.ndarray, scaler: RobustScaler) -> dict`
* **Tujuan:** Melatih model utama **K-Prototypes ($K=3$)**, melakukan uji stabilitas multi-seed, dan mengaudit independensi dari segmen lama.
* **Logika Internal:**
  * **Model Utama ($K=3$):** Latih `KPrototypes(n_clusters=3, init="Cao", n_init=5, random_state=42)` dengan `categorical=CAT_INDICES`. Dapatkan `labels = model.fit_predict(mixed_matrix, categorical=CAT_INDICES)`.
  * **Uji Stabilitas Multi-Seed (3 Seed: `42, 100, 2026`):** Latih model pada masing-masing seed dan hitung pasangan *Adjusted Rand Index* (`adjusted_rand_score`) antar-seed untuk mendapatkan `mean_ari` dan `min_ari`.
  * **Uji Independensi Segmen Lama & Audit Leakage:**
    * Hitung `ari_vs_legacy = adjusted_rand_score(customer_df["customer_segment"], labels)` (target: `< 0.20`).
    * Hitung `nmi_vs_legacy = normalized_mutual_info_score(customer_df["customer_segment"], labels)`.
    * Hitung rata-rata `discount_applied_percent` per klaster baru untuk memverifikasi tidak ada kebocoran aturan diskon historis ($\approx 2\%, 10\%, 20\%$).
  * **Komparasi Baseline K-Means ($K=3$):** Latih `KMeans(n_clusters=3, init="k-means++", n_init=10, random_state=42)` pada data yang di-OHE dan hitung *Silhouette Gower*-nya sebagai pembanding pada `dashboard_summary.json`.
* **Return:** Dictionary berisi objek model terlatih, `labels`, dan seluruh metrik evaluasi.

#### 6. `generate_cluster_personas(customer_df: pd.DataFrame, labels: np.ndarray) -> dict`
* **Tujuan:** Memetakan setiap ID klaster ($0, 1, 2$) menjadi persona perilaku bisnis, statistik deskriptif, dan rekomendasi tindakan strategis secara dinamis berdasarkan karakteristik aktual klaster.
* **Logika Internal:**
  * Hitung rata-rata seluruh fitur numerik (termasuk `is_returned`, `is_fraud`, `total_order_value_usd`, `delivery_delay_days`, `customer_review_score`) dan modus fitur kategorikal per klaster.
  * Identifikasi karakteristik dominan tiap klaster secara otomatis (misal: klaster dengan keterlambatan tinggi & ulasan rendah $\rightarrow$ *"At-Risk Delayed & Dissatisfied Customers"*; klaster dengan AOV tinggi & pengiriman lancar $\rightarrow$ *"High-Value Smooth Shoppers"*; klaster dengan transaksi ekonomis & pengiriman standar $\rightarrow$ *"Value-Oriented Everyday Buyers"*), lengkap dengan rekomendasi aksi untuk Tim Marketing, Logistik, dan Risk Control.

#### 7. `build_star_schema_summary(clean_df: pd.DataFrame, customer_df: pd.DataFrame, labels: np.ndarray, eval_metrics: dict, personas: dict) -> dict`
* **Tujuan:** Menyusun struktur JSON lengkap yang merepresentasikan Star Schema OLAP, KPI makro, diagnostik segmen lama, performa logistik, dan profil klaster baru.
* **Logika Internal:**
  * Gabungkan `labels` dan `persona_name` ke `clean_df` berdasarkan `customer_id`.
  * **Diagnostik Segmen Lama (BQ 2):**
    * Hitung akurasi *Decision Tree* (`max_depth=4`) saat memprediksi `customer_segment` hanya dari `discount_applied_percent` (membuktikan $\approx 97,08\%$).
    * Hitung median & mean AOV per segmen lama (`Standard`, `Premium`, `VIP`) serta *Return Rate* per *discount bucket* (`0-5%`, `5-10%`, `10-15%`, `15-20%`, `>20%`).
  * **Analitik Logistik & Kepuasan (BQ 2 & BQ 4):**
    * Agregasi rata-rata `delivery_delay_days`, `actual_delivery_days`, `customer_review_score`, dan `return_rate` berdasarkan `carrier_type`, `weather_conditions_on_dispatch`, dan `location_type`.
  * **Tabel Fakta & Dimensi Terstruktur:** Sertakan breakdown per `product_category`, `location_type`, `carrier_type`, dan `new_cluster_segment` agar frontend dapat melakukan *filtering* interaktif secara instan tanpa lag.

#### 8. `export_model_pack(model, scaler, personas: dict, output_path: Path)`
* **Tujuan:** Mengemas seluruh komponen inferensi menjadi satu artefak tunggal `backend/artifacts/kprototype_model_pack.pkl` sesuai Bab V Laporan FP.
* **Struktur Dictionary di dalam `kprototype_model_pack.pkl`:**
  ```python
  model_pack = {
      "model": kprototypes_model,          # Objek KPrototypes (K=3) terlatih
      "scaler": robust_scaler,             # Objek RobustScaler terlatih (9 fitur)
      "numeric_features": NUMERIC_FEATURES,
      "categorical_features": CATEGORICAL_FEATURES,
      "log_features": LOG_FEATURES,
      "cat_indices": [9, 10, 11, 12, 13, 14],
      "cluster_personas": personas,        # Metadata persona, profil mean, & rekomendasi bisnis
      "model_metadata": {
          "algorithm": "K-Prototypes",
          "n_clusters": 3,
          "init": "Cao",
          "n_init": 5,
          "version": "1.0.0"
      }
  }
  ```
  Simpan menggunakan `joblib.dump(model_pack, output_path)`.

---

## 6. Spesifikasi API Backend (`backend/main.py` & `backend/schemas.py`)

### 6.1 Skema Request & Response (`schemas.py`)
* **`CustomerBehaviorInput` (Request `/api/predict`):**
  * `item_price_usd: float` (`> 0`, `<= 5000`)
  * `quantity: int` (`>= 1`)
  * `total_order_value_usd: float` (`> 0`)
  * `customer_review_score: float` (`>= 1.0`, `<= 5.0`)
  * `actual_delivery_days: float` (`> 0`)
  * `delivery_delay_days: float`
  * `shipping_distance_km: float` (`> 0`, `<= 5000`)
  * `package_weight_kg: float` (`> 0`, `<= 40`)
  * `account_age_months: float` (`>= 0`)
  * `return_flag: Literal["Yes", "No"]` (atau `product_returned` yang dinormalisasi otomatis)
  * `fraud_flag: Literal["Yes", "No"]`
  * `payment_status: Literal["Success", "Failed"]`
  * `carrier_type: Literal["Internal_Fleet", "Third_Party_Ground", "Third_Party_Air"]`
  * `location_type: Literal["Urban", "Suburban", "Rural"]`
  * `product_category: Literal["Clothing", "Home", "Electronics", "Toys", "Groceries"]`

### 6.2 Daftar Endpoint FastAPI (`main.py`)
1. **`GET /api/health`**: Mengecek status kesiapan artefak `kprototype_model_pack.pkl` dan `dashboard_summary.json`.
2. **`GET /api/dashboard`**: Mengembalikan data OLAP & BI. Mendukung query parameters opsional untuk filter dinamis sesuai Bab 5.1:
   * `?product_category=...&location_type=...&carrier_type=...&cluster_id=...`
   * Menghitung ulang KPI agregat secara dinamis jika filter diterapkan, atau mengembalikan ringkasan penuh dari `dashboard_summary.json`.
3. **`POST /api/predict`**:
   * Menerima `CustomerBehaviorInput`.
   * Menjalankan pipeline: `log1p` $\rightarrow$ `RobustScaler.transform()` $\rightarrow$ konversi ke matriks campuran `(1, 15)` $\rightarrow$ `model.predict(matrix, categorical=cat_indices)`.
   * Mengembalikan `cluster_id` (`0`, `1`, atau `2`), `persona_name`, `business_recommendation` (khusus Marketing, Logistik, & Risk), dan perbandingan metrik input pengguna terhadap rata-rata klaster tersebut.
4. **`POST /api/predict-batch`**:
   * Menerima unggahan file `.csv`.
   * Melakukan validasi kolom dan pembersihan anomali otomatis (melaporkan jumlah baris valid vs ditolak beserta alasannya).
   * Memprediksi klaster seluruh baris valid menggunakan `kprototype_model_pack.pkl`.
   * Mengembalikan distribusi klaster hasil batch dan array hasil prediksi per baris (siap diunduh sebagai CSV oleh pengguna).

---

## 7. Spesifikasi Antarmuka Web Terintegrasi (`src/`)

Antarmuka web mengadopsi konsep **Single-Role Unified Interface** yang menggabungkan modul BI dan simulasi prediksi dalam satu navigasi yang kohesif:

1. **Halaman Utama — Executive & Operational BI Dashboard (`/`):**
   * **Global Filter Bar:** Dropdown interaktif untuk `product_category`, `location_type`, `carrier_type`, dan `new_cluster_segment` (terhubung ke `GET /api/dashboard`).
   * **5 Kartu KPI Utama:** Total Revenue (USD), Total Orders (24.550), Average Order Value (AOV), Return Rate (%), dan Fraud Rate (%).
   * **Panel Diagnostik Segmen Lama (Menjawab BQ 2):**
     * Visualisasi perbandingan AOV (*flat*) di seluruh segmen historis (`Standard`, `Premium`, `VIP`).
     * Visualisasi *Return Rate* (~15%) per tingkat diskon untuk membuktikan ketidakefektifan subsidi diskon.
   * **Panel Evaluasi Logistik & Kepuasan (Menjawab BQ 2 & BQ 4):**
     * Grafik performa `delivery_delay_days` per `carrier_type` dan kondisi cuaca, serta korelasinya terhadap `customer_review_score`.
2. **Halaman Analisis Klaster & Evaluasi Model (`/segments`):**
   * Menampilkan perbandingan metrik evaluasi **K-Means vs K-Prototypes ($K=3$)** (*Silhouette Gower*, *Multi-Seed ARI*, dan bukti independensi $ARI < 0,20$ terhadap segmen lama).
   * Kartu profil mendetail untuk ketiga klaster perilaku baru (`Cluster 0`, `Cluster 1`, `Cluster 2`), proporsi populasi (`size_%`), karakteristik numerik/kategorikal dominan, dan matriks intervensi lintas divisi (Marketing, Supply Chain, Risk).
3. **Halaman Simulator & Prediksi Pelanggan Baru (`/simulator`):**
   * **Tab 1 — Simulasi Single Customer:** Form interaktif untuk 15 parameter perilaku (9 numerik + 6 kategorikal) dengan tombol *preset* skenario (misal: *"Simulasi Pelanggan Terlambat Rural"*, *"Simulasi Pembeli High-Value"*). Menampilkan hasil prediksi klaster secara real-time beserta rekomendasi aksi bisnis.
   * **Tab 2 — Batch CSV Inference:** Area *drag-and-drop* unggah CSV, laporan audit kualitas data otomatis (baris valid vs anomali), ringkasan distribusi klaster hasil prediksi, tabel hasil, dan tombol **Export Hasil Prediksi (CSV)**.

---

## 8. Kriteria Penerimaan (*Acceptance Criteria*)

Sistem dinyatakan selesai dan valid apabila memenuhi seluruh kriteria berikut:
1. Script `python backend/train_export.py --data <path_csv>` berjalan tanpa error, menghasilkan tepat **24.550 baris bersih**, dan mengekspor `kprototype_model_pack.pkl` serta `dashboard_summary.json`.
2. Model terpilih K-Prototypes memiliki $K=3$, `init='Cao'`, menghasilkan skor $ARI < 0,20$ saat dibandingkan dengan `customer_segment` historis, dan rata-rata diskon antar klaster baru seragam (tidak merekonstruksi segmen diskon lama).
3. Seluruh endpoint FastAPI (`/api/dashboard`, `/api/predict`, `/api/predict-batch`) merespons dalam waktu $< 500\text{ ms}$ untuk single request dan memvalidasi input sesuai batasan domain Bab II.
4. Frontend Next.js berhasil merender seluruh grafik BI, filter dinamis, dan simulator prediksi tanpa *runtime error* maupun ketidaksesuaian tipe data TypeScript.