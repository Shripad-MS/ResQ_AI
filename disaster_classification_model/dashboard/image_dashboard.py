
import io
import sys
from pathlib import Path

import pandas as pd
import streamlit as st
from PIL import Image

# Project configuration
BASE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE_DIR))

from src.classification.inference import predict_image, DEVICE, CLASS_NAMES

# Page configuration
st.set_page_config(
    page_title="ResQAI | AI Disaster Classifier",
    page_icon="🌍",
    layout="wide",
    initial_sidebar_state="expanded",
)

SUPPORTED = ["earthquake", "fire", "flood", "landslide", "normal"]

DISPLAY_NAMES = {
    "earthquake": "Earthquake",
    "fire": "Fire",
    "flood": "Flood",
    "landslide": "Landslide",
    "normal": "Normal",
}

ICONS = {
    "earthquake": "🌎",
    "fire": "🔥",
    "flood": "🌊",
    "landslide": "⛰️",
    "normal": "🌿",
}

# Custom dark AI theme
st.markdown(
    """
    <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');

    .stApp {
        background:
            radial-gradient(ellipse at top left, #10284a 0%, transparent 42%),
            #07111f;
        color: #edf4ff;
        font-family: 'Inter', sans-serif;
    }

    .block-container {
        max-width: 1400px;
        padding-top: 2rem;
        padding-bottom: 3rem;
    }

    [data-testid="stSidebar"] {
        background: #0b1728;
        border-right: 1px solid #20344f;
    }

    [data-testid="stMetric"] {
        background: linear-gradient(145deg, #132640, #0d1b2e);
        border: 1px solid #294463;
        padding: 18px;
        border-radius: 14px;
    }

    [data-testid="stMetricLabel"] {
        color: #9bb5d5;
    }

    [data-testid="stMetricValue"] {
        color: #f3f8ff;
    }

    .hero {
        padding: 26px;
        border: 1px solid #25476d;
        border-radius: 20px;
        background: linear-gradient(120deg, #122b49, #0c192c);
        margin-bottom: 24px;
    }

    .hero-label {
        color: #62b5ff;
        font-size: 0.8rem;
        font-weight: 700;
        letter-spacing: 2px;
        text-transform: uppercase;
    }

    .hero-title {
        color: #f2f7ff;
        font-size: clamp(2rem, 4vw, 3rem);
        font-weight: 800;
        margin: 8px 0;
    }

    .hero-subtitle {
        color: #a9bfdc;
        font-size: 1rem;
        margin-bottom: 0;
    }

    .result-card {
        background: linear-gradient(145deg, #142b46, #0c1a2b);
        border: 1px solid #2c4e72;
        border-radius: 18px;
        padding: 24px;
        margin: 8px 0 18px 0;
    }

    .result-label {
        color: #9bb5d5;
        font-size: 0.85rem;
        text-transform: uppercase;
        letter-spacing: 1.4px;
    }

    .result-value {
        color: #ffffff;
        font-size: 2rem;
        font-weight: 800;
        margin-top: 8px;
    }

    .small-note {
        color: #a9bfdc;
        font-size: 0.85rem;
    }

    div.stButton > button {
        background: linear-gradient(90deg, #1677e8, #299dff);
        color: white;
        border: 0;
        border-radius: 10px;
        font-weight: 700;
    }

    div.stButton > button:hover {
        border: 1px solid #70bdff;
        color: white;
    }

    hr {
        border-color: #203751;
    }
    </style>
    """,
    unsafe_allow_html=True,
)

# Header
st.markdown(
    """
    <div class="hero">
        <div class="hero-label">Computer Vision • AI Classification</div>
        <div class="hero-title">🌍 ResQAI</div>
        <p class="hero-subtitle">
            Intelligent disaster-scene image classification powered by
            EfficientNet-B0.
        </p>
    </div>
    """,
    unsafe_allow_html=True,
)

# Sidebar
with st.sidebar:
    st.markdown("## ⚙️ Model Console")
    st.success("Classifier ready")
    st.write("**Architecture:** EfficientNet-B0")
    st.write("**Supported classes:** 5")
    st.write(f"**Inference device:** {DEVICE}")
    st.write("**Input resolution:** 224 × 224")

    st.divider()
    st.markdown("### 🧠 Supported categories")

    for name in SUPPORTED:
        st.write(f"{ICONS[name]} {DISPLAY_NAMES[name]}")

    st.divider()
    st.caption(
        "ResQAI is a demonstration classifier, not a certified "
        "disaster-warning or emergency-response system."
    )

# Upload
st.markdown("## 📤 Analyze an Image")
st.write(
    "Upload a JPG, JPEG, PNG, or WEBP image to classify the scene."
)

uploaded = st.file_uploader(
    "Choose an image",
    type=["jpg", "jpeg", "png", "webp"],
)

if uploaded is None:
    st.info(
        "👆 Upload an image to start. For a meaningful evaluation, "
        "test images that were not used to train the model."
    )

else:
    try:
        image_bytes = uploaded.getvalue()

        with Image.open(io.BytesIO(image_bytes)) as source:
            image = source.convert("RGB")

        image_col, result_col = st.columns(
            [1.05, 0.95],
            gap="large",
        )

        with image_col:
            st.markdown("### 🖼️ Image Preview")
            st.image(image, use_container_width=True)
            st.caption(f"File: {uploaded.name}")
            st.caption(f"Dimensions: {image.width} × {image.height}")

        with st.spinner("🔎 Analyzing image..."):
            result = predict_image(image)

        prediction = result["predicted_class"]
        confidence = result["confidence"]
        probabilities = result["probabilities"]
        requires_review = result.get("requires_review", True)

        if prediction not in SUPPORTED:
            raise ValueError(f"Unexpected predicted class: {prediction}")

        with result_col:
            st.markdown("### 🎯 Classification Result")

            st.markdown(
                f"""
                <div class="result-card">
                    <div class="result-label">Predicted category</div>
                    <div class="result-value">
                        {ICONS[prediction]} {DISPLAY_NAMES[prediction]}
                    </div>
                </div>
                """,
                unsafe_allow_html=True,
            )

            st.metric("Model confidence", f"{confidence * 100:.2f}%")

            if requires_review:
                st.error(
                    "Manual review recommended: model confidence is "
                    "below the configured threshold."
                )
            else:
                st.warning(
                    "AI prediction only. High confidence does not "
                    "guarantee a correct classification."
                )

            st.caption(f"Processed using: {result['device']}")

        # Probability visualization
        st.divider()
        st.markdown("## 📊 Class Probability Analysis")
        st.caption(
            "These are the model's relative class probabilities, "
            "not calibrated disaster-risk probabilities."
        )

        visible_probabilities = {
            name: probabilities[name]
            for name in SUPPORTED
        }

        chart_data = pd.DataFrame(
            {
                "Category": [
                    DISPLAY_NAMES[name]
                    for name in visible_probabilities
                ],
                "Probability (%)": [
                    value * 100
                    for value in visible_probabilities.values()
                ],
            }
        ).set_index("Category")

        st.bar_chart(chart_data, y="Probability (%)")

        # Readable probability rows
        st.markdown("### Class scores")

        for name, value in sorted(
            visible_probabilities.items(),
            key=lambda item: item[1],
            reverse=True,
        ):
            st.write(
                f"{ICONS[name]} **{DISPLAY_NAMES[name]}** — "
                f"{value * 100:.2f}%"
            )
            st.progress(float(value))

        # Technical details
        with st.expander("🔬 Technical details"):
            st.write("Model: EfficientNet-B0")
            st.write("Checkpoint: five-class candidate")
            st.write("Predicted category:", prediction)
            st.write("Confidence:", f"{confidence * 100:.2f}%")
            st.write("Manual review recommended:", requires_review)
            st.write("Device:", result["device"])
            st.json(visible_probabilities)

        st.info(
            "Safety note: this classifier can make confident mistakes. "
            "Do not use it alone to determine whether a location is safe "
            "or whether emergency action is necessary."
        )

    except Exception as exc:
        st.error(f"Could not analyze this image: {exc}")

st.divider()
st.markdown(
    '<p class="small-note">ResQAI • AI-powered disaster image '
    'classification • Hackathon demonstration</p>',
    unsafe_allow_html=True,
)
