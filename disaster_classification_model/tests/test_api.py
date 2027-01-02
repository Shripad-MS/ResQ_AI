"""API behavior tests, using the app in-process without starting a server."""

import io
import asyncio
import unittest
from unittest.mock import patch

import httpx
from PIL import Image

from api.main import MAX_UPLOAD_BYTES, app

if hasattr(asyncio, "WindowsSelectorEventLoopPolicy"):
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


class ClassificationApiTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.transport = httpx.ASGITransport(app=app)
        self.client = httpx.AsyncClient(transport=self.transport, base_url="http://test")

    async def asyncTearDown(self):
        await self.client.aclose()

    @staticmethod
    def png_bytes():
        image = Image.new("RGB", (64, 48), (90, 120, 150))
        output = io.BytesIO()
        image.save(output, format="PNG")
        return output.getvalue()

    async def test_health_reports_liveness(self):
        response = await self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})

    async def test_cors_allows_only_configured_local_frontend_origin(self):
        allowed = await self.client.get("/health", headers={"Origin": "http://127.0.0.1:5500"})
        denied = await self.client.get("/health", headers={"Origin": "http://localhost:5500"})
        self.assertEqual(allowed.headers.get("access-control-allow-origin"), "http://127.0.0.1:5500")
        self.assertNotIn("access-control-allow-origin", denied.headers)

    async def test_ready_reports_model_available(self):
        with patch("api.main.get_model", return_value=object()):
            response = await self.client.get("/ready")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ready"})

    async def test_ready_hides_model_loading_failure(self):
        with patch("api.main.get_model", side_effect=RuntimeError("private path /secret/model.pth")):
            response = await self.client.get("/ready")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "Classifier model is not ready."})
        self.assertNotIn("/secret", response.text)

    async def test_missing_image_is_rejected(self):
        response = await self.client.post("/api/classify")
        self.assertEqual(response.status_code, 422)

    async def test_invalid_content_is_rejected(self):
        response = await self.client.post("/api/classify", files={"file": ("image.png", b"not image", "image/png")})
        self.assertEqual(response.status_code, 400)

    async def test_corrupt_image_is_rejected(self):
        response = await self.client.post("/api/classify", files={"file": ("image.png", b"\x89PNG\r\n\x1a\ncorrupt", "image/png")})
        self.assertEqual(response.status_code, 400)

    async def test_unsupported_decodable_format_is_rejected(self):
        bmp = io.BytesIO()
        Image.new("RGB", (8, 8)).save(bmp, format="BMP")
        response = await self.client.post("/api/classify", files={"file": ("image.bmp", bmp.getvalue(), "image/bmp")})
        self.assertEqual(response.status_code, 415)

    async def test_oversized_upload_is_rejected(self):
        response = await self.client.post("/api/classify", files={"file": ("large.png", b"x" * (MAX_UPLOAD_BYTES + 1), "image/png")})
        self.assertEqual(response.status_code, 413)

    async def test_successful_classification_returns_existing_prediction_shape(self):
        result = {
            "predicted_class": "flood",
            "confidence": 0.8,
            "probabilities": {"earthquake": 0.05, "fire": 0.05, "flood": 0.8, "landslide": 0.05, "normal": 0.05},
            "device": "cpu",
            "requires_review": False,
        }
        with patch("api.main.predict_image", return_value=result) as predict:
            response = await self.client.post("/api/classify", files={"file": ("scene.png", self.png_bytes(), "image/png")})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), result)
        predict.assert_called_once()

    async def test_inference_failure_is_safe(self):
        with patch("api.main.predict_image", side_effect=RuntimeError("private internal error")):
            response = await self.client.post("/api/classify", files={"file": ("scene.png", self.png_bytes(), "image/png")})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "Classification is temporarily unavailable."})
        self.assertNotIn("private internal error", response.text)


if __name__ == "__main__":
    unittest.main()
