
from pathlib import Path
import sys
import torch
from torch import nn
from torch.utils.data import DataLoader
from torchvision import datasets, models, transforms
from sklearn.metrics import classification_report, confusion_matrix, accuracy_score

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE))
from src.classification.config import TEST_DIR, MODEL_PATH

CLASS_NAMES = ["earthquake", "fire", "flood", "landslide", "normal"]

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

transform = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(224),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    ),
])

test_dataset = datasets.ImageFolder(TEST_DIR, transform=transform)

# Keep only the five supported classes and remap their labels.
keep_indices = [
    i for i, (_, label) in enumerate(test_dataset.samples)
    if test_dataset.classes[label] in CLASS_NAMES
]

class_to_new = {name: i for i, name in enumerate(CLASS_NAMES)}
test_samples = [
    (test_dataset.samples[i][0],
     class_to_new[test_dataset.classes[test_dataset.samples[i][1]]])
    for i in keep_indices
]

test_dataset.samples = test_samples
test_dataset.imgs = test_samples
test_dataset.targets = [label for _, label in test_samples]
test_dataset.classes = CLASS_NAMES
test_dataset.class_to_idx = class_to_new

if not test_samples:
    raise RuntimeError(f"No eligible test images found in {TEST_DIR}")

loader = DataLoader(
    test_dataset,
    batch_size=16,
    shuffle=False,
    num_workers=0
)

checkpoint = torch.load(MODEL_PATH, map_location=device, weights_only=False)

model = models.efficientnet_b0(weights=None)
model.classifier[1] = nn.Linear(
    model.classifier[1].in_features, len(CLASS_NAMES)
)
model.load_state_dict(checkpoint["model_state_dict"])
model.to(device)
model.eval()

y_true, y_pred = [], []

with torch.no_grad():
    for images, labels in loader:
        images = images.to(device)
        outputs = model(images)
        predictions = outputs.argmax(dim=1).cpu().tolist()
        y_pred.extend(predictions)
        y_true.extend(labels.tolist())

print("\nDevice:", device)
print("Test images evaluated:", len(y_true))
print(f"Test accuracy: {accuracy_score(y_true, y_pred) * 100:.2f}%")

print("\nClassification report:")
print(classification_report(
    y_true,
    y_pred,
    labels=list(range(len(CLASS_NAMES))),
    target_names=CLASS_NAMES,
    digits=4,
    zero_division=0
))

print("Confusion matrix (rows=true, columns=predicted):")
print(confusion_matrix(
    y_true, y_pred, labels=list(range(len(CLASS_NAMES)))
))
