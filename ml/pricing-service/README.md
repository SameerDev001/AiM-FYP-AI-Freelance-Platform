# AiM Pricing Model (UC-03 Cost and Duration Estimation)

This service estimates the cost (in PKR) and duration of a locked project brief. AiM trains and serves the model itself, so no third-party API is involved. The model is trained on prices from the Pakistani software market, specifically the local freelancer and small-team market that AiM serves. Export rates that Pakistani developers charge foreign clients on Upwork are not used.

## Why v2

Version 1 priced projects in USD from global freelance rates of $13 to $36 an hour, then converted the result to PKR. Its keyword rules also turned on expensive features from ordinary words such as "model", "live", "manage" and "REST API". As a result, a five-module hotel management system from a real AiM brief was priced at about **PKR 8.5 to 9.7 lac**. Published Pakistani prices for comparable systems are between PKR 1 lac and 4 lac.

Version 2 prices the same brief at **PKR 91,000 to 142,000** (most likely PKR 112,000), taking 10 to 18 working days.

## Pipeline

```
market_data/*.csv ──► generate_dataset.py ──► train.py (3 models) ──► model.joblib ──► app.py /predict
 (published PK prices)  (8,000 briefs in PKR)   (compare, pick best)                  (estimator.py)
```

1. **Market data** (`market_data/`)
   - `pk_price_observations.csv` holds 36 published one-time build prices from Pakistani vendors, agencies and freelancers. Each row has its source URL and what was priced.
   - `pk_market_ranges.csv` holds a PKR price band for each of the 12 project categories at each of the 3 scopes. Each band lists the observations it is built from.
     - Rows marked `derived=1` cover categories with no published Pakistani list price: hotel, clinic, LMS, marketplace and basic CRM.
     - These derived bands are analogues of the nearest published categories, and the note column says which ones.
   - `pk_hourly_rates.csv` holds Pakistani hourly rates and salary-equivalent rates. They are used to turn a price into effort hours and a duration.
2. **Features** (`features.py`)
   - Detects the project category (hotel, school, POS, ERP and so on), the number of user roles, the platform, scope hints ("simple", "multi-branch") and 15 capabilities.
   - Matches whole words only, so ordinary wording does not turn on expensive capabilities.
   - Ignores filler deliverables such as "Web browser interface".
   - The same code runs during training and serving.
3. **Dataset** (`generate_dataset.py`)
   - Builds 8,000 realistic briefs across categories, scopes and platforms, written the way the scoping chat writes deliverables.
   - Each label is placed inside its category's market band according to how much the brief asks for: the number of modules, heavy features such as AI or real-time, multi-branch support and the number of roles.
   - Log-normal noise (σ = 0.12) is added to the label.
   - The models never see the scope or the band. They have to infer the price from the brief.
4. **Training** (`train.py`) trains three regressors on log(price) and log(days), then compares them:
   - on a held-out 20% test set;
   - with 5-fold cross-validation;
   - with a **market check** against the published observations.
5. **Serving** (`estimator.py`, `app.py`) adds three things to the model's price:
   - a min/max range taken from the chosen model's real test errors (10th to 90th percentile);
   - a guard that keeps the price inside its category's overall market range;
   - a per-deliverable cost breakdown that adds up exactly to the total.

## Model comparison (latest run, see `metrics.json`)

| Model | MAE (PKR) | RMSE (PKR) | R² | MAPE | Within ±20% | 5-fold CV MAPE | Market check: inside published band | Duration MAPE |
|---|---|---|---|---|---|---|---|---|
| Ridge regression | 75,278 | 173,908 | 0.834 | 17.9% | 64.9% | 17.8% ± 0.4 | 18/36 (27 within 25%) | 22.2% |
| Random forest | 53,097 | 100,965 | 0.944 | 14.5% | 74.2% | 14.4% ± 0.2 | 21/36 (27 within 25%) | 18.0% |
| **Gradient boosting** (selected) | **48,480** | **89,924** | **0.956** | **13.6%** | **76.7%** | **13.4% ± 0.4** | 19/36 (27 within 25%) | **17.8%** |

**Selection rule:** the model with the lowest cross-validated cost MAPE wins. Gradient boosting wins on every error metric. Random forest lands inside two more published bands, but the gap is small, and both tree models clearly beat the linear baseline. The non-linear effects matter: a mobile app's premium shrinks as a system gets larger, and heavy features add more to some categories than others.

### What the metrics mean

- **MAE, RMSE, R², MAPE and CV** measure how well each model learned the market-derived labels. Low numbers here mean the model is accurate against the Pakistani bands, not that it is accurate on real transactions.
- **The market check** is the comparison with reality. For each published price, the trained model prices 40 matching briefs, and the check asks whether their median falls inside the published band. Point prices get a ±25% allowance.

### Market check results

- **Overall:** 19 of the 36 published prices fall inside their band, and 27 are within 25% of it.
- **Conflicting sources:** some misses are cases where two sources disagree. A basic website is listed at PKR 15k to 40k by one source and PKR 49k to 69k by another, and no single price can sit inside both.
- **Agency mobile guides:** most of the rest come from agency mobile-app guides, which price apps at 3 to 8 times what the same type of web project costs. AiM deliberately prices at freelancer level, using a 1.8× mobile multiplier backed by same-vendor evidence.

### Known limits

- No public dataset of completed Pakistani freelance transactions exists. The observations are published list prices.
- The training labels come from bands, so they are an initialisation dataset (SRS ASM-04).
- The serving code is built to retrain on AiM's own verified contract prices once those exist. That data should replace `pk_market_ranges.csv` as the source of the labels.

## Setup (Windows, Python 3.11+)

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

## Train and test

```powershell
$env:LOKY_MAX_CPU_COUNT = 4   # silences a harmless joblib warning on Windows
.\.venv\Scripts\python.exe generate_dataset.py --rows 8000 --out dataset.csv
.\.venv\Scripts\python.exe train.py --data dataset.csv --out model.joblib
.\.venv\Scripts\python.exe test_pricing.py
```

`test_pricing.py` prices real locked briefs from AiM (a hotel system, a school system and an Android health app) and checks that each lands in its Pakistani market range. It also checks that the old false triggers ("data model", "go live", "REST API", "manage") stay off.

## Run the service

```powershell
.\.venv\Scripts\python.exe -m uvicorn app:app --port 8001
```

- **API key:** set `PRICING_API_KEY` to require an `x-api-key` header. The NestJS backend sends the same value.
- **Health check:** `GET /health` reports the loaded model, its currency (PKR) and when it was trained.

## Backend integration

- **Response:** the NestJS `pricing` module calls `POST /predict` and receives PKR amounts.
- **Old estimates:** estimates stored by v1 have currency USD. They are recomputed the next time they are opened, and the client is asked to acknowledge the new figure.
- **Fallback:** if this service is down, `backend/src/modules/pricing/fallback-estimator.ts` gives a rule-based PKR estimate from the same market bands, labelled as a fallback (FR-CST-06).

## Files

| File | Purpose |
|------|---------|
| `market_data/pk_price_observations.csv` | Published Pakistani prices with sources |
| `market_data/pk_market_ranges.csv` | PKR band per category and scope (label source) |
| `market_data/pk_hourly_rates.csv` | Pakistani hourly rates (duration) |
| `market.py` | Loads the market data, platform multiplier, tiers, duration |
| `features.py` | Brief to feature vector (shared by training and serving) |
| `generate_dataset.py` | Builds the training briefs and labels |
| `train.py` | Trains and compares Ridge, Random forest and Gradient boosting |
| `estimator.py` | Loads the model and builds the estimate and line items |
| `app.py` | FastAPI service |
| `test_pricing.py` | Pipeline checks (`py test_pricing.py`) |
| `metrics.json` | Full comparison report, including each market-check row (generated) |
