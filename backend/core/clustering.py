"""From-scratch K-Means and K-Prototypes implementations.

The implementations intentionally mirror the behaviour of the libraries used
in the original notebook:

* K-Means follows scikit-learn's greedy k-means++ initialisation, Lloyd
  iterations, inertia and tolerance semantics.
* K-Prototypes follows kmodes' Huang/Cao/random initialisation, uses squared
  Euclidean distance for numeric attributes, matching dissimilarity for
  categorical attributes and a ``gamma`` weight between the two parts.

Only NumPy and pandas are required.
"""

from __future__ import annotations

from typing import Any, Iterable, Sequence

import numpy as np
import pandas as pd


# ---------------------------------------------------------------------------
# Distance helpers
# ---------------------------------------------------------------------------
def squared_euclidean(X: np.ndarray, C: np.ndarray) -> np.ndarray:
    """Pairwise squared Euclidean distances, shape ``(len(X), len(C))``."""
    X = np.asarray(X, dtype=float)
    C = np.asarray(C, dtype=float)
    X2 = np.einsum("ij,ij->i", X, X)[:, None]
    C2 = np.einsum("ij,ij->i", C, C)[None, :]
    D = X2 + C2 - 2.0 * (X @ C.T)
    np.maximum(D, 0.0, out=D)
    return D


def matching_dissimilarity(Xcat: np.ndarray, Ccat: np.ndarray) -> np.ndarray:
    """Pairwise Hamming/matching distances, shape ``(len(Xcat), len(Ccat))``."""
    Xcat = np.asarray(Xcat)
    Ccat = np.asarray(Ccat)
    if Xcat.size == 0:
        return np.zeros((Xcat.shape[0], Ccat.shape[0]), dtype=float)
    return (Xcat[:, None, :] != Ccat[None, :, :]).sum(axis=2).astype(float)


def _as_2d_array(X) -> np.ndarray:
    if isinstance(X, pd.DataFrame):
        return X.to_numpy()
    arr = np.asarray(X)
    if arr.ndim == 1:
        arr = arr.reshape(-1, 1)
    return arr


# ---------------------------------------------------------------------------
# K-Means
# ---------------------------------------------------------------------------
class ManualKMeans:
    """K-Means with greedy k-means++ / random initialisation.

    Attributes
    ----------
    cluster_centers_ : ndarray of shape (n_clusters, n_features)
    labels_ : ndarray of shape (n_samples,)
    inertia_ : float
        Sum of squared distances of samples to their closest centre.
    n_iter_ : int
        Number of Lloyd iterations of the best run.
    """

    def __init__(
        self,
        n_clusters: int = 8,
        init: str | np.ndarray = "k-means++",
        n_init: int = 10,
        max_iter: int = 300,
        tol: float = 1e-4,
        random_state: int | np.random.RandomState | None = None,
    ):
        self.n_clusters = int(n_clusters)
        self.init = init
        self.n_init = int(n_init)
        self.max_iter = int(max_iter)
        self.tol = float(tol)
        self.random_state = random_state

    # -- initialisation -----------------------------------------------------
    def _rng(self) -> np.random.RandomState:
        if isinstance(self.random_state, np.random.RandomState):
            return self.random_state
        return np.random.RandomState(self.random_state)

    def _kmeans_plusplus(self, X: np.ndarray, rng: np.random.RandomState) -> np.ndarray:
        n_samples, n_features = X.shape
        k = self.n_clusters
        centers = np.empty((k, n_features), dtype=float)
        # scikit-learn samples the first centre with an explicit uniform
        # probability vector; this consumes the RNG differently from
        # ``rng.choice(n)`` and is needed for seed-for-seed parity.
        center_id = rng.choice(n_samples, p=np.full(n_samples, 1.0 / n_samples))
        centers[0] = X[center_id]
        closest_dist_sq = squared_euclidean(X, centers[:1])[:, 0]
        current_pot = closest_dist_sq.sum()

        n_local_trials = 2 + int(np.log(k)) if k > 1 else 1
        for c in range(1, k):
            rand_vals = rng.uniform(size=n_local_trials) * current_pot
            candidate_ids = np.searchsorted(
                np.cumsum(closest_dist_sq), rand_vals
            )
            np.clip(candidate_ids, None, closest_dist_sq.size - 1, out=candidate_ids)

            distance_to_candidates = squared_euclidean(X, X[candidate_ids])
            np.minimum(
                closest_dist_sq[:, None], distance_to_candidates, out=distance_to_candidates
            )
            candidates_pot = distance_to_candidates.sum(axis=0)
            best_candidate = int(np.argmin(candidates_pot))
            current_pot = float(candidates_pot[best_candidate])
            closest_dist_sq = distance_to_candidates[:, best_candidate].copy()
            centers[c] = X[candidate_ids[best_candidate]]
        return centers

    def _init_centroids(self, X: np.ndarray, rng: np.random.RandomState) -> np.ndarray:
        if np.ndim(self.init) == 2:
            centers = np.asarray(self.init, dtype=float).copy()
            if centers.shape != (self.n_clusters, X.shape[1]):
                raise ValueError("Explicit init has an unexpected shape.")
            return centers
        init = str(self.init).lower()
        if init in {"k-means++", "kmeans++"}:
            return self._kmeans_plusplus(X, rng)
        if init == "random":
            seeds = rng.choice(X.shape[0], size=self.n_clusters, replace=False)
            return X[seeds].copy()
        raise ValueError(f"Unsupported init method: {self.init!r}")

    # -- Lloyd --------------------------------------------------------------
    def _relocate_empty_clusters(
        self, X: np.ndarray, D: np.ndarray, labels: np.ndarray, centers: np.ndarray
    ) -> np.ndarray:
        labels = labels.copy()
        k = centers.shape[0]
        counts = np.bincount(labels, minlength=k)
        empty = np.where(counts == 0)[0]
        if len(empty) == 0:
            return labels

        distances = D[np.arange(X.shape[0]), labels]
        order = np.argsort(distances)[::-1]
        used = set()
        for cluster in empty:
            for idx in order:
                if idx in used:
                    continue
                labels[idx] = cluster
                used.add(idx)
                break
        return labels

    def _lloyd(
        self, X: np.ndarray, centers: np.ndarray, tol_abs: float
    ) -> tuple[np.ndarray, float, np.ndarray, int]:
        n_samples, n_features = X.shape
        k = centers.shape[0]
        labels = np.full(n_samples, -1, dtype=int)
        labels_old = labels.copy()
        centers = centers.copy()
        n_iter = 0

        for i in range(self.max_iter):
            n_iter = i + 1
            D = squared_euclidean(X, centers)
            labels = D.argmin(axis=1)
            labels = self._relocate_empty_clusters(X, D, labels, centers)

            centers_new = np.empty_like(centers)
            for c in range(k):
                mask = labels == c
                if mask.any():
                    centers_new[c] = X[mask].mean(axis=0)
                else:
                    centers_new[c] = centers[c]

            center_shift = float(((centers_new - centers) ** 2).sum())
            converged = np.array_equal(labels, labels_old) or center_shift <= tol_abs
            labels_old[:] = labels
            centers = centers_new
            if converged:
                break

        # Final E-step so labels match the reported centres.
        D = squared_euclidean(X, centers)
        labels = D.argmin(axis=1)
        inertia = float(D[np.arange(n_samples), labels].sum())
        return labels, inertia, centers, n_iter

    # -- public API ---------------------------------------------------------
    def fit(self, X, y=None):
        X = _as_2d_array(X).astype(float, copy=False)
        if self.n_clusters < 1:
            raise ValueError("n_clusters must be >= 1.")
        if self.n_clusters > X.shape[0]:
            raise ValueError("n_clusters cannot exceed the number of samples.")

        rng = self._rng()
        tol_abs = 0.0 if self.tol == 0 else float(np.mean(np.var(X, axis=0)) * self.tol)

        n_init = 1 if np.ndim(self.init) == 2 else self.n_init
        best_inertia = np.inf
        best_labels = None
        best_centers = None
        best_n_iter = 0

        for _ in range(max(1, n_init)):
            centers = self._init_centroids(X, rng)
            labels, inertia, centers, n_iter = self._lloyd(X, centers, tol_abs)
            if inertia < best_inertia:
                best_inertia = inertia
                best_labels = labels
                best_centers = centers
                best_n_iter = n_iter

        self.cluster_centers_ = best_centers
        self.labels_ = best_labels
        self.inertia_ = float(best_inertia)
        self.n_iter_ = int(best_n_iter)
        return self

    def predict(self, X) -> np.ndarray:
        if not hasattr(self, "cluster_centers_"):
            raise AttributeError("ManualKMeans is not fitted yet.")
        X = _as_2d_array(X).astype(float, copy=False)
        return squared_euclidean(X, self.cluster_centers_).argmin(axis=1)

    def fit_predict(self, X, y=None) -> np.ndarray:
        return self.fit(X, y).labels_


# ---------------------------------------------------------------------------
# K-Prototypes
# ---------------------------------------------------------------------------
class ManualKPrototypes:
    """K-Prototypes for mixed numeric/categorical data.

    Numeric distance is squared Euclidean, categorical distance is matching
    dissimilarity and ``gamma`` weights the categorical part::

        d(x, c) = sum_num (x - c)^2 + gamma * sum_cat 1[x != c]

    Attributes
    ----------
    cluster_centroids_ : ndarray
        Numeric means followed by decoded categorical modes.
    prototypes : ndarray
        Alias for ``cluster_centroids_``.
    labels_ : ndarray
    cost_ : float
        Sum of distances of all points to their assigned prototype.
    n_iter_ : int
    gamma : float
    """

    def __init__(
        self,
        n_clusters: int = 8,
        init: str | Sequence[np.ndarray] = "Huang",
        n_init: int = 10,
        gamma: float | None = None,
        max_iter: int = 100,
        random_state: int | np.random.RandomState | None = None,
    ):
        self.n_clusters = int(n_clusters)
        self.init = init
        self.n_init = int(n_init)
        self.gamma = gamma
        self.max_iter = int(max_iter)
        self.random_state = random_state

    # -- encoding -----------------------------------------------------------
    def _split_and_encode(self, X, categorical):
        X = _as_2d_array(X)
        X = np.asarray(X, dtype=object)
        if isinstance(categorical, int):
            categorical = [categorical]
        cat_idx = list(categorical)
        num_idx = [j for j in range(X.shape[1]) if j not in cat_idx]

        Xnum = X[:, num_idx].astype(float)
        Xcat_raw = X[:, cat_idx] if cat_idx else np.empty((X.shape[0], 0), dtype=object)

        maps: list[dict[Any, int]] = []
        Xcat = np.empty((X.shape[0], len(cat_idx)), dtype=int)
        for j in range(len(cat_idx)):
            values = np.unique(Xcat_raw[:, j])
            mapping = {value: i for i, value in enumerate(values)}
            maps.append(mapping)
            Xcat[:, j] = [mapping.get(value, -1) for value in Xcat_raw[:, j]]

        return Xnum, Xcat, cat_idx, num_idx, maps

    @staticmethod
    def _encode_with_maps(values: np.ndarray, maps: list[dict[Any, int]]) -> np.ndarray:
        encoded = np.empty(values.shape, dtype=int)
        for j, mapping in enumerate(maps):
            encoded[:, j] = [mapping.get(value, -1) for value in values[:, j]]
        return encoded

    # -- initialisation -----------------------------------------------------
    def _rng(self) -> np.random.RandomState:
        if isinstance(self.random_state, np.random.RandomState):
            return self.random_state
        return np.random.RandomState(self.random_state)

    def _init_huang(self, Xcat: np.ndarray, rng: np.random.RandomState) -> np.ndarray:
        n_samples, n_cat = Xcat.shape
        centroids = np.empty((self.n_clusters, n_cat), dtype=int)
        for j in range(n_cat):
            choices = np.sort(Xcat[:, j])
            centroids[:, j] = rng.choice(choices, self.n_clusters)

        for ik in range(self.n_clusters):
            ndx = np.argsort(matching_dissimilarity(Xcat, centroids[ik : ik + 1])[:, 0])
            while ndx.shape[0] > 1:
                duplicate = np.all(Xcat[ndx[0]] == centroids, axis=1).any()
                if duplicate:
                    ndx = np.delete(ndx, 0)
                else:
                    break
            centroids[ik] = Xcat[ndx[0]]
        return centroids

    def _init_cao(self, Xcat: np.ndarray) -> np.ndarray:
        n_samples, n_cat = Xcat.shape
        density = np.zeros(n_samples, dtype=float)
        for j in range(n_cat):
            values, counts = np.unique(Xcat[:, j], return_counts=True)
            freq = {int(value): int(count) for value, count in zip(values, counts)}
            for ipoint in range(n_samples):
                density[ipoint] += freq[int(Xcat[ipoint, j])] / float(n_samples) / float(n_cat)

        centroids = np.empty((self.n_clusters, n_cat), dtype=int)
        centroids[0] = Xcat[np.argmax(density)]
        for ik in range(1, self.n_clusters):
            dd = np.empty((ik, n_samples), dtype=float)
            for ikk in range(ik):
                dissim = matching_dissimilarity(Xcat, centroids[ikk : ikk + 1])[:, 0]
                dd[ikk] = dissim * density
            centroids[ik] = Xcat[np.argmax(np.min(dd, axis=0))]
        return centroids

    def _init_random_cat(self, Xcat: np.ndarray, rng: np.random.RandomState) -> np.ndarray:
        seeds = rng.choice(Xcat.shape[0], self.n_clusters)
        return Xcat[seeds].copy()

    def _init_centroids(self, Xnum, Xcat, rng):
        if (
            isinstance(self.init, (list, tuple))
            and len(self.init) == 2
            and np.ndim(self.init[0]) == 2
        ):
            Cnum = np.asarray(self.init[0], dtype=float).copy()
            if Cnum.shape != (self.n_clusters, Xnum.shape[1]):
                raise ValueError("Explicit numeric init has an unexpected shape.")
            raw_cat = np.asarray(self.init[1])
            if raw_cat.shape != (self.n_clusters, Xcat.shape[1]):
                raise ValueError("Explicit categorical init has an unexpected shape.")
            if raw_cat.dtype.kind not in "iu":
                raise ValueError(
                    "Explicit categorical init must contain integer codes."
                )
            Ccat = raw_cat.astype(int).copy()
            return Cnum, Ccat

        init = str(self.init).lower()
        if init == "huang":
            Ccat = self._init_huang(Xcat, rng)
        elif init == "cao":
            Ccat = self._init_cao(Xcat)
        elif init == "random":
            Ccat = self._init_random_cat(Xcat, rng)
        else:
            raise ValueError(f"Unsupported init method: {self.init!r}")

        mean = Xnum.mean(axis=0)
        std = Xnum.std(axis=0, ddof=0)
        Cnum = mean + rng.randn(self.n_clusters, Xnum.shape[1]) * std
        return Cnum, Ccat

    # -- distances / updates ------------------------------------------------
    def _distances(self, Xnum, Xcat, Cnum, Ccat, gamma):
        D = squared_euclidean(Xnum, Cnum)
        if Xcat.shape[1] > 0:
            D = D + gamma * matching_dissimilarity(Xcat, Ccat)
        return D

    @staticmethod
    def _update_categorical(Xcat, labels, old_Ccat, n_clusters, n_categories):
        Ccat = old_Ccat.copy()
        for c in range(n_clusters):
            mask = labels == c
            if not mask.any():
                continue
            for j in range(Xcat.shape[1]):
                values = Xcat[mask, j]
                values = values[values >= 0]
                if values.size == 0:
                    continue
                counts = np.bincount(values, minlength=n_categories[j])
                Ccat[c, j] = int(np.argmax(counts))
        return Ccat

    def _relocate_empty(self, D, labels, n_clusters):
        labels = labels.copy()
        counts = np.bincount(labels, minlength=n_clusters)
        empty = np.where(counts == 0)[0]
        if len(empty) == 0:
            return labels
        assigned = D[np.arange(D.shape[0]), labels]
        order = np.argsort(assigned)[::-1]
        used = set()
        for cluster in empty:
            for idx in order:
                if idx in used:
                    continue
                labels[idx] = cluster
                used.add(idx)
                break
        return labels

    def _single_run(self, Xnum, Xcat, Cnum, Ccat, gamma, n_categories):
        labels = None
        cost = np.inf
        n_iter = 0

        for i in range(self.max_iter):
            n_iter = i + 1
            D = self._distances(Xnum, Xcat, Cnum, Ccat, gamma)
            new_labels = D.argmin(axis=1)
            new_labels = self._relocate_empty(D, new_labels, self.n_clusters)

            new_Cnum = np.empty_like(Cnum)
            for c in range(self.n_clusters):
                mask = new_labels == c
                if mask.any():
                    new_Cnum[c] = Xnum[mask].mean(axis=0)
                else:
                    new_Cnum[c] = Cnum[c]
            new_Ccat = self._update_categorical(
                Xcat, new_labels, Ccat, self.n_clusters, n_categories
            )

            new_cost = float(D[np.arange(Xnum.shape[0]), new_labels].sum())
            converged = labels is not None and np.array_equal(new_labels, labels)
            Cnum, Ccat = new_Cnum, new_Ccat
            labels = new_labels
            cost = new_cost
            if converged:
                break

        # Final assignment with the final prototypes.
        D = self._distances(Xnum, Xcat, Cnum, Ccat, gamma)
        labels = D.argmin(axis=1)
        cost = float(D[np.arange(Xnum.shape[0]), labels].sum())
        return Cnum, Ccat, labels, cost, n_iter

    # -- public API ---------------------------------------------------------
    def fit(self, X, categorical=None, y=None):
        Xnum, Xcat, cat_idx, num_idx, maps = self._split_and_encode(X, categorical)
        self._cat_idx = cat_idx
        self._num_idx = num_idx
        self._cat_maps = maps
        self._n_categories = [len(mapping) for mapping in maps]

        if self.gamma is None:
            self.gamma_ = float(0.5 * np.mean(Xnum.std(axis=0, ddof=0)))
        else:
            self.gamma_ = float(self.gamma)
        # Expose the effective gamma under the same name as kmodes.
        self.gamma = self.gamma_

        rng = self._rng()
        n_init = 1 if isinstance(self.init, (list, tuple)) else self.n_init
        seeds = rng.randint(np.iinfo(np.int32).max, size=max(1, n_init))

        best = None
        for seed in seeds:
            run_rng = np.random.RandomState(int(seed))
            Cnum, Ccat = self._init_centroids(Xnum, Xcat, run_rng)
            result = self._single_run(
                Xnum, Xcat, Cnum, Ccat, self.gamma_, self._n_categories
            )
            if best is None or result[3] < best[3]:
                best = result

        Cnum, Ccat, labels, cost, n_iter = best
        self._enc_cluster_centroids = [Cnum.copy(), Ccat.copy()]
        self._cluster_centroids_num = Cnum
        self._cluster_centroids_cat = Ccat
        self.labels_ = labels
        self.cost_ = float(cost)
        self.n_iter_ = int(n_iter)
        return self

    @property
    def cluster_centroids_(self):
        if not hasattr(self, "_cluster_centroids_num"):
            raise AttributeError("ManualKPrototypes is not fitted yet.")
        decoded = np.empty(self._cluster_centroids_cat.shape, dtype=object)
        for j, mapping in enumerate(self._cat_maps):
            inverse = {code: value for value, code in mapping.items()}
            for c in range(self.n_clusters):
                decoded[c, j] = inverse.get(int(self._cluster_centroids_cat[c, j]), None)
        return np.hstack([self._cluster_centroids_num.astype(object), decoded])

    @property
    def prototypes(self):
        return self.cluster_centroids_

    def predict(self, X, categorical=None) -> np.ndarray:
        if not hasattr(self, "_cat_maps"):
            raise AttributeError("ManualKPrototypes is not fitted yet.")
        X = _as_2d_array(X)
        X = np.asarray(X, dtype=object)
        Xnum = X[:, self._num_idx].astype(float)
        Xcat_raw = X[:, self._cat_idx] if self._cat_idx else np.empty((len(X), 0), dtype=object)
        Xcat = self._encode_with_maps(Xcat_raw, self._cat_maps)
        D = self._distances(
            Xnum,
            Xcat,
            self._cluster_centroids_num,
            self._cluster_centroids_cat,
            self.gamma_,
        )
        return D.argmin(axis=1)

    def fit_predict(self, X, categorical=None, y=None) -> np.ndarray:
        return self.fit(X, categorical, y).labels_
