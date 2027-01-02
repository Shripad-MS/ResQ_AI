from pathlib import Path

import torch
import torch.nn as nn
from PIL import Image
from torchvision import transforms
from torchvision.models import efficientnet_b0

from .config import MODEL_PATH

CLASS_NAMES = ["earthquake", "fire", "flood", "landslide", "normal"]
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")

IMAGE_TRANSFORM = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(224),
    transforms.ToTensor(),
    transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
])


def load_model():
    if not MODEL_PATH.is_file():
        raise FileNotFoundError(
            f"Model checkpoint not found: {MODEL_PATH}. "
            "Set DISASTER_MODEL_PATH or place it in the project root."
        )
    model = efficientnet_b0(weights=None)
    model.classifier[1] = nn.Linear(model.classifier[1].in_features, len(CLASS_NAMES))
    checkpoint = torch.load(MODEL_PATH, map_location=DEVICE, weights_only=False)
    model.load_state_dict(checkpoint["model_state_dict"])
    return model.to(DEVICE).eval()


_model = None


def get_model():
    global _model
    if _model is None:
        _model = load_model()
    return _model


def predict_image(image_input):
    """Classify a filepath or PIL image and return probabilities."""
    if isinstance(image_input, (str, Path)):
        image_path = Path(image_input)
        if not image_path.is_file():
            raise FileNotFoundError(f"Image not found: {image_path}")
        with Image.open(image_path) as source:
            image = source.convert("RGB")
            image.load()
    elif isinstance(image_input, Image.Image):
        image = image_input.convert("RGB")
    else:
        raise TypeError("Input must be an image filepath or PIL Image.")

    tensor = IMAGE_TRANSFORM(image).unsqueeze(0).to(DEVICE)
    with torch.inference_mode():
        probabilities = torch.softmax(get_model()(tensor), dim=1)[0]
    index = int(probabilities.argmax().item())
    confidence = float(probabilities[index].item())
    return {
        "predicted_class": CLASS_NAMES[index],
        "confidence": round(confidence, 6),
        "probabilities": {
            name: round(float(probabilities[i].item()), 6)
            for i, name in enumerate(CLASS_NAMES)
        },
        "device": str(DEVICE),
        "requires_review": confidence < 0.70,
    }
