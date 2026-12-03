"use client";

import { useCallback, useEffect, useState } from "react";
import { getPredictionHistory } from "./api";
import type { PredictionHistoryResponse } from "./types";

interface PredictionHistoryState {
  data: PredictionHistoryResponse | null;
  error: Error | null;
  loading: boolean;
  reload: () => void;
}

interface HistoryEntry {
  key: string;
  data: PredictionHistoryResponse | null;
  error: Error | null;
}

export function usePredictionHistory(
  limit = 20,
  userId: string | null = null,
): PredictionHistoryState {
  const [entry, setEntry] = useState<HistoryEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const requestKey = userId ? `${userId}:${limit}:${reloadKey}` : "";
  const current = entry && entry.key === requestKey ? entry : null;

  const reload = useCallback(() => {
    if (!userId) return;
    setLoading(true);
    setReloadKey((currentKey) => currentKey + 1);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();

    getPredictionHistory(limit, controller.signal)
      .then((history) => {
        if (!controller.signal.aborted) {
          setEntry({ key: requestKey, data: history, error: null });
        }
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setEntry({
          key: requestKey,
          data: null,
          error:
            cause instanceof Error
              ? cause
              : new Error("Gagal memuat riwayat prediksi."),
        });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [limit, reloadKey, requestKey, userId]);

  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: Boolean(userId) && (loading || current === null),
    reload,
  };
}
