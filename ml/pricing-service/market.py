"""
Pakistani market knowledge for AiM cost & duration estimation (UC-03).

Everything numeric here comes from `market_data/`:

* `pk_price_observations.csv` - published one-time build prices from Pakistani
  vendors, agencies and freelancers, each with its source URL.
* `pk_market_ranges.csv`      - the PKR price band per project category and
  scope, built from those observations (rows marked `derived` are analogues for
  categories with no published Pakistani list price).
* `pk_hourly_rates.csv`       - Pakistani hourly rates, used to turn a price
  into effort hours and a duration.

Prices are PKR, one-time builds, for the local freelancer / small-team market
that AiM serves (not export rates charged to foreign clients on Upwork).
"""

from __future__ import annotations

import csv
import math
import os
from functools import lru_cache

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(HERE, "market_data")

REGION = "PK"
CURRENCY = "PKR"

CATEGORIES = [
    "website", "ecommerce", "booking", "custom_app", "pos_inventory", "school",
    "hotel", "clinic", "lms", "crm", "erp", "marketplace",
]
SCOPES = ["basic", "standard", "advanced"]

# Web is the baseline. Evidence for a mobile app:
#   same vendor:   CodeForge school app PKR 280k vs basic school system 220k -> 1.27x (O22/O19)
#   across guides: simple mobile app PKR 150k-600k (O24/O25) vs small custom web
#                  app PKR 70k-170k -> about 2.2x to 3.5x
# The geometric mean of the two kinds of evidence is about 1.9x; AiM targets the
# freelancer market, which sits nearer the same-vendor figure, so mobile = 1.8x.
# Web + mobile shares one backend: 1 + 1.8 * 0.78 = 2.4x.
PLATFORM_MULTIPLIER = {"web": 1.0, "mobile": 1.8, "both": 2.4}
# On large systems the business logic dominates and the mobile client is a
# smaller share of the work: a full ERP with a mobile app is listed at PKR
# 0.8M-3M (O36), the same band as the web ERP (O33). So the mobile premium
# shrinks from 100% at PKR 200k (web price) to 25% at PKR 2M and above.
PLATFORM_TAPER = (200_000.0, 2_000_000.0, 0.25)


def platform_factor(platform: str, web_price: float) -> float:
    m = PLATFORM_MULTIPLIER.get(platform, 1.0)
    lo, hi, floor = PLATFORM_TAPER
    if web_price <= lo:
        share = 1.0
    elif web_price >= hi:
        share = floor
    else:
        share = 1.0 - (1.0 - floor) * math.log(web_price / lo) / math.log(hi / lo)
    return 1.0 + (m - 1.0) * share


# Blended hourly rates (PKR) for the local freelancer / small-team market.
# Between the employee-equivalent cost (R07-R09) and local freelancer /
# small-agency rates (R01, R02, R04, R05).
BLENDED_RATE_PKR = {"junior": 900.0, "mid": 1500.0, "senior": 2600.0}
PRODUCTIVE_HOURS_PER_DAY = 6.0


def _rows(name: str) -> list[dict]:
    with open(os.path.join(DATA_DIR, name), newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


@lru_cache(maxsize=1)
def market_ranges() -> dict[tuple[str, str], tuple[float, float]]:
    """(category, scope) -> (min_pkr, max_pkr) for a web build."""
    out = {}
    for r in _rows("pk_market_ranges.csv"):
        out[(r["category"], r["scope"])] = (float(r["price_min_pkr"]), float(r["price_max_pkr"]))
    missing = [(c, s) for c in CATEGORIES for s in SCOPES if (c, s) not in out]
    if missing:
        raise RuntimeError(f"pk_market_ranges.csv is missing {missing}")
    return out


@lru_cache(maxsize=1)
def observations() -> list[dict]:
    """Published price observations with a usable [lo, hi] band for validation."""
    out = []
    for r in _rows("pk_price_observations.csv"):
        lo = float(r["price_min_pkr"])
        if r["open_ended"] == "1" or not r["price_max_pkr"]:
            hi = lo * 1.6  # "250k+" style listing: treat the floor as the bottom of a band
        else:
            hi = float(r["price_max_pkr"])
        out.append({**r, "lo": lo, "hi": hi})
    return out


def price_from_complexity(category: str, scope: str, platform: str, complexity: float) -> float:
    """
    Market price for a project at `complexity` (0 = bottom of its band, 1 = top).
    Geometric interpolation because prices are log-distributed.
    """
    lo, hi = market_ranges()[(category, scope)]
    c = min(max(complexity, 0.0), 1.0)  # stay inside the published band
    web = lo * (hi / lo) ** c
    return web * platform_factor(platform, web)


def category_bounds(category: str, platform: str) -> tuple[float, float]:
    """Hard sanity bounds for a category: well outside its whole market band."""
    lo = market_ranges()[(category, "basic")][0]
    hi = market_ranges()[(category, "advanced")][1]
    m = PLATFORM_MULTIPLIER.get(platform, 1.0)
    return lo * 0.6 * m, hi * 1.5 * m


def skill_tier(category: str, price_pkr: float, ai_ml: bool) -> str:
    if ai_ml or category == "erp" or price_pkr >= 700_000:
        return "senior"
    if price_pkr < 90_000:
        return "junior"
    return "mid"


def duration_days(price_pkr: float, tier: str) -> float:
    """Working days: effort hours at the blended rate, split across a small team."""
    hours = price_pkr / BLENDED_RATE_PKR[tier]
    team = 1 if hours <= 320 else 2 if hours <= 900 else 3
    return max(3.0, hours / (PRODUCTIVE_HOURS_PER_DAY * team))


def geo_mid(lo: float, hi: float) -> float:
    return math.sqrt(lo * hi)
