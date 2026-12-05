"""From-scratch preprocessing utilities.

Only NumPy and pandas are used here.  The classes intentionally follow the
small subset of the scikit-learn API used by the notebook (``fit``,
``transform``, ``fit_transform`` and the usual fitted attributes) so the
notebook can switch implementations without rewriting the analysis code.
"""

from __future__ import annotations

from typing import Iterable, Sequence

import numpy as np
import pandas as pd


def _as_2d_array(X) -> np.ndarray:
    if isinstance(X, pd.DataFrame):
        return X.to_numpy()
    arr = np.asarray(X)
    if arr.ndim == 1:
        arr = arr.reshape(-1, 1)
    return arr


class ManualRobustScaler:
    """Robust scaler: ``(x - median) / IQR``.

    This mirrors ``sklearn.preprocessing.RobustScaler`` with the default
    ``quantile_range=(25.0, 75.0)``.  A zero IQR is replaced by 1 to avoid a
    division by zero, exactly like scikit-learn.
    """

    def __init__(self, quantile_range: Sequence[float] = (25.0, 75.0)):
        self.quantile_range = tuple(quantile_range)

    def fit(self, X, y=None):
        X = _as_2d_array(X).astype(float, copy=False)
        q_low, q_high = self.quantile_range
        self.center_ = np.nanmedian(X, axis=0)
        self.scale_ = (
            np.nanpercentile(X, q_high, axis=0)
            - np.nanpercentile(X, q_low, axis=0)
        )
        self.scale_ = np.asarray(self.scale_, dtype=float)
        self.scale_[self.scale_ == 0.0] = 1.0
        self.n_features_in_ = X.shape[1]
        return self

    def transform(self, X) -> np.ndarray:
        if not hasattr(self, "center_"):
            raise AttributeError("ManualRobustScaler is not fitted yet.")
        X = _as_2d_array(X).astype(float, copy=False)
        return (X - self.center_) / self.scale_

    def fit_transform(self, X, y=None) -> np.ndarray:
        return self.fit(X, y).transform(X)


class ManualStandardScaler:
    """Standard scaler: ``(x - mean) / std`` with population standard deviation."""

    def fit(self, X, y=None):
        X = _as_2d_array(X).astype(float, copy=False)
        self.mean_ = np.nanmean(X, axis=0)
        self.scale_ = np.nanstd(X, axis=0, ddof=0)
        self.scale_ = np.asarray(self.scale_, dtype=float)
        self.scale_[self.scale_ == 0.0] = 1.0
        self.n_features_in_ = X.shape[1]
        return self

    def transform(self, X) -> np.ndarray:
        if not hasattr(self, "mean_"):
            raise AttributeError("ManualStandardScaler is not fitted yet.")
        X = _as_2d_array(X).astype(float, copy=False)
        return (X - self.mean_) / self.scale_

    def fit_transform(self, X, y=None) -> np.ndarray:
        return self.fit(X, y).transform(X)


class ManualOneHotEncoder:
    """One-hot encoder with scikit-learn compatible category ordering.

    ``handle_unknown='ignore'`` encodes unseen categories as an all-zero block,
    matching the behaviour used in the notebook.
    """

    def __init__(self, handle_unknown: str = "ignore", sparse_output: bool = False):
        if handle_unknown not in {"ignore", "error"}:
            raise ValueError("handle_unknown must be 'ignore' or 'error'.")
        self.handle_unknown = handle_unknown
        self.sparse_output = sparse_output

    def fit(self, X, y=None):
        if isinstance(X, pd.DataFrame):
            self.feature_names_in_ = np.asarray(X.columns, dtype=object)
        X = _as_2d_array(X)
        self.categories_ = [np.unique(X[:, j]) for j in range(X.shape[1])]
        self.n_features_in_ = X.shape[1]
        return self

    def transform(self, X) -> np.ndarray:
        if not hasattr(self, "categories_"):
            raise AttributeError("ManualOneHotEncoder is not fitted yet.")
        X = _as_2d_array(X)
        if X.shape[1] != self.n_features_in_:
            raise ValueError(
                f"X has {X.shape[1]} features, expected {self.n_features_in_}."
            )

        n_samples = X.shape[0]
        n_output = int(sum(len(cats) for cats in self.categories_))
        out = np.zeros((n_samples, n_output), dtype=float)

        offset = 0
        for j, cats in enumerate(self.categories_):
            col = X[:, j]
            for cat in cats:
                out[:, offset] = (col == cat).astype(float)
                offset += 1
            if self.handle_unknown == "error":
                known = np.isin(col, cats)
                if not known.all():
                    raise ValueError(
                        f"Found unknown categories in column {j} during transform."
                    )
        return out

    def fit_transform(self, X, y=None) -> np.ndarray:
        return self.fit(X, y).transform(X)

    def get_feature_names_out(self, input_features: Iterable[str] | None = None):
        if not hasattr(self, "categories_"):
            raise AttributeError("ManualOneHotEncoder is not fitted yet.")
        if input_features is None:
            if hasattr(self, "feature_names_in_"):
                input_features = self.feature_names_in_
            else:
                input_features = [f"x{i}" for i in range(self.n_features_in_)]
        input_features = list(input_features)
        if len(input_features) != self.n_features_in_:
            raise ValueError("input_features must match the number of fitted columns.")

        names = []
        for feature, cats in zip(input_features, self.categories_):
            names.extend(f"{feature}_{cat}" for cat in cats)
        return np.asarray(names, dtype=object)
