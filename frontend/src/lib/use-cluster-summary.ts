"use client";

import { useCallback, useEffect, useState } from "react";
import { getClusterSummary } from "./api";
import type { ClusterSummary } from "./types";

interface ClusterSummaryState {
  data: ClusterSummary | null;
  error: Error | null;
  loading: boolean;
  reload: () => void;
}

export function useClusterSummary(): ClusterSummaryState {
  const [data, setData] = useState<ClusterSummary | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadKey((current) => current + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    getClusterSummary(controller.signal)
      .then((summary) => {
        if (!controller.signal.aborted) setData(summary);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          cause instanceof Error
            ? cause
            : new Error("Gagal memuat ringkasan klaster."),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey]);

  return { data, error, loading, reload };
}
