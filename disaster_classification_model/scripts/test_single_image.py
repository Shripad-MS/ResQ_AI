
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE_DIR))

from src.classification.inference import predict_image

if len(sys.argv) != 2:
    print(
        'Usage: python scripts/test_single_image.py "path\\to\\image.jpg"'
    )
    raise SystemExit(1)

result = predict_image(sys.argv[1])

print("\n========== ResQAI Prediction ==========")
print(f"Predicted class: {result['predicted_class']}")
print(f"Confidence: {result['confidence'] * 100:.2f}%")
print(f"Device: {result['device']}")

print("\nClass probabilities:")
for name, probability in result["probabilities"].items():
    print(f"{name:12s}: {probability * 100:.2f}%")
