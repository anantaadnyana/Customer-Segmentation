import { supabase } from "./supabase";
import type {
  BatchPredictResponse,
  ClusterDataQuery,
  ClusterDataResponse,
  ClusterPredictionResponse,
  ClusterSummary,
  CustomerOrderInput,
  HealthResponse,
  PredictionHistoryResponse,
} from "./types";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(
  /\/+$/,
  "",
);

const REQUEST_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(message: string, status = 0, detail: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (typeof payload === "string" && payload.trim()) {
    return payload;
  }

  if (payload && typeof payload === "object" && "detail" in payload) {
    const detail = (payload as { detail?: unknown }).detail;

    if (typeof detail === "string" && detail.trim()) {
      return detail;
    }

    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) => {
          if (!item || typeof item !== "object") return null;
          const entry = item as { loc?: unknown; msg?: unknown };
          const location = Array.isArray(entry.loc)
            ? entry.loc.filter((part) => part !== "body").join(".")
            : "";
          const message = typeof entry.msg === "string" ? entry.msg : "";
          if (!message) return null;
          return location ? `${location}: ${message}` : message;
        })
        .filter((value): value is string => Boolean(value));

      if (messages.length > 0) {
        return messages.join("; ");
      }
    }
  }

  return fallback;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const abortFromCaller = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", abortFromCaller, { once: true });
    }
  }

  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const headers = new Headers(init.headers);
    if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    if (supabase && !headers.has("Authorization")) {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (token) {
          headers.set("Authorization", `Bearer ${token}`);
        }
      } catch {
        // The request will return 401/503 and the UI will surface a useful
        // message. Never block a public request because auth storage failed.
      }
    }

    const response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });

    const text = await response.text();
    let payload: unknown = null;

    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }

    if (!response.ok) {
      throw new ApiError(
        extractErrorMessage(
          payload,
          `Permintaan API gagal dengan status ${response.status}.`,
        ),
        response.status,
        payload,
      );
    }

    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (externalSignal?.aborted) {
      throw error;
    }

    if (controller.signal.aborted) {
      throw new ApiError(
        `Permintaan ke backend melebihi batas waktu ${REQUEST_TIMEOUT_MS / 1000} detik. Pastikan server FastAPI berjalan.`,
      );
    }

    throw new ApiError(
      `Tidak dapat terhubung ke backend di ${API_URL}. Pastikan server FastAPI aktif dan CORS mengizinkan origin ini.`,
    );
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", abortFromCaller);
  }
}

export function getClusterSummary(signal?: AbortSignal): Promise<ClusterSummary> {
  return apiFetch<ClusterSummary>("/api/clusters/summary", { signal });
}

export function getClusterData(
  query: ClusterDataQuery = {},
  signal?: AbortSignal,
): Promise<ClusterDataResponse> {
  const params = new URLSearchParams();
  params.set("page", String(query.page ?? 1));
  params.set("limit", String(query.limit ?? 10));

  if (typeof query.clusterLabel === "number") {
    params.set("cluster_label", String(query.clusterLabel));
  }

  return apiFetch<ClusterDataResponse>(`/api/clusters/data?${params.toString()}`, {
    signal,
  });
}

export function predictCluster(
  payload: CustomerOrderInput,
  signal?: AbortSignal,
): Promise<ClusterPredictionResponse> {
  return apiFetch<ClusterPredictionResponse>("/api/clusters/predict", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export async function predictClusterBatch(
  file: File,
  signal?: AbortSignal,
): Promise<BatchPredictResponse> {
  const body = new FormData();
  body.append("file", file);
  return apiFetch<BatchPredictResponse>("/api/clusters/predict/batch", {
    method: "POST",
    body,
    signal,
  });
}

export function getPredictionHistory(
  limit = 20,
  signal?: AbortSignal,
): Promise<PredictionHistoryResponse> {
  const params = new URLSearchParams();
  params.set("limit", String(limit));
  return apiFetch<PredictionHistoryResponse>(
    `/api/clusters/predictions?${params.toString()}`,
    { signal },
  );
}

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiFetch<HealthResponse>("/api/health", { signal });
}

export function getApiUrl(): string {
  return API_URL;
}
