"""Stable import surface for the manual ML classes.

The implementations live in :mod:`backend.core`, but pickled estimators should
reference a stable top-level module instead of a notebook (``__main__``) or a
deep implementation path.  Importing this module makes the classes available as
``backend.ml_models.ManualKMeans`` / ``backend.ml_models.ManualKPrototypes`` and
rewrites ``__module__`` so pickle stores that path.
"""

from __future__ import annotations

try:
    from .core.clustering import (
        ManualKMeans,
        ManualKPrototypes,
        matching_dissimilarity,
        squared_euclidean,
    )
    from .core.preprocessing import (
        ManualOneHotEncoder,
        ManualRobustScaler,
        ManualStandardScaler,
    )
except ImportError:  # Allows `python ml_models.py` from the backend directory.
    from core.clustering import (  # type: ignore[no-redef]
        ManualKMeans,
        ManualKPrototypes,
        matching_dissimilarity,
        squared_euclidean,
    )
    from core.preprocessing import (  # type: ignore[no-redef]
        ManualOneHotEncoder,
        ManualRobustScaler,
        ManualStandardScaler,
    )

__all__ = [
    "ManualRobustScaler",
    "ManualStandardScaler",
    "ManualOneHotEncoder",
    "ManualKMeans",
    "ManualKPrototypes",
    "squared_euclidean",
    "matching_dissimilarity",
]

# Pickle records ``obj.__class__.__module__``.  Point it at this stable module
# so files can be loaded with ``pickle.load()`` outside the notebook process.
_PICKLE_MODULE = f"{__package__}.ml_models" if __package__ else "ml_models"
for _cls in (
    ManualRobustScaler,
    ManualStandardScaler,
    ManualOneHotEncoder,
    ManualKMeans,
    ManualKPrototypes,
):
    _cls.__module__ = _PICKLE_MODULE
del _cls, _PICKLE_MODULE
