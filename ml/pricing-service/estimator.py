"""
Turn a locked brief into a Pakistani cost & duration estimate using the trained
model, including the per-deliverable line-item breakdown (FR-CST-02).
"""

from __future__ import annotations

import math

import numpy as np
from joblib import load

from features import (
    FEATURE_COLUMNS,
    FLAG_KEYWORDS,
    FLAG_NAMES,
    FILLER_DELIVERABLE,
    _has,
    detect_category,
    detect_flags,
    detect_platform,
    extract_features,
)
from market import CURRENCY, REGION, category_bounds, skill_tier

# Extra effort weight a deliverable carries when it names a heavy capability.
HEAVY = {"ai_ml": 2.0, "realtime": 1.0, "online_payments": 0.8, "integrations": 0.6, "maps_geo": 0.6,
         "messaging": 0.6, "admin_panel": 0.5, "reporting": 0.3, "offline": 0.6}
MIN_DAYS = 2


def round_pkr(n: float) -> int:
    """Quotes in Pakistan are given in round thousands."""
    return int(round(n / 1000.0) * 1000) if n >= 1000 else int(round(n))


class PricingModel:
    """Loads the trained artifact once and produces estimates."""

    def __init__(self, path: str):
        a = load(path)
        if a.get("feature_columns") != FEATURE_COLUMNS:
            raise RuntimeError("Model feature columns differ from the current feature extractor. Retrain the model.")
        self.cost_model = a["cost_model"]
        self.duration_model = a["duration_model"]
        self.model_name = a.get("model_name", "unknown")
        self.price_band = tuple(a.get("price_band", (0.85, 1.15)))
        self.duration_band = tuple(a.get("duration_band", (0.9, 1.2)))
        self.region = a.get("region", REGION)
        self.currency = a.get("currency", CURRENCY)
        self.trained_at = a.get("trained_at")

    def estimate(self, brief: dict) -> dict:
        feats = extract_features(brief)
        x = np.array([[float(feats[c]) for c in FEATURE_COLUMNS]])
        category = detect_category(brief)
        platform = detect_platform(brief)
        flags = detect_flags(brief)

        price = math.exp(float(self.cost_model.predict(x)[0]))
        lo_bound, hi_bound = category_bounds(category, platform)
        price = min(max(price, lo_bound), hi_bound)  # never outside the category's market
        days = max(float(MIN_DAYS), math.exp(float(self.duration_model.predict(x)[0])))

        lo_b, hi_b = self.price_band
        point = round_pkr(price)
        return {
            "region": self.region,
            "currency": self.currency,
            "pakistanCalibrated": True,
            "skillTier": skill_tier(category, price, bool(flags["ai_ml"])),
            "platform": platform,
            "category": category,
            "model": self.model_name,
            "minBudget": min(point, round_pkr(price * lo_b)),
            "maxBudget": max(point, round_pkr(price * hi_b)),
            "pointBudget": point,
            "estimatedDaysMin": max(1, math.floor(days * self.duration_band[0])),
            "estimatedDaysMax": max(MIN_DAYS, math.ceil(days * self.duration_band[1])),
            "regionalMultiplier": 1.0,  # prices are already Pakistani market prices
            "detectedCapabilities": [n for n in FLAG_NAMES if flags[n]],
            "lineItems": _line_items(brief, point, days),
            "modelTrainedAt": self.trained_at,
        }


def _weight(text: str) -> float:
    if FILLER_DELIVERABLE.match(text.strip()):
        return 0.3
    lowered = text.lower()
    return 1.0 + sum(w for n, w in HEAVY.items() if _has(lowered, FLAG_KEYWORDS[n]))


def _line_items(brief: dict, total: int, days: float) -> list[dict]:
    """Split the total across deliverables by effort weight; costs add up exactly."""
    deliverables = [str(d) for d in (brief.get("deliverables") or []) if str(d).strip()]
    if not deliverables:
        return [{"label": "Whole project", "cost": total, "days": round(days, 1), "share": 1.0}]
    weights = [_weight(d) for d in deliverables]
    tw = sum(weights)
    costs = [round_pkr(total * w / tw) for w in weights]
    costs[int(np.argmax(weights))] += total - sum(costs)  # absorb rounding so the sum is exact
    return [
        {"label": d, "cost": c, "days": round(days * w / tw, 1), "share": round(w / tw, 4)}
        for d, w, c in zip(deliverables, weights, costs)
    ]
