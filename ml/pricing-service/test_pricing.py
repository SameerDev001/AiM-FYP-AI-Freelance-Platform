"""
Self-contained checks for the pricing pipeline. No pytest needed:
    py test_pricing.py
Covers feature detection, the market data, and (if model.joblib exists) the
trained model on real briefs from AiM, checked against Pakistani market prices.
"""

from __future__ import annotations

import os
import sys

from features import FEATURE_COLUMNS, count_roles, detect_category, detect_flags, detect_platform, extract_features
from market import CATEGORIES, SCOPES, market_ranges, observations

PASS, FAIL = 0, 0


def check(name: str, cond: bool, detail: str = "") -> None:
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  ok  {name}")
    else:
        FAIL += 1
        print(f"  !!  {name} {detail}")


def milestones(items):
    return [{"title": t} for t in items]


# Real locked briefs from AiM (the hotel one was priced at ~PKR 8.5 to 9.7 lac by the old model).
HOTEL = {
    "title": "Hotel Management System",
    "description": "A hotel management system designed to help hotel staff manage bookings, room assignments, and guest "
    "check-ins efficiently via a web browser. It is intended for front desk operators and hotel administrators to "
    "streamline daily operations. The system includes core features for tracking reservations, managing check-in "
    "details, room assignments, and payment checks.",
    "deliverables": ["Check-in details module", "Reservation tracking features", "Room assignment module",
                     "Payment check feature", "Web browser interface"],
    "techRequirements": ["Web browser based application"],
    "milestones": milestones(["Check-in", "Reservations", "Rooms", "Payments", "Interface"]),
    "targetUsers": "Hotel staff and administrators",
}
SCHOOL = {
    "title": "School management system",
    "description": "Design a school management system to handle day-to-day administrative and academic operations with "
    "all roles like principal, IT support, teachers, students, and parents having full access to manage and view school "
    "operations. The system includes features for managing student records, attendance, grades, and schedules. The "
    "platform should be accessible via web browsers.",
    "deliverables": ["Student records management module", "Attendance tracking system", "Gradebook and report card generation",
                     "Class scheduling and timetables",
                     "Role-based access control for all users including principal, IT support, teachers, students, and parents"],
    "techRequirements": ["Web browser accessible"],
    "milestones": [],
    "targetUsers": "Principal, IT support, school staff, teachers, students, and parents",
}
DIABETES_APP = {
    "title": "Diabetic Patient Monitoring System",
    "description": "A mobile monitoring system designed for diabetic patients to track their health metrics and daily "
    "readings. The application helps patients log information and allows caregivers or medical staff to view the data "
    "on Android devices.",
    "deliverables": ["Android mobile app", "Patient health metric logging feature", "Caregiver data viewing feature"],
    "techRequirements": ["Android mobile app"],
    "milestones": [],
    "targetUsers": "Diabetic patients and caregivers",
}
ERP = {
    "title": "Manufacturing ERP",
    "description": "An enterprise ERP for a textile manufacturer with multiple branches: inventory and warehouse, sales and "
    "purchase, accounting and general ledger, HR and payroll, production planning, FBR tax integration, role based "
    "access control and business intelligence dashboards. Web application and Android mobile app.",
    "deliverables": ["Inventory and warehouse module", "Sales and purchase module", "Accounting and general ledger",
                     "HR and payroll module", "Production planning", "FBR tax integration", "Role based access control",
                     "Business intelligence dashboards", "Multi-branch operations", "Procurement approvals"],
    "techRequirements": ["React", "NestJS", "PostgreSQL", "Flutter"],
    "milestones": [],
    "targetUsers": "Admin, managers, accountant, HR staff, employees, warehouse staff",
}


def test_features() -> None:
    feats = extract_features(HOTEL)
    check("feature vector has all columns", set(feats) == set(FEATURE_COLUMNS))
    check("hotel brief -> hotel category", detect_category(HOTEL) == "hotel")
    check("school brief -> school category", detect_category(SCHOOL) == "school")
    check("diabetes app -> clinic category", detect_category(DIABETES_APP) == "clinic")
    check("ERP brief -> erp category", detect_category(ERP) == "erp")
    flags = detect_flags(HOTEL)
    check("'payment checks' is not an online payment gateway", flags["online_payments"] == 0)
    check("'Web browser interface' is not counted as a deliverable", feats["num_deliverables"] == 4)
    words = {"title": "x", "description": "We need a data model, go live next month, manage bookings, REST API backend, "
             "and a dashboard for staff.", "deliverables": [], "techRequirements": ["REST API"]}
    f2 = detect_flags(words)
    check("'data model' does not switch on AI", f2["ai_ml"] == 0)
    check("'go live' does not switch on real-time", f2["realtime"] == 0)
    check("'REST API' does not switch on third-party integrations", f2["integrations"] == 0)
    check("'manage' / 'dashboard' do not switch on an admin panel", f2["admin_panel"] == 0)
    check("diabetes app platform is mobile", detect_platform(DIABETES_APP) == "mobile")
    check("school brief counts its roles", count_roles(SCHOOL) >= 5)


def test_market_data() -> None:
    ranges = market_ranges()
    check("every category has basic/standard/advanced bands", all((c, s) in ranges for c in CATEGORIES for s in SCOPES))
    check("bands are ordered (min < max)", all(lo < hi for lo, hi in ranges.values()))
    check("scopes rise within each category", all(ranges[(c, "basic")][0] <= ranges[(c, "standard")][0] <= ranges[(c, "advanced")][0] for c in CATEGORIES))
    obs = observations()
    check("price observations all have a source URL", all(o["source_url"].startswith("https://") for o in obs))
    check("at least 30 published price observations", len(obs) >= 30)


def test_model() -> None:
    if not os.path.exists("model.joblib"):
        print("  -- skipping model checks (model.joblib not trained yet)")
        return
    from estimator import PricingModel

    model = PricingModel("model.joblib")
    hotel = model.estimate(HOTEL)
    print(f"      hotel:  PKR {hotel['minBudget']:,} - {hotel['maxBudget']:,} (point {hotel['pointBudget']:,}), "
          f"{hotel['estimatedDaysMin']}-{hotel['estimatedDaysMax']} days, {hotel['skillTier']}")
    check("currency is PKR", hotel["currency"] == "PKR")
    check("simple hotel system costs PKR 60k-300k", 60_000 <= hotel["pointBudget"] <= 300_000, str(hotel["pointBudget"]))
    check("simple hotel system tops out below PKR 4 lac", hotel["maxBudget"] <= 400_000, str(hotel["maxBudget"]))
    check("min <= point <= max", hotel["minBudget"] <= hotel["pointBudget"] <= hotel["maxBudget"])
    check("days min <= days max", hotel["estimatedDaysMin"] <= hotel["estimatedDaysMax"])
    check("one line item per deliverable", len(hotel["lineItems"]) == len(HOTEL["deliverables"]))
    check("line items add up to the point budget", sum(li["cost"] for li in hotel["lineItems"]) == hotel["pointBudget"])

    school = model.estimate(SCHOOL)
    print(f"      school: PKR {school['minBudget']:,} - {school['maxBudget']:,} (point {school['pointBudget']:,})")
    check("school system lands in the PK school market (PKR 90k-500k)", 90_000 <= school["pointBudget"] <= 500_000, str(school["pointBudget"]))

    app = model.estimate(DIABETES_APP)
    print(f"      app:    PKR {app['minBudget']:,} - {app['maxBudget']:,} (point {app['pointBudget']:,})")
    check("simple Android app lands in PKR 100k-450k", 100_000 <= app["pointBudget"] <= 450_000, str(app["pointBudget"]))

    erp = model.estimate(ERP)
    print(f"      erp:    PKR {erp['minBudget']:,} - {erp['maxBudget']:,} (point {erp['pointBudget']:,})")
    check("multi-branch ERP with mobile app costs more than PKR 15 lac", erp["pointBudget"] >= 1_500_000, str(erp["pointBudget"]))
    check("ERP needs a senior developer", erp["skillTier"] == "senior")

    bigger = model.estimate({**HOTEL, "description": HOTEL["description"] + " It must support multiple hotels with a channel "
                             "manager integration, online payment gateway and revenue analytics.",
                             "deliverables": HOTEL["deliverables"] + ["Channel manager integration", "Online booking with payment gateway",
                                                                     "Revenue analytics dashboard", "Housekeeping tracking"]})
    check("more scope => higher price", bigger["pointBudget"] > hotel["pointBudget"])


if __name__ == "__main__":
    print("features"); test_features()
    print("market data"); test_market_data()
    print("model"); test_model()
    print(f"\n{PASS} passed, {FAIL} failed")
    sys.exit(1 if FAIL else 0)
