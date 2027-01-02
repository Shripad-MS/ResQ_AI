
import copy
import time
from pathlib import Path
import sys

import torch
import torch.nn as nn
from torch import optim
from torch.utils.data import DataLoader, WeightedRandomSampler
from torchvision import datasets, transforms
from torchvision.models import efficientnet_b0, EfficientNet_B0_Weights

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE))
from src.classification.config import TRAIN_DIR, VAL_DIR, MODEL_DIR, MODEL_PATH

MODEL_DIR.mkdir(parents=True, exist_ok=True)

OUTPUT = MODEL_PATH
ALLOWED = {"earthquake", "fire", "flood", "landslide", "normal"}
BATCH_SIZE = 16
MAX_EPOCHS = 5
TIME_LIMIT_SECONDS = 45 * 60
LR = 0.00005
SEED = 42

torch.manual_seed(SEED)
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
print("Device:", device)
if device.type == "cuda":
    print("GPU:", torch.cuda.get_device_name(0))

train_tf = transforms.Compose([
    transforms.RandomResizedCrop(224),
    transforms.RandomHorizontalFlip(),
    transforms.RandomRotation(10),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406],
                         [0.229, 0.224, 0.225]),
])
eval_tf = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(224),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406],
                         [0.229, 0.224, 0.225]),
])

# Keep only supported class folders when constructing ImageFolder datasets.
train_ds = datasets.ImageFolder(TRAIN_DIR, transform=train_tf)
val_ds = datasets.ImageFolder(VAL_DIR, transform=eval_tf)

train_keep = [i for i, (_, y) in enumerate(train_ds.samples)
              if train_ds.classes[y] in ALLOWED]
val_keep = [i for i, (_, y) in enumerate(val_ds.samples)
            if val_ds.classes[y] in ALLOWED]

from torch.utils.data import Subset

train_subset = Subset(train_ds, train_keep)
val_subset = Subset(val_ds, val_keep)

class_names = sorted(ALLOWED)
class_to_idx = {name: i for i, name in enumerate(class_names)}
print("Five-class order:", class_names)
print("Training images:", len(train_subset))
print("Validation images:", len(val_subset))

# Map original ImageFolder labels into the five-class label order.
train_labels = [
    class_to_idx[train_ds.classes[train_ds.samples[i][1]]]
    for i in train_keep
]
val_labels = [
    class_to_idx[val_ds.classes[val_ds.samples[i][1]]]
    for i in val_keep
]

class_counts = torch.bincount(
    torch.tensor(train_labels), minlength=len(class_names)
).float()
sample_weights = torch.tensor(
    [1.0 / class_counts[y].item() for y in train_labels],
    dtype=torch.double,
)
sampler = WeightedRandomSampler(
    sample_weights, num_samples=len(sample_weights), replacement=True
)

# Wrapper maps each original class index to the five-class label.
class RemappedSubset(torch.utils.data.Dataset):
    def __init__(self, subset, labels):
        self.subset = subset
        self.labels = labels

    def __len__(self):
        return len(self.subset)

    def __getitem__(self, index):
        image, _ = self.subset[index]
        return image, self.labels[index]

train_data = RemappedSubset(train_subset, train_labels)
val_data = RemappedSubset(val_subset, val_labels)

train_loader = DataLoader(
    train_data, batch_size=BATCH_SIZE, sampler=sampler,
    num_workers=0, pin_memory=(device.type == "cuda")
)
val_loader = DataLoader(
    val_data, batch_size=BATCH_SIZE, shuffle=False,
    num_workers=0, pin_memory=(device.type == "cuda")
)

# Fresh pretrained model with exactly five outputs.
model = efficientnet_b0(weights=EfficientNet_B0_Weights.DEFAULT)
model.classifier[1] = nn.Linear(
    model.classifier[1].in_features, len(class_names)
)
model.to(device)

criterion = nn.CrossEntropyLoss()
optimizer = optim.AdamW(model.parameters(), lr=LR, weight_decay=0.0001)
scheduler = optim.lr_scheduler.ReduceLROnPlateau(
    optimizer, mode="max", factor=0.5, patience=1
)

best_val = -1.0
best_state = copy.deepcopy(model.state_dict())
start = time.time()

for epoch in range(MAX_EPOCHS):
    if time.time() - start >= TIME_LIMIT_SECONDS:
        print("Time limit reached before next epoch.")
        break

    model.train()
    train_correct = 0
    train_total = 0
    train_loss = 0.0

    for images, labels in train_loader:
        images, labels = images.to(device), labels.to(device)
        optimizer.zero_grad(set_to_none=True)
        logits = model(images)
        loss = criterion(logits, labels)
        loss.backward()
        optimizer.step()

        train_loss += loss.item() * labels.size(0)
        train_correct += (logits.argmax(1) == labels).sum().item()
        train_total += labels.size(0)

    model.eval()
    val_correct = 0
    val_total = 0
    val_loss = 0.0

    with torch.inference_mode():
        for images, labels in val_loader:
            images, labels = images.to(device), labels.to(device)
            logits = model(images)
            loss = criterion(logits, labels)
            val_loss += loss.item() * labels.size(0)
            val_correct += (logits.argmax(1) == labels).sum().item()
            val_total += labels.size(0)

    train_acc = 100 * train_correct / max(train_total, 1)
    val_acc = 100 * val_correct / max(val_total, 1)
    print(
        f"Epoch {epoch + 1}/{MAX_EPOCHS} | "
        f"train loss {train_loss / max(train_total, 1):.4f} | "
        f"train acc {train_acc:.2f}% | "
        f"val loss {val_loss / max(val_total, 1):.4f} | "
        f"val acc {val_acc:.2f}%"
    )
    scheduler.step(val_acc)

    if val_acc > best_val:
        best_val = val_acc
        best_state = copy.deepcopy(model.state_dict())
        torch.save({
            "model_state_dict": best_state,
            "class_names": class_names,
            "num_classes": len(class_names),
            "best_val_accuracy": best_val,
        }, OUTPUT)
        print("Saved candidate:", OUTPUT)

    if time.time() - start >= TIME_LIMIT_SECONDS:
        print("Time limit reached.")
        break

print(f"Best candidate validation accuracy: {best_val:.2f}%")
print("Candidate checkpoint:", OUTPUT)
print("Original six-class checkpoints were not modified.")
