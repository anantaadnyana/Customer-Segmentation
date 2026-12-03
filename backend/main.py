"""FastAPI application for the customer segmentation dashboard."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

try:
    from .config import FRONTEND_ORIGINS
    from .routers import clusters, health, legacy
    from .services.artifact_store import ArtifactLoadError, load_artifacts
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from config import FRONTEND_ORIGINS  # type: ignore[no-redef]
    from routers import clusters, health, legacy  # type: ignore[no-redef]
    from services.artifact_store import (  # type: ignore[no-redef]
        ArtifactLoadError,
        load_artifacts,
    )

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Do not crash the process when artifacts are missing.  /api/health must
    # still be reachable so the frontend can show a useful error.
    try:
        app.state.artifacts = load_artifacts()
        app.state.artifact_error = None
    except ArtifactLoadError as exc:
        app.state.artifacts = None
        app.state.artifact_error = str(exc)
        logger.error("Artifact loading failed: %s", exc)
    except Exception as exc:  # pragma: no cover - defensive
        app.state.artifacts = None
        app.state.artifact_error = f"Unexpected startup error: {exc}"
        logger.exception("Unexpected error while loading artifacts")

    yield


app = FastAPI(
    title="Customer Segmentation Clustering API",
    description=(
        "REST API for the customer segmentation dashboard: health, cluster "
        "summary, paginated clustered data, and single-customer prediction."
    ),
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    max_age=600,
)

app.include_router(health.router)
app.include_router(clusters.router)
app.include_router(legacy.router)


@app.get("/", include_in_schema=False)
def root() -> dict[str, str]:
    return {"service": "customer-segmentation-api", "docs": "/docs"}
