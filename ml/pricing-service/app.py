"""
FastAPI service exposing the trained AiM regional pricing model.

The NestJS backend calls POST /predict when a brief is locked. An optional
shared secret (PRICING_API_KEY) guards the endpoint so only the backend can
reach it.

Run:  py -m uvicorn app:app --port 8001
"""

from __future__ import annotations

import os

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from estimator import PricingModel

MODEL_PATH = os.environ.get("PRICING_MODEL_PATH", "model.joblib")
API_KEY = os.environ.get("PRICING_API_KEY", "").strip()

app = FastAPI(title="AiM Pricing Model", version="2.0", description="UC-03 cost & duration estimation in PKR, trained on Pakistani market prices")
_model: PricingModel | None = None


@app.on_event("startup")
def _load() -> None:
    global _model
    _model = PricingModel(MODEL_PATH)


def require_key(x_api_key: str | None = Header(default=None)) -> None:
    if API_KEY and x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid pricing API key")


class BriefIn(BaseModel):
    title: str = ""
    description: str = ""
    deliverables: list[str] = Field(default_factory=list)
    techRequirements: list[str] = Field(default_factory=list)
    milestones: list[dict] = Field(default_factory=list)
    targetUsers: str | None = None
    platform: str | None = None


class LineItem(BaseModel):
    label: str
    cost: float
    days: float
    share: float


class EstimateOut(BaseModel):
    region: str
    currency: str
    pakistanCalibrated: bool
    skillTier: str
    platform: str
    category: str | None = None
    model: str | None = None
    minBudget: float
    maxBudget: float
    pointBudget: float
    estimatedDaysMin: int
    estimatedDaysMax: int
    regionalMultiplier: float
    detectedCapabilities: list[str]
    lineItems: list[LineItem]
    modelTrainedAt: str | None = None


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "modelLoaded": _model is not None,
        "model": _model.model_name if _model else None,
        "currency": _model.currency if _model else None,
        "modelTrainedAt": _model.trained_at if _model else None,
    }


@app.post("/predict", response_model=EstimateOut, dependencies=[Depends(require_key)])
def predict(brief: BriefIn) -> dict:
    if _model is None:
        raise HTTPException(status_code=503, detail="Model not loaded")
    return _model.estimate(brief.model_dump())
