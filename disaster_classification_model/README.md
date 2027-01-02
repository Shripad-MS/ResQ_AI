# ResQAI Disaster Image Classifier

Five-class EfficientNet-B0 classifier with a Streamlit demo, command-line inference, and a small FastAPI service. Class order is `earthquake`, `fire`, `flood`, `landslide`, `normal`.

## Requirements and environment

The project was inspected with Python 3.11.9. Python 3.11 is the verified environment for this API stage. Install the dependencies from this directory in the environment you intend to use:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

`requirements.txt` constrains NumPy below 2 for compatibility with the PyTorch 2.1 build present during the API verification. The model uses PyTorch and torchvision; Pillow decodes images. FastAPI, Uvicorn, and python-multipart run the upload API. `httpx` is used by the API tests. Streamlit, pandas, and scikit-learn support the existing dashboard and evaluation scripts.

The default checkpoint is `efficientnet_b0_five_class_candidate.pth` in this project directory, resolved relative to the Python source. Set `DISASTER_MODEL_PATH` to override it. The dataset defaults to `dataset/`; training and evaluation require their train/validation/test folders, while inference does not.

Check the selected interpreter and checkpoint before use:

```powershell
python --version
python -c "import sys, numpy, torch, torchvision; print(sys.executable); print('numpy', numpy.__version__); print('torch', torch.__version__); print('torchvision', torchvision.__version__)"
python -c "from src.classification.config import MODEL_PATH; print(MODEL_PATH, MODEL_PATH.is_file())"
```

## Classification API

From this directory, start the service on `http://127.0.0.1:8000`:

```powershell
python -m uvicorn api.main:app --host 127.0.0.1 --port 8000
```

- `GET /health` reports process liveness only.
- `GET /ready` loads or reuses the cached model and reports model readiness; it returns HTTP 503 when weights cannot be loaded.
- `POST /api/classify` accepts one multipart field named `file`. JPEG, PNG, and WebP image content are supported. The upload limit is 10 MB.

Check liveness/readiness and submit an image:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
Invoke-RestMethod http://127.0.0.1:8000/ready
curl.exe -X POST -F "file=@C:\path\to\image.jpg" http://127.0.0.1:8000/api/classify
```

Successful responses preserve the existing `predict_image()` fields: `predicted_class`, `confidence`, per-class `probabilities`, `device`, and `requires_review`. The review flag is based on the existing 0.70 confidence threshold; these model scores are not calibrated disaster risk or a guarantee of safety. Upload validation errors return a clear 4xx response. Readiness and inference failures return safe 503 messages without internal paths or tracebacks.

## API tests

With the project environment activated, run:

```powershell
python -m unittest discover -s tests -v
```

The API tests use FastAPI's in-process ASGI interface and stub model calls for request/error cases; the separate real checkpoint smoke test is run by requesting `/ready` or calling the inference CLI.

## Existing classifier tools

```powershell
python scripts\test_single_image.py "C:\path\to\image.jpg"
streamlit run dashboard\image_dashboard.py
```

Training and dataset evaluation are available in `scripts/` but are not required for inference or API startup. No dataset is included. The public API should be exposed only behind suitable operational controls if used beyond a local demonstration.
