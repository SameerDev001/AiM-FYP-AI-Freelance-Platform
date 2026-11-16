"""
Train and compare three regressors for AiM's Pakistani cost & duration model:

  1. Ridge regression        (linear baseline on log price)
  2. Random forest           (bagged trees)
  3. Histogram gradient boosting (boosted trees)

Each predicts log(price PKR) and log(duration days). They are compared on a
held-out test set, with 5-fold cross-validation on the training set, and on a
market check against the published Pakistani price observations
(market_data/pk_price_observations.csv). The best model by cross-validated
MAPE is saved for serving, together with an uncertainty band taken from its
test residuals.

Usage:  py train.py --data dataset.csv --out model.joblib
"""

from __future__ import annotations

import argparse
import json
import random
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from joblib import dump
from sklearn.base import clone
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from features import FEATURE_COLUMNS, extract_features
from generate_dataset import make_brief
from market import CATEGORIES, CURRENCY, REGION, observations

CANDIDATES = {
    "ridge": lambda seed: make_pipeline(StandardScaler(), Ridge(alpha=1.0)),
    "random_forest": lambda seed: RandomForestRegressor(
        n_estimators=300, min_samples_leaf=3, max_features=0.5, n_jobs=-1, random_state=seed),
    "gradient_boosting": lambda seed: HistGradientBoostingRegressor(
        max_iter=500, learning_rate=0.05, max_leaf_nodes=31, min_samples_leaf=20,
        l2_regularization=1.0, random_state=seed),
}
LABELS = {"ridge": "Ridge regression", "random_forest": "Random forest", "gradient_boosting": "Gradient boosting"}


def metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    ape = np.abs(y_pred - y_true) / y_true
    return {
        "mae": round(float(mean_absolute_error(y_true, y_pred)), 1),
        "rmse": round(float(np.sqrt(mean_squared_error(y_true, y_pred))), 1),
        "r2": round(float(r2_score(y_true, y_pred)), 4),
        "mape_pct": round(float(ape.mean() * 100), 2),
        "median_ape_pct": round(float(np.median(ape) * 100), 2),
        "within_20pct": round(float((ape <= 0.20).mean() * 100), 1),
    }


def cv_mape(make, X: np.ndarray, y_log: np.ndarray, seed: int) -> tuple[float, float]:
    scores = []
    for tr, va in KFold(n_splits=5, shuffle=True, random_state=seed).split(X):
        m = make(seed).fit(X[tr], y_log[tr])
        pred, true = np.exp(m.predict(X[va])), np.exp(y_log[va])
        scores.append(float(np.mean(np.abs(pred - true) / true) * 100))
    return round(float(np.mean(scores)), 2), round(float(np.std(scores)), 2)


def market_check(model, seed: int, per_obs: int = 40) -> dict:
    """
    For every published observation, price `per_obs` briefs of that category,
    scope and platform and see whether the median falls inside the published
    band. Point prices get +/-25%. This compares the model with what Pakistani
    vendors actually list, not with its own training labels.
    """
    rng = random.Random(seed)
    rows = []
    for ob in observations():
        if ob["category"] not in CATEGORIES:
            continue
        X = []
        for _ in range(per_obs):
            brief, _c = make_brief(rng, ob["category"], ob["scope"], ob["platform"])
            f = extract_features(brief)
            X.append([float(f[c]) for c in FEATURE_COLUMNS])
        median = float(np.median(np.exp(model.predict(np.array(X)))))
        lo, hi = ob["lo"], ob["hi"]
        if lo == hi:
            lo, hi = lo * 0.75, hi * 1.25
        gap = 0.0 if lo <= median <= hi else (lo - median) / lo if median < lo else (median - hi) / hi
        rows.append({"id": ob["id"], "category": ob["category"], "scope": ob["scope"], "platform": ob["platform"],
                     "provider": ob["provider"], "published_min": ob["lo"], "published_max": ob["hi"],
                     "model_median": round(median, -3), "inside": bool(gap == 0.0), "gap_pct": round(100 * gap, 1)})
    hits = sum(r["inside"] for r in rows)
    near = sum(r["gap_pct"] <= 25 for r in rows)
    return {"observations": len(rows), "inside": hits, "hit_rate_pct": round(100 * hits / len(rows), 1),
            "within_25pct_of_band": near, "near_rate_pct": round(100 * near / len(rows), 1), "rows": rows}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="dataset.csv")
    ap.add_argument("--out", default="model.joblib")
    ap.add_argument("--metrics", default="metrics.json")
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    df = pd.read_csv(args.data)
    X = df[FEATURE_COLUMNS].to_numpy(dtype=float)
    yp = np.log(df["price_pkr"].to_numpy(dtype=float))
    yd = np.log(df["duration_days"].to_numpy(dtype=float))
    X_tr, X_te, yp_tr, yp_te, yd_tr, yd_te = train_test_split(X, yp, yd, test_size=0.2, random_state=args.seed)
    print(f"{len(df)} briefs: {len(X_tr)} train, {len(X_te)} test\n")

    results, fitted = {}, {}
    for key, make in CANDIDATES.items():
        cost_model = make(args.seed).fit(X_tr, yp_tr)
        dur_model = make(args.seed).fit(X_tr, yd_tr)
        cost = metrics(np.exp(yp_te), np.exp(cost_model.predict(X_te)))
        dur = metrics(np.exp(yd_te), np.exp(dur_model.predict(X_te)))
        cv_mean, cv_std = cv_mape(make, X_tr, yp_tr, args.seed)
        market = market_check(cost_model, args.seed)
        results[key] = {"name": LABELS[key], "cost": cost, "duration": dur,
                        "cv_cost_mape_pct": cv_mean, "cv_cost_mape_std": cv_std, "market_check": market}
        fitted[key] = (cost_model, dur_model)
        print(f"{LABELS[key]:<18} cost MAE PKR {cost['mae']:>9,.0f}  MAPE {cost['mape_pct']:5.2f}%  R2 {cost['r2']:.3f}  "
              f"within20 {cost['within_20pct']:5.1f}%  CV MAPE {cv_mean:5.2f}+/-{cv_std:.2f}  "
              f"market {market['inside']}/{market['observations']} in, {market['within_25pct_of_band']} near  | days MAPE {dur['mape_pct']:5.2f}%")

    best = min(results, key=lambda k: (results[k]["cv_cost_mape_pct"], -results[k]["market_check"]["hit_rate_pct"]))
    cost_model, dur_model = fitted[best]
    print(f"\nSelected: {LABELS[best]} (lowest cross-validated MAPE)")

    # Uncertainty band from the chosen model's test residuals (10th-90th pct).
    resid = yp_te - cost_model.predict(X_te)
    band = (float(np.exp(np.quantile(resid, 0.10))), float(np.exp(np.quantile(resid, 0.90))))
    d_resid = yd_te - dur_model.predict(X_te)
    d_band = (float(np.exp(np.quantile(d_resid, 0.10))), float(np.exp(np.quantile(d_resid, 0.90))))
    print(f"Price band x{band[0]:.2f} to x{band[1]:.2f}; duration band x{d_band[0]:.2f} to x{d_band[1]:.2f}")

    # Refit the chosen model on all data for serving.
    cost_final = clone(cost_model).fit(X, yp)
    dur_final = clone(dur_model).fit(X, yd)

    trained_at = datetime.now(timezone.utc).isoformat()
    dump({
        "cost_model": cost_final, "duration_model": dur_final, "model_name": LABELS[best], "model_key": best,
        "feature_columns": FEATURE_COLUMNS, "target": "log", "price_band": band, "duration_band": d_band,
        "region": REGION, "currency": CURRENCY, "trained_at": trained_at, "n_samples": int(len(df)),
    }, args.out)

    report = {
        "trained_at": trained_at, "region": REGION, "currency": CURRENCY,
        "n_samples": int(len(df)), "n_train": int(len(X_tr)), "n_test": int(len(X_te)),
        "selected_model": best, "selection_rule": "lowest 5-fold cross-validated cost MAPE",
        "price_band": [round(b, 3) for b in band], "duration_band": [round(b, 3) for b in d_band],
        "models": results,
    }
    with open(args.metrics, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"Saved model -> {args.out}\nSaved metrics -> {args.metrics}")


if __name__ == "__main__":
    main()
