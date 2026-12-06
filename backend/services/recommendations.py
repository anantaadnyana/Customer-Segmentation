"""Canonical business strategy recommendations per cluster.

Keep this mapping as the single source of truth for the backend. The text must
stay aligned with the business recommendation matrix in the report (Table 8.1).
"""

from __future__ import annotations

from typing import Final

Recommendation = dict[str, str]

CLUSTER_RECOMMENDATIONS: Final[dict[int, Recommendation]] = {
    0: {
        "title": "Strategi Bundling & Ambang Gratis Ongkir",
        "detail": (
            "Terapkan paket hemat multi-item (bundling produk Clothing) dan "
            "tetapkan ambang batas minimal gratis ongkos kirim sedikit di atas "
            "nilai MOV platform (USD 275–300) untuk menaikkan nilai keranjang "
            "tanpa memperbesar potongan diskon."
        ),
        "stakeholder_kpi": (
            "Marketing & CRM | Target: Kenaikan AOV & MOV dengan diskon stabil."
        ),
    },
    1: {
        "title": "Kontrak Kargo Berat & Cross-Selling",
        "detail": (
            "Negosiasikan skema tarif kontrak berbasis tingkatan berat "
            "(weight-tier contract rate) dengan kurir Third_Party_Ground untuk "
            "menekan biaya per kg, serta tawarkan produk pelengkap rumah tangga "
            "berbobot ringan (lightweight add-ons) saat checkout."
        ),
        "stakeholder_kpi": (
            "Operasional Logistik & Kemitraan Kurir | Target: Efisiensi biaya "
            "kirim per kg & kenaikan item per pesanan."
        ),
    },
    2: {
        "title": "Program Subscription & Micro-Fulfillment",
        "detail": (
            "Optimalkan jaringan micro-fulfillment center (gudang mikro "
            "perkotaan) agar pesanan Groceries dapat dikirim kurir lokal "
            "berbiaya lebih rendah dibanding kurir udara, disertai program "
            "langganan rutin (auto-replenish subscription)."
        ),
        "stakeholder_kpi": (
            "Tim Produk & Retensi, Fulfillment Perkotaan | Target: Peningkatan "
            "retensi pesanan berulang & efisiensi margin."
        ),
    },
    3: {
        "title": "Perbaikan SLA Kurir Pedesaan & Kalibrasi Estimasi",
        "detail": (
            "Realokasi SLA kurir darat rute Rural ke mitra logistik regional "
            "yang lebih andal, kalibrasi ulang estimasi hari tiba saat checkout "
            "agar realistis, dan berikan voucher kompensasi otomatis jika "
            "pengiriman melewati batas SLA untuk menekan retur."
        ),
        "stakeholder_kpi": (
            "Supply Chain & Customer Experience (CX) | Target: Kenaikan OTDR "
            "(>75%), penurunan Delay & Retur (<12%)."
        ),
    },
    4: {
        "title": "Layanan VIP Non-Diskon & Proteksi Pembayaran",
        "detail": (
            "Pertahankan prioritas armada Internal_Fleet, alihkan anggaran "
            "diskon menjadi layanan bernilai tambah (perpanjangan garansi, "
            "asuransi pengiriman gratis, dukungan prioritas), serta terapkan "
            "autentikasi adaptif (3D-Secure) untuk menekan risiko fraud dan "
            "gagal bayar."
        ),
        "stakeholder_kpi": (
            "Manajemen Eksekutif, VIP Loyalty & Risk Management | Target: "
            "Pertumbuhan GMV & penurunan Fraud/Failure Rate."
        ),
    },
}


def get_cluster_recommendation(cluster_id: int) -> Recommendation:
    """Return the canonical recommendation for a cluster label.

    Unknown labels should never reach this helper in normal request flows, but
    a deterministic fallback keeps history rendering safe for stale rows.
    """
    recommendation = CLUSTER_RECOMMENDATIONS.get(int(cluster_id))
    if recommendation is None:
        return {
            "title": "Rekomendasi bisnis belum tersedia",
            "detail": (
                f"Label klaster {cluster_id} tidak dikenali oleh matriks "
                "rekomendasi bisnis."
            ),
            "stakeholder_kpi": "Tim Data & Analitik | Target: Validasi label klaster.",
        }
    return recommendation
