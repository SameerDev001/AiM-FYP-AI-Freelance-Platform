"""
Turn a locked project brief into the numeric feature vector the models use.

The SAME function runs when building the training set and when serving, so
training and serving cannot drift. Detection is keyword-based (transparent and
explainable in the FYP report), with phrases chosen so that common wording in
ordinary briefs does not switch on expensive capabilities. For example "data
model", "go live", "manage bookings" and "REST API" switch on nothing.
"""

from __future__ import annotations

import re
from functools import lru_cache

from market import CATEGORIES

# --- Project category ---------------------------------------------------------
# Domain categories score 2 per hit, generic ones 1, title hits count 3x, so
# "Hotel booking website" is a hotel system, not a booking site or a website.
CATEGORY_KEYWORDS: dict[str, list[str]] = {
    "hotel": ["hotel", "guest house", "guesthouse", "resort", "motel", "hostel", "front desk", "housekeeping", "room assignment", "room booking"],
    "school": ["school", "student", "teacher", "gradebook", "report card", "timetable", "principal", "campus", "college", "academy", "admission"],
    "lms": ["lms", "learning management", "e-learning", "elearning", "online course", "courses", "quiz", "lecture", "online classes", "online tutoring"],
    "clinic": ["clinic", "hospital", "patient", "doctor", "pharmacy", "medical", "healthcare", "diagnostic", "lab test", "prescription"],
    "pos_inventory": ["pos", "point of sale", "inventory", "stock", "barcode", "cashier", "retail", "restaurant pos", "restaurant billing", "restaurant management", "warehouse", "supplier", "purchase order"],
    "ecommerce": ["e-commerce", "ecommerce", "online store", "online shop", "shopping cart", "cart", "product catalog", "product catalogue", "shopify", "woocommerce"],
    "marketplace": ["marketplace", "multi-vendor", "multivendor", "vendors", "food delivery", "delivery app", "rider", "ride-hailing", "sellers", "buyers and sellers"],
    "crm": ["crm", "customer relationship", "leads", "sales pipeline", "lead management", "follow-up", "client management"],
    "erp": ["erp", "enterprise resource", "payroll", "human resource", "accounting", "procurement", "manufacturing", "general ledger"],
    "booking": ["booking", "appointment", "reservation", "salon", "ticketing", "rent a car", "event tickets"],
    "website": ["website", "landing page", "portfolio", "company profile", "brochure", "static site", "informational site", "blog"],
}
GENERIC_CATEGORIES = {"booking", "website"}
CATEGORY_PRIORITY = ["erp", "crm", "marketplace", "hotel", "clinic", "lms", "school", "pos_inventory", "ecommerce", "booking", "website"]

# --- Capabilities -------------------------------------------------------------
FLAG_KEYWORDS: dict[str, list[str]] = {
    "auth": ["login", "log in", "sign up", "signup", "register", "authentication", "role-based", "role based", "user accounts", "password"],
    "online_payments": ["online payment", "payment gateway", "jazzcash", "easypaisa", "stripe", "card payment", "checkout", "pay online", "subscription billing"],
    "realtime": ["real-time", "real time", "realtime", "live tracking", "live updates", "live location", "websocket", "live chat", "push notification"],
    "ai_ml": ["ai", "artificial intelligence", "machine learning", "chatbot", "recommendation engine", "nlp", "computer vision", "face recognition", "llm", "predictive", "prediction model"],
    "admin_panel": ["admin panel", "admin dashboard", "administrator", "super admin", "back office", "backoffice", "management panel"],
    "file_upload": ["upload", "attachment", "document management", "image gallery", "media library"],
    "search": ["search", "filter"],
    "maps_geo": ["map", "maps", "gps", "geolocation", "location tracking", "nearby", "route"],
    "integrations": ["third-party", "third party", "api integration", "integrate with", "integration with", "webhook", "sms", "whatsapp", "fbr", "channel manager"],
    "notifications": ["notification", "notifications", "email alert", "sms alert", "reminder", "reminders"],
    "cms": ["cms", "content management", "blog", "articles", "publish"],
    "messaging": ["chat", "messaging", "inbox", "conversation", "direct message"],
    "reporting": ["report", "reports", "analytics", "export", "statistics", "charts", "insights"],
    "offline": ["offline", "desktop app", "desktop application", "local network"],
    "multilingual": ["urdu", "multilingual", "bilingual", "multi-language", "multiple languages"],
}
FLAG_NAMES = list(FLAG_KEYWORDS.keys())

ROLE_KEYWORDS = [
    ["admin", "administrator"], ["staff"], ["receptionist", "front desk"], ["manager"], ["owner"],
    ["customer", "client"], ["guest"], ["student"], ["teacher", "instructor"], ["parent"], ["principal"],
    ["doctor"], ["patient"], ["nurse"], ["pharmacist"], ["vendor", "seller"], ["buyer"], ["driver", "rider"],
    ["cashier"], ["accountant"], ["employee"], ["caregiver"], ["it support"], ["housekeeping"],
]

SIMPLE_HINTS = ["simple", "basic", "small", "mvp", "minimal", "lightweight", "straightforward"]
ENTERPRISE_HINTS = ["enterprise", "large-scale", "large scale", "advanced", "complex", "nationwide", "high traffic"]
MULTI_BRANCH_HINTS = ["multi-branch", "multi branch", "multiple branches", "multi-location", "multiple locations",
                      "multi-property", "multiple hotels", "multi-tenant", "saas", "multi-campus", "franchise", "chain of"]

MOBILE_HINTS = ["mobile app", "android", "ios", "iphone", "smartphone", "play store", "app store", "react native", "flutter"]
WEB_HINTS = ["website", "web app", "web application", "browser", "web-based", "web based", "web portal"]

# Deliverables that are packaging, not scope (often added by the scoping chat).
FILLER_DELIVERABLE = re.compile(
    r"^(web( browser)? interface|user interface|ui|deployment|documentation|testing|handover|hosting|training|setup|"
    r"source code|responsive design|web browser based application|bug fixing)\b",
    re.I,
)

FEATURE_COLUMNS = (
    ["num_deliverables", "num_roles", "is_mobile", "is_both", "simple_hint", "enterprise_hint", "multi_branch"]
    + [f"flag_{n}" for n in FLAG_NAMES]
    + ["flag_count"]
    + [f"cat_{c}" for c in CATEGORIES]
)


@lru_cache(maxsize=256)
def _pattern(keywords: tuple[str, ...]) -> re.Pattern:
    # Whole words only, plurals allowed ("teacher" matches "teachers").
    alts = "|".join(re.escape(k) for k in sorted(keywords, key=len, reverse=True))
    return re.compile(r"(?<![a-z0-9])(" + alts + r")(?:s|es)?(?![a-z0-9])")


def _count(text: str, keywords: list[str]) -> int:
    """How many different keywords from the list appear."""
    return len({m.group(1) for m in _pattern(tuple(keywords)).finditer(text)})


def _has(text: str, keywords: list[str]) -> bool:
    return _pattern(tuple(keywords)).search(text) is not None


def _text(brief: dict) -> str:
    parts = [
        brief.get("title", ""),
        brief.get("description", ""),
        " ".join(brief.get("deliverables", []) or []),
        " ".join(brief.get("techRequirements", []) or []),
        brief.get("targetUsers", "") or "",
    ]
    return " ".join(p for p in parts if p).lower()


def detect_category(brief: dict) -> str:
    text = _text(brief)
    title = (brief.get("title") or "").lower()
    scores = {}
    for cat, kws in CATEGORY_KEYWORDS.items():
        w = 1 if cat in GENERIC_CATEGORIES else 2
        scores[cat] = w * (_count(text, kws) + 2 * _count(title, kws))
    best = max(scores.values())
    if best == 0:
        return "custom_app"
    for cat in CATEGORY_PRIORITY:  # tie-break: more specific domains first
        if scores[cat] == best:
            return cat
    return "custom_app"


def detect_flags(brief: dict) -> dict[str, int]:
    text = _text(brief)
    return {name: int(_has(text, FLAG_KEYWORDS[name])) for name in FLAG_NAMES}


def detect_platform(brief: dict) -> str:
    explicit = (brief.get("platform") or "").lower()
    if explicit in ("web", "mobile", "both"):
        return explicit
    text = _text(brief)
    mobile = _has(text, MOBILE_HINTS)
    web = _has(text, WEB_HINTS)
    if mobile and web:
        return "both"
    return "mobile" if mobile else "web"


def count_roles(brief: dict) -> int:
    text = _text(brief)
    return sum(1 for group in ROLE_KEYWORDS if _has(text, group))


def substantive_deliverables(brief: dict) -> list[str]:
    return [d for d in (brief.get("deliverables") or []) if str(d).strip() and not FILLER_DELIVERABLE.match(str(d).strip())]


def extract_features(brief: dict) -> dict:
    text = _text(brief)
    flags = detect_flags(brief)
    platform = detect_platform(brief)
    category = detect_category(brief)
    row = {
        "num_deliverables": min(len(substantive_deliverables(brief)), 25),
        "num_roles": min(count_roles(brief), 10),
        "is_mobile": int(platform == "mobile"),
        "is_both": int(platform == "both"),
        "simple_hint": int(_has(text, SIMPLE_HINTS)),
        "enterprise_hint": int(_has(text, ENTERPRISE_HINTS)),
        "multi_branch": int(_has(text, MULTI_BRANCH_HINTS)),
    }
    for name in FLAG_NAMES:
        row[f"flag_{name}"] = flags[name]
    row["flag_count"] = sum(flags.values())
    for c in CATEGORIES:
        row[f"cat_{c}"] = int(category == c)
    return row


def feature_row(brief: dict) -> list[float]:
    feats = extract_features(brief)
    return [float(feats[c]) for c in FEATURE_COLUMNS]
