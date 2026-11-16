"""
Build the training set from Pakistani market data (SRS ASM-04 initialisation
dataset).

Each row is a realistic project brief: a category, a scope, a platform and a
set of modules written the way the scoping chat writes deliverables. Its price
label is placed inside that category's PKR market band (market_data/
pk_market_ranges.csv) according to how much the brief actually asks for, with
log-normal noise for the spread between real quotes. The brief is then run
through the REAL feature extractor, so the models train on exactly what they
see when serving. The models never see the scope or the band: they must infer
price from the brief.

Usage:  py generate_dataset.py --rows 8000 --out dataset.csv --seed 42
"""

from __future__ import annotations

import argparse
import csv
import random

from features import FEATURE_COLUMNS, detect_category, extract_features
from market import CATEGORIES, duration_days, price_from_complexity, skill_tier

# (deliverable text, capabilities it brings). Core modules come first; the
# later entries are the heavier options larger projects add.
CATALOGUE: dict[str, dict] = {
    "hotel": {
        "titles": ["Hotel Management System", "Guest House Management System", "Hotel front desk and booking system", "Resort management portal"],
        "roles": ["receptionist", "manager", "admin", "guests", "housekeeping staff", "accountant"],
        "core": {"reporting"},
        "modules": [
            ("Room reservation and availability calendar", set()), ("Guest check-in and check-out", set()),
            ("Room assignment module", set()), ("Billing and invoice generation", set()),
            ("Guest records management", set()), ("Daily occupancy reports", {"reporting"}),
            ("Housekeeping status tracking", set()), ("Staff login with role based access", {"auth"}),
            ("Restaurant and room service orders", set()), ("Expense tracking", set()),
            ("Online booking website with payment gateway", {"online_payments"}),
            ("Channel manager integration with Booking.com", {"integrations"}),
            ("SMS and WhatsApp booking confirmations", {"integrations", "notifications"}),
            ("Revenue analytics dashboard", {"reporting"}),
            ("Live room status updates in real time", {"realtime"}),
            ("AI demand forecasting for room prices", {"ai_ml"}),
        ],
    },
    "school": {
        "titles": ["School management system", "School ERP portal", "Academy management system", "College management system"],
        "roles": ["principal", "teachers", "students", "parents", "admin", "accountant", "IT support"],
        "core": {"reporting", "auth"},
        "modules": [
            ("Student records management", set()), ("Attendance tracking", set()),
            ("Gradebook and report card generation", {"reporting"}), ("Class timetable scheduling", set()),
            ("Fee collection and challan generation", set()), ("Role based login for staff and parents", {"auth"}),
            ("Exam and result management", set()), ("Teacher and staff records", set()),
            ("Parent portal to view progress", set()), ("Admissions management", set()),
            ("SMS alerts to parents", {"integrations", "notifications"}),
            ("Online fee payment through JazzCash and Easypaisa", {"online_payments"}),
            ("Homework and assignment upload", {"file_upload"}),
            ("Library management", {"search"}), ("Transport and route tracking", {"maps_geo"}),
            ("Multi-campus management", set()),
        ],
    },
    "lms": {
        "titles": ["Online learning platform", "E-learning portal", "Learning management system", "Online tutoring platform"],
        "roles": ["students", "instructors", "admin", "parents"],
        "core": {"auth", "file_upload"},
        "modules": [
            ("Course catalogue and enrolment", set()), ("Video lecture player", set()),
            ("Quizzes and assignments", set()), ("Student progress tracking", {"reporting"}),
            ("Instructor course upload", {"file_upload"}), ("Student login and profiles", {"auth"}),
            ("Certificates on completion", set()), ("Discussion forum", set()),
            ("Course search and filters", {"search"}),
            ("Paid courses with online payment", {"online_payments"}),
            ("Live online classes", {"realtime"}), ("Student and instructor chat", {"messaging"}),
            ("AI course recommendations", {"ai_ml"}), ("Analytics dashboard for instructors", {"reporting"}),
        ],
    },
    "clinic": {
        "titles": ["Clinic management system", "Hospital management system", "Patient record system", "Dental clinic portal", "Patient monitoring app"],
        "roles": ["doctors", "patients", "receptionist", "admin", "nurses", "pharmacist"],
        "core": set(),
        "modules": [
            ("Patient registration and records", set()), ("Appointment scheduling", set()),
            ("Doctor schedule management", set()), ("Prescription writing", set()),
            ("Billing and receipts", set()), ("Staff login with roles", {"auth"}),
            ("Lab test records", set()), ("Pharmacy stock management", set()),
            ("Patient history reports", {"reporting"}),
            ("Appointment reminders by SMS", {"integrations", "notifications"}),
            ("Medical report upload", {"file_upload"}),
            ("Online consultation with video and chat", {"realtime", "messaging"}),
            ("Online payment for appointments", {"online_payments"}),
            ("Ward and bed management", set()), ("AI symptom checker", {"ai_ml"}),
        ],
    },
    "pos_inventory": {
        "titles": ["POS and inventory system", "Restaurant POS system", "Inventory management system", "Retail billing software", "Pharmacy POS"],
        "roles": ["cashier", "manager", "owner", "admin", "accountant"],
        "core": {"reporting", "search"},
        "modules": [
            ("Sales billing and receipt printing", set()), ("Product and stock management", set()),
            ("Barcode scanning", set()), ("Daily sales reports", {"reporting"}),
            ("Purchase orders and supplier records", set()), ("Low stock alerts", {"notifications"}),
            ("User login for cashiers", {"auth"}), ("Customer records and credit", set()),
            ("Expense and profit tracking", {"reporting"}), ("Product search", {"search"}),
            ("FBR invoice integration", {"integrations"}), ("Offline billing mode", {"offline"}),
            ("Multi-branch stock transfer", set()), ("Online ordering with payment", {"online_payments"}),
        ],
    },
    "ecommerce": {
        "titles": ["Online clothing store", "E-commerce website", "Online grocery shop", "Electronics online store", "Handicrafts online shop"],
        "roles": ["customers", "admin", "store manager"],
        "core": {"online_payments", "search", "admin_panel"},
        "modules": [
            ("Product catalogue with categories", set()), ("Shopping cart and checkout", {"online_payments"}),
            ("Customer accounts", {"auth"}), ("Order management", set()),
            ("Admin panel to manage products", {"admin_panel"}), ("Product search and filters", {"search"}),
            ("Cash on delivery and JazzCash payment", {"online_payments"}),
            ("Order tracking", set()), ("Reviews and ratings", set()), ("Discount coupons", set()),
            ("Sales reports", {"reporting"}), ("Courier integration with TCS and Leopards", {"integrations"}),
            ("Order notifications by email and SMS", {"notifications", "integrations"}),
            ("AI product recommendations", {"ai_ml"}), ("Live chat support", {"realtime", "messaging"}),
        ],
    },
    "marketplace": {
        "titles": ["Multi-vendor marketplace", "Food delivery platform", "Home services marketplace", "Second-hand goods marketplace"],
        "roles": ["buyers", "vendors", "riders", "admin", "customers"],
        "core": {"online_payments", "auth", "admin_panel", "search"},
        "modules": [
            ("Vendor registration and storefronts", {"auth"}), ("Product or service listings", set()),
            ("Customer ordering and checkout", {"online_payments"}), ("Admin panel for approvals", {"admin_panel"}),
            ("Search and filters", {"search"}), ("Order management for vendors", set()),
            ("Ratings and reviews", set()), ("Vendor payouts and commission", set()),
            ("Rider assignment", set()), ("Live order tracking on map", {"realtime", "maps_geo"}),
            ("Buyer and vendor chat", {"messaging"}), ("Push notifications", {"notifications", "realtime"}),
            ("Sales analytics for vendors", {"reporting"}), ("AI recommendations", {"ai_ml"}),
        ],
    },
    "booking": {
        "titles": ["Salon appointment booking", "Event ticket booking site", "Car rental booking", "Sports court booking system", "Tutor booking site"],
        "roles": ["customers", "admin", "staff"],
        "core": {"notifications"},
        "modules": [
            ("Service listing", set()), ("Appointment booking calendar", set()),
            ("Customer accounts", {"auth"}), ("Booking management for staff", set()),
            ("Email booking confirmations", {"notifications"}), ("Admin panel", {"admin_panel"}),
            ("Availability and time slots", set()), ("Cancellation and rescheduling", set()),
            ("Online advance payment", {"online_payments"}), ("SMS reminders", {"integrations", "notifications"}),
            ("Booking reports", {"reporting"}), ("Location map", {"maps_geo"}),
        ],
    },
    "custom_app": {
        "titles": ["Complaint tracking portal", "Society maintenance portal", "Task tracker", "Fitness tracking app", "Visitor management system", "Health monitoring app"],
        "roles": ["users", "admin", "staff", "manager"],
        "core": set(),
        "modules": [
            ("User registration and login", {"auth"}), ("Record entry forms", set()),
            ("Record listing and details", set()), ("Status tracking", set()),
            ("Admin panel", {"admin_panel"}), ("Search and filters", {"search"}),
            ("Email notifications", {"notifications"}), ("Summary reports", {"reporting"}),
            ("File and photo upload", {"file_upload"}), ("User profiles", set()),
            ("Map of locations", {"maps_geo"}), ("Real-time updates", {"realtime"}),
            ("In-app chat", {"messaging"}), ("Third-party API integration", {"integrations"}),
            ("AI insights from user data", {"ai_ml"}),
        ],
    },
    "crm": {
        "titles": ["Sales CRM", "Customer relationship management system", "Real estate CRM", "Lead management system"],
        "roles": ["sales agents", "managers", "admin", "customers"],
        "core": {"auth", "reporting", "search"},
        "modules": [
            ("Lead capture and assignment", set()), ("Customer contact records", set()),
            ("Sales pipeline board", set()), ("Follow-up reminders", {"notifications"}),
            ("Role based access for sales team", {"auth"}), ("Sales reports and charts", {"reporting"}),
            ("Quotation and invoice generation", set()), ("Task and activity log", set()),
            ("Search and filters", {"search"}), ("Email and WhatsApp integration", {"integrations"}),
            ("Document upload per client", {"file_upload"}), ("Team performance analytics", {"reporting"}),
            ("AI lead scoring", {"ai_ml"}), ("Multi-branch teams", set()),
        ],
    },
    "erp": {
        "titles": ["Company ERP system", "Manufacturing ERP", "Distribution ERP", "Business management ERP"],
        "roles": ["admin", "managers", "accountant", "HR staff", "employees", "warehouse staff", "sales staff"],
        "core": {"auth", "reporting", "admin_panel"},
        "modules": [
            ("Inventory and warehouse module", set()), ("Sales and purchase module", set()),
            ("Accounting and general ledger", set()), ("HR and payroll module", set()),
            ("Role based access control", {"auth"}), ("Financial reports", {"reporting"}),
            ("Customer and supplier records", set()), ("Production planning", set()),
            ("Attendance and leave management", set()), ("Admin panel", {"admin_panel"}),
            ("Procurement approvals", set()), ("FBR tax integration", {"integrations"}),
            ("Multi-branch operations", set()), ("Business intelligence dashboards", {"reporting"}),
            ("AI demand forecasting", {"ai_ml"}),
        ],
    },
    "website": {
        "titles": ["Company profile website", "Portfolio website", "Restaurant website", "NGO website", "Personal blog"],
        "roles": ["visitors", "admin"],
        "core": set(),
        "modules": [
            ("Home page", set()), ("About us page", set()), ("Services page", set()),
            ("Contact form", set()), ("Gallery page", set()), ("Responsive layout", set()),
            ("Blog section", {"cms"}), ("Content management for pages", {"cms"}),
            ("Testimonials section", set()), ("Google map of office", {"maps_geo"}),
            ("Newsletter signup", {"integrations"}), ("Urdu and English versions", {"multilingual"}),
        ],
    },
}
assert set(CATALOGUE) == set(CATEGORIES)

# Effort weight beyond the category's own band when a heavy capability is added.
EXTRA_WEIGHT = {"ai_ml": 0.30, "realtime": 0.15, "online_payments": 0.10, "integrations": 0.08,
                "maps_geo": 0.10, "messaging": 0.08, "offline": 0.08, "multilingual": 0.05}
SCOPE_MODULES = {"basic": (3, 5), "standard": (5, 8), "advanced": (8, 12)}
SCOPE_ROLES = {"basic": (1, 3), "standard": (2, 4), "advanced": (3, 6)}
SCOPE_P = [("basic", 0.4), ("standard", 0.4), ("advanced", 0.2)]
PLATFORM_P = [("web", 0.68), ("mobile", 0.2), ("both", 0.12)]
CATEGORY_W = {"website": 1.0, "ecommerce": 1.2, "booking": 1.0, "custom_app": 1.4, "pos_inventory": 1.0, "school": 1.0,
              "hotel": 1.0, "clinic": 1.0, "lms": 0.8, "crm": 0.8, "erp": 0.6, "marketplace": 0.7}
FILLER = ["Web browser interface", "Deployment and handover", "Documentation", "Testing and bug fixing"]
PLATFORM_TEXT = {
    "web": ["It should be accessible via a web browser.", "It is a web application.", "It will be a web based portal."],
    "mobile": ["It should be a mobile app for Android.", "It is an Android and iOS mobile app.", "It will be a Flutter mobile app."],
    "both": ["It needs a web application and a mobile app for Android.", "It should work on the web and as an Android and iOS mobile app."],
}
TECH_POOL = ["React", "Laravel", "PHP", "MySQL", "Node.js", "PostgreSQL", "Django", "Next.js", "Firebase", "Bootstrap"]


def pick(rng: random.Random, weighted: list[tuple[str, float]]) -> str:
    return rng.choices([k for k, _ in weighted], weights=[w for _, w in weighted])[0]


def make_brief(rng: random.Random, category: str, scope: str, platform: str) -> tuple[dict, float]:
    """A brief plus its true complexity inside the (category, scope) band."""
    cat = CATALOGUE[category]
    lo_n, hi_n = SCOPE_MODULES[scope]
    n = rng.randint(lo_n, hi_n)
    mods = cat["modules"]
    # Basic projects take mostly core modules; larger ones reach the heavy options.
    reach = len(mods) if scope == "advanced" else min(len(mods), 10 if scope == "standard" else 8)
    chosen = rng.sample(mods[:reach], k=min(n, reach))
    caps = set().union(*(c for _, c in chosen)) if chosen else set()

    multi_branch = scope == "advanced" and rng.random() < 0.6 or scope == "standard" and rng.random() < 0.04
    hints = []
    if scope == "basic" and rng.random() < 0.5:
        hints.append(rng.choice(["simple", "basic", "small"]))
    if scope == "advanced" and rng.random() < 0.4:
        hints.append(rng.choice(["advanced", "enterprise", "large scale"]))
    if scope == "standard" and rng.random() < 0.1:
        hints.append(rng.choice(["simple", "advanced"]))

    roles = rng.sample(cat["roles"], k=min(rng.randint(*SCOPE_ROLES[scope]), len(cat["roles"])))
    title = rng.choice(cat["titles"])
    lead = f"A {hints[0]} " if hints else "A "
    desc = (
        f"{lead}{title.lower()} for {', '.join(roles)}. "
        + ("It must support multiple branches. " if multi_branch else "")
        + rng.choice(PLATFORM_TEXT[platform]) + " "
        + "The system includes " + ", ".join(m.lower() for m, _ in chosen) + "."
    )
    deliverables = [m for m, _ in chosen]
    if rng.random() < 0.35:
        deliverables.append(rng.choice(FILLER))  # scoping chat sometimes adds packaging items
    tech = rng.sample(TECH_POOL, k=rng.randint(0, 3))
    if platform != "web" and rng.random() < 0.5:
        tech.append(rng.choice(["Flutter", "React Native", "Kotlin"]))

    # True complexity: how much of the band this project uses.
    extras = sum(w for f, w in EXTRA_WEIGHT.items() if f in caps and f not in cat["core"])
    c = 0.65 * (n - lo_n) / (hi_n - lo_n) + extras + 0.03 * max(0, len(roles) - 3)
    if multi_branch:
        c += 0.25
    c += rng.gauss(0, 0.08)

    brief = {
        "title": title,
        "description": desc,
        "deliverables": deliverables,
        "techRequirements": tech,
        "milestones": [],
        "targetUsers": ", ".join(roles),
    }
    return brief, c


def label(rng: random.Random, category: str, scope: str, platform: str, complexity: float, ai: bool) -> tuple[float, float]:
    price = price_from_complexity(category, scope, platform, complexity) * rng.lognormvariate(0.0, 0.12)
    days = duration_days(price, skill_tier(category, price, ai)) * rng.lognormvariate(0.0, 0.12)
    return round(price, -2), round(days, 1)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--rows", type=int, default=8000)
    ap.add_argument("--out", default="dataset.csv")
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    rng = random.Random(args.seed)
    cats = list(CATEGORY_W.items())
    mismatch = 0
    with open(args.out, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["category", "scope", "platform"] + FEATURE_COLUMNS + ["price_pkr", "duration_days"])
        for _ in range(args.rows):
            category, scope, platform = pick(rng, cats), pick(rng, SCOPE_P), pick(rng, PLATFORM_P)
            brief, c = make_brief(rng, category, scope, platform)
            feats = extract_features(brief)
            mismatch += detect_category(brief) != category
            price, days = label(rng, category, scope, platform, c, bool(feats["flag_ai_ml"]))
            w.writerow([category, scope, platform] + [feats[k] for k in FEATURE_COLUMNS] + [price, days])
    print(f"Wrote {args.rows} rows to {args.out} (category detector disagreed on {mismatch} briefs, {mismatch / args.rows:.1%})")


if __name__ == "__main__":
    main()
