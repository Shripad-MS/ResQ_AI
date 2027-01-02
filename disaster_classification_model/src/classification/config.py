"""Central paths for the disaster image classifier.

Set these optional environment variables before running a script:
* ``DISASTER_DATASET_DIR`` - directory containing train/, val/, and test/
* ``DISASTER_MODEL_PATH`` - trained EfficientNet checkpoint (.pth)
"""

import os
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATASET_DIR = Path(os.environ.get("DISASTER_DATASET_DIR", PROJECT_ROOT / "dataset"))
TRAIN_DIR = DATASET_DIR / "train"
VAL_DIR = DATASET_DIR / "val"
TEST_DIR = DATASET_DIR / "test"

MODEL_DIR = PROJECT_ROOT
MODEL_PATH = Path(
    os.environ.get(
        "DISASTER_MODEL_PATH",
        MODEL_DIR / "efficientnet_b0_five_class_candidate.pth",
    )
)
