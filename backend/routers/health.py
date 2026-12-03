"""Health-check endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

try:
    from ..config import MODEL_PATH
    from ..schemas import HealthResponse
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from config import MODEL_PATH  # type: ignore[no-redef]
    from schemas import HealthResponse  # type: ignore[no-redef]

router = APIRouter(prefix="/api", tags=["health"])


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={503: {"model": HealthResponse}},
)
def health(request: Request):
    artifacts = getattr(request.app.state, "artifacts", None)
    error = getattr(request.app.state, "artifact_error", None)

    if artifacts is None or error:
        payload = {
            "status": "error",
            "model_loaded": False,
            "summary_loaded": False,
            "data_loaded": False,
            "artifact_file": MODEL_PATH.name,
            "detail": error or "Artifacts have not been loaded",
        }
        return JSONResponse(status_code=503, content=payload)

    return {
        "status": "ok",
        "model_loaded": True,
        "summary_loaded": bool(artifacts.summary),
        "data_loaded": not artifacts.dataframe.empty,
        "model_type": artifacts.model_type,
        "k": artifacts.k,
        "n_rows": int(len(artifacts.dataframe)),
        "artifact_file": artifacts.model_path.name,
        "generated_at": artifacts.generated_at,
    }
