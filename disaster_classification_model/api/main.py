"""Small FastAPI wrapper around the existing classifier inference function."""

import io
import logging
import threading

from fastapi import FastAPI, File, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

from src.classification.inference import get_model, predict_image

logger = logging.getLogger(__name__)
app = FastAPI(title="ResQAI Classification API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5500"],
    allow_methods=["POST"],
    allow_headers=["Content-Type"],
)
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
SUPPORTED_FORMATS = {"JPEG", "PNG", "WEBP"}
_model_lock = threading.Lock()


@app.get("/health")
async def health():
    """Report process liveness without implying model readiness."""
    return {"status": "ok"}


@app.get("/ready")
async def ready():
    """Load the cached model if needed and report whether inference is available."""
    try:
        await run_in_threadpool(_get_model_safely)
    except Exception:
        logger.exception("Classifier model readiness check failed")
        raise HTTPException(status_code=503, detail="Classifier model is not ready.") from None
    return {"status": "ready"}


def _get_model_safely():
    with _model_lock:
        return get_model()


def _decode_image(content: bytes) -> Image.Image:
    try:
        with Image.open(io.BytesIO(content)) as source:
            image_format = source.format
            if image_format not in SUPPORTED_FORMATS:
                raise HTTPException(
                    status_code=415,
                    detail="Unsupported image format. Upload a JPEG, PNG, or WebP image.",
                )
            source.verify()
        with Image.open(io.BytesIO(content)) as source:
            image = source.convert("RGB")
            image.load()
            return image
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="The uploaded file is not a valid image.") from exc


@app.post("/api/classify")
async def classify(file: UploadFile = File(...)):
    """Decode and classify one bounded JPEG, PNG, or WebP upload."""
    try:
        content = await file.read(MAX_UPLOAD_BYTES + 1)
    finally:
        await file.close()
    if not content:
        raise HTTPException(status_code=400, detail="An image file is required.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds the 10 MB upload limit.")

    image = _decode_image(content)
    try:
        # Serialize model calls for this local single-process demo.
        return await run_in_threadpool(_predict_safely, image)
    except Exception:
        logger.exception("Classifier inference failed")
        raise HTTPException(status_code=503, detail="Classification is temporarily unavailable.") from None


def _predict_safely(image: Image.Image):
    with _model_lock:
        return predict_image(image)
