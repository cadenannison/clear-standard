"""Harmonize the raw Kaggle data into a 90-day clinic twin and synthesize OR CV telemetry.

Deterministic: one seeded generator, consumed in a fixed order.
Timestamps are clinic wall-clock time labelled as UTC.
"""

from datetime import date, datetime, time, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
from faker import Faker

SEED = 42
ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "processed"

START, END = date(2026, 9, 1), date(2026, 11, 30)
HOLIDAYS = {date(2026, 9, 7), date(2026, 11, 26)}
ROOMS = ["OR-1", "OR-2", "OR-3", "OR-4"]
HERO = "EMP-014"
TRAY_SKU = "SKU-007"

ROLE_PLAN = [
    ("surgeon", 5, "Surgery", (150, 190)),
    ("anesthesiologist", 4, "Anesthesia", (140, 175)),
    ("rn_circulator", 12, "Perioperative Nursing", (46, 62)),
    ("scrub_tech", 8, "Perioperative Nursing", (27, 36)),
    ("sterile_processing_tech", 3, "Sterile Processing", (22, 28)),
    ("or_coordinator", 3, "OR Administration", (30, 40)),
]
CERTS = {
    "surgeon": "MD;Board Certified;ACLS",
    "anesthesiologist": "MD;Board Certified;ACLS;PALS",
    "rn_circulator": "RN;CNOR;BLS;ACLS",
    "scrub_tech": "CST;BLS",
    "sterile_processing_tech": "CRCST;BLS",
    "or_coordinator": "BLS",
}

# Raw `Service` values mapped onto the five canonical service lines; others are dropped.
SERVICE_MAP = {
    "Orthopedics": "Orthopedics",
    "Podiatry": "Orthopedics",
    "General": "General",
    "ENT": "ENT",
    "Pediatrics": "ENT",  # the raw Pediatrics rows are ear (tympanostomy/myringotomy) procedures
    "Urology": "Urology",
}
# The OR source has no cardiology at all, so these are synthetic: (cpt, name, booked_min).
CARDIOLOGY = [
    (33208, "Pacemaker insertion, dual chamber", 90),
    (33249, "ICD system insertion", 120),
    (36561, "Tunneled central venous port insertion", 60),
    (33285, "Subcutaneous cardiac rhythm monitor insertion", 45),
]
REIMBURSEMENT = {
    "Orthopedics": (7400, 1450),
    "General": (5350, 1050),
    "Cardiology": (8500, 1650),
    "ENT": (3700, 650),
    "Urology": (4500, 850),
}
ROOM_MIX = {
    "OR-1": {"General": 0.6, "Urology": 0.3, "ENT": 0.1},
    "OR-2": {"Cardiology": 0.6, "General": 0.25, "Urology": 0.15},
    "OR-3": {"Orthopedics": 0.85, "General": 0.15},
    "OR-4": {"ENT": 0.45, "Urology": 0.25, "Orthopedics": 0.30},
}
SURGEONS = {
    "Orthopedics": ["EMP-001", "EMP-002"],
    "General": ["EMP-003"],
    "Cardiology": ["EMP-004"],
    "ENT": ["EMP-005"],
    "Urology": ["EMP-005", "EMP-003"],
}

rng = np.random.default_rng(SEED)


def clipped_normal(mean: float, std: float, low: float, high: float) -> float:
    return float(np.clip(rng.normal(mean, std), low, high))


def choose(options, probs=None):
    return options[int(rng.choice(len(options), p=probs))]


def iso(value: datetime) -> str:
    return value.strftime("%Y-%m-%dT%H:%M:%SZ")


def at(day: date, hour: int, minute: int = 0) -> datetime:
    return datetime.combine(day, time(hour, minute))


def ceil_5(value: datetime) -> datetime:
    extra = (5 - value.minute % 5) % 5
    return value + timedelta(minutes=extra)


def exact_subset(items: list, fraction: float) -> set:
    size = round(len(items) * fraction)
    return {items[i] for i in rng.choice(len(items), size=size, replace=False)}


def operating_days() -> list[date]:
    days = (START + timedelta(days=i) for i in range((END - START).days + 1))
    return [d for d in days if d.weekday() < 5 and d not in HOLIDAYS]


# --- Reference tables ---------------------------------------------------------------------


def build_employees(hr: pd.DataFrame) -> pd.DataFrame:
    fake = Faker("en_US")
    fake.seed_instance(SEED)
    sample = hr.iloc[rng.choice(len(hr), size=35, replace=False)].reset_index(drop=True)
    rows, names, index = [], {"Sarah Chen"}, 0
    for role, count, department, (low, high) in ROLE_PLAN:
        for _ in range(count):
            source = sample.iloc[index]
            index += 1
            employee_id = f"EMP-{index:03d}"
            name = fake.name_nonbinary()
            while name in names:
                name = fake.name_nonbinary()
            names.add(name)
            tenure = round(
                float(np.clip(source["YearsAtCompany"] + rng.uniform(0.2, 0.9), 0.2, 30))
            )
            tenure = max(tenure, 1) + round(float(rng.uniform(0, 0.9)), 1)
            satisfaction = int(source["JobSatisfaction"])
            risk = (
                0.08
                + 0.30 * (source["Attrition"] == "Yes")
                + 0.12 * (source["OverTime"] == "Yes")
                + 0.07 * (4 - satisfaction)
                + 0.04 * (4 - int(source["WorkLifeBalance"]))
            )
            rate = round(float(rng.uniform(low, high)), 2)
            if employee_id == HERO:
                name, tenure, satisfaction, risk, rate = "Sarah Chen", 6.4, 2, 0.58, 59.00
            rows.append(
                {
                    "employee_id": employee_id,
                    "full_name": name,
                    "role": role,
                    "department": department,
                    "hire_date": (START - timedelta(days=round(tenure * 365.25))).isoformat(),
                    "tenure_years": round(float(tenure), 1),
                    "hourly_rate_usd": rate,
                    "overtime_multiplier": 1.5,
                    "overtime_eligible": role not in ("surgeon", "anesthesiologist"),
                    "certifications": CERTS[role],
                    "satisfaction_score": float(satisfaction),
                    "attrition_risk_score": round(float(min(risk, 0.95)), 2),
                }
            )
    return pd.DataFrame(rows)


def sku_catalog() -> list[tuple[str, str]]:
    trays = [
        "Major Orthopedic Tray", "Total Knee Instrument Tray", "Total Hip Instrument Tray",
        "Hand and Foot Tray", "Laparoscopy Tray", "General Surgery Tray",
        "Arthroscopy Instrument Tray", "ENT Micro Instrument Tray", "Tonsil and Adenoid Tray",
        "Cystoscopy Tray", "Pacemaker Implant Tray", "Vascular Access Tray",
    ]  # fmt: skip
    consumables = [
        "Arthroscopic Shaver Blade", "Radiofrequency Ablation Wand", "Suture Anchor Kit",
        "Meniscal Repair Device", "Laparoscopic Stapler Reload", "Advanced Energy Sealer",
        "Trocar Kit", "Clip Applier", "Pacing Lead Introducer Kit", "Hemostatic Matrix",
        "Closure Device", "Guidewire Set", "Ureteral Access Sheath", "Laser Fiber",
        "Stone Retrieval Basket", "Microdebrider Blade", "Coblation Wand",
        "Powered Saw Blade", "Cement Mixing System", "Pulse Lavage Kit", "Absorbable Mesh",
        "Surgical Drain Kit", "Skin Stapler", "Barbed Suture Pack", "Ultrasonic Scalpel Tip",
        "Irrigation Tubing Set", "Electrosurgical Pencil", "Sterile Drape Pack",
    ]  # fmt: skip
    implants = [
        "Knee Femoral Component", "Knee Tibial Baseplate", "Hip Acetabular Cup",
        "Hip Femoral Stem", "Cortical Screw Set", "Locking Plate", "Interference Screw",
        "Hammertoe Implant", "Dual Chamber Pacemaker", "ICD Generator", "Pacing Lead",
        "Implantable Port", "Ureteral Stent", "Tympanostomy Tube", "Hernia Mesh Implant",
    ]  # fmt: skip
    ppe = [
        "Surgical Gloves 6.5", "Surgical Gloves 7.0", "Surgical Gloves 7.5",
        "Surgical Gloves 8.0", "Surgical Mask", "N95 Respirator", "Surgical Gown L",
        "Surgical Gown XL", "Face Shield", "Shoe Covers", "Bouffant Cap", "Protective Eyewear",
        "Lead Apron Cover",
    ]  # fmt: skip
    pharma = [
        "Propofol 20mL", "Fentanyl 2mL", "Rocuronium 5mL", "Sugammadex 2mL", "Cefazolin 1g",
        "Ondansetron 2mL", "Lidocaine 1% 20mL", "Bupivacaine 0.5% 30mL", "Dexamethasone 1mL",
        "Ketorolac 1mL", "Tranexamic Acid 10mL", "Normal Saline 1L",
    ]  # fmt: skip
    catalog = [(n, "Surgical_Tray") for n in trays]
    catalog += [(n, "Sterile_Consumable") for n in consumables]
    catalog += [(n, "Implant") for n in implants]
    catalog += [(n, "PPE") for n in ppe]
    catalog += [(n, "Pharma") for n in pharma]
    return catalog


def build_skus(inventory: pd.DataFrame) -> pd.DataFrame:
    cost_range = {
        "Surgical_Tray": (350, 1200),
        "Sterile_Consumable": (140, 650),
        "Implant": (600, 7500),
        "PPE": (0.4, 14),
        "Pharma": (2, 110),
    }
    par_range = {
        "Surgical_Tray": (4, 8),
        "Sterile_Consumable": (8, 20),
        "Implant": (3, 8),
        "PPE": (60, 200),
        "Pharma": (20, 60),
    }
    lead_std = float(inventory["Restock_Lead_Time"].std())
    reorder_ratio = (inventory["Min_Required"] / inventory["Max_Capacity"]).clip(0.05, 0.6)
    rows = []
    for number, (name, category) in enumerate(sku_catalog(), start=1):
        source = inventory.iloc[int(rng.integers(len(inventory)))]
        low, high = cost_range[category]
        # Source lead times run 1-29 days; compressed to a surgical-supply scale.
        lead = max(1, round(float(source["Restock_Lead_Time"]) / 3))
        par = int(rng.integers(*par_range[category]))
        cost = round(float(rng.uniform(low, high)), 2)
        if name == "Arthroscopy Instrument Tray":
            par, cost, lead = 2, 940.00, 6
        capacity = par * 3
        ratio = float(reorder_ratio.iloc[int(rng.integers(len(reorder_ratio)))])
        rows.append(
            {
                "sku_id": f"SKU-{number:03d}",
                "item_name": name,
                "category": category,
                "unit_cost_usd": cost,
                "par_level_per_or": par,
                "reorder_point": max(1, min(par - 1, round(capacity * ratio))),
                "max_capacity": capacity,
                "supplier_lead_time_days": lead,
                "lead_time_std_days": round(max(0.3, lead * lead_std / 30), 2),
                "vendor_id": str(source["Vendor_ID"]),
            }
        )
    return pd.DataFrame(rows)


def procedure_pool(utilization: pd.DataFrame) -> dict[str, list[dict]]:
    frame = utilization.copy()
    for column in ("Wheels In", "Wheels Out"):
        frame[column] = pd.to_datetime(frame[column], format="%m/%d/%y %I:%M %p")
    frame["actual"] = (frame["Wheels Out"] - frame["Wheels In"]).dt.total_seconds() / 60
    frame = frame[frame["actual"].between(15, 300)]
    frame["service_line"] = frame["Service"].map(SERVICE_MAP)
    frame = frame.dropna(subset=["service_line"])
    pool: dict[str, list[dict]] = {}
    for record in frame.to_dict(orient="records"):
        pool.setdefault(record["service_line"], []).append(
            {
                "cpt": int(record["CPT Code"]),
                "name": record["CPT Description"].strip(),
                "booked": int(record["Booked Time (min)"]),
                "ratio": record["actual"] / record["Booked Time (min)"],
            }
        )
    ratios = [p["ratio"] for p in pool["General"]]
    pool["Cardiology"] = [
        {"cpt": cpt, "name": name, "booked": booked, "ratio": float(ratio)}
        for cpt, name, booked in CARDIOLOGY
        for ratio in rng.choice(ratios, size=25)
    ]
    return pool


# --- Shifts -------------------------------------------------------------------------------


def build_shifts(employees: pd.DataFrame, days: list[date], callout_rate: float):
    hero_days = exact_subset(days, 0.60)
    by_role = employees.groupby("role", sort=False)["employee_id"].apply(list).to_dict()
    daily_headcount = {
        "surgeon": 4,
        "anesthesiologist": 3,
        "rn_circulator": 6,
        "scrub_tech": 5,
        "sterile_processing_tech": 3,
        "or_coordinator": 2,
    }
    hours = {"FULL_DAY": ((7, 0), (19, 0)), "MORNING": ((6, 45), (15, 15)),
             "AFTERNOON": ((10, 45), (19, 15))}  # fmt: skip
    rows, roster = [], {}
    for day in days:
        on_duty: dict[str, list[str]] = {}
        for role, headcount in daily_headcount.items():
            pool = [e for e in by_role[role] if e != HERO]
            picked = [str(e) for e in rng.choice(pool, size=headcount, replace=False)]
            if role == "rn_circulator" and day in hero_days:
                picked = [HERO] + picked[:-1]
            for slot, employee_id in enumerate(picked):
                shift_type = ["FULL_DAY", "MORNING", "AFTERNOON"][slot % 3]
                (h1, m1), (h2, m2) = hours[shift_type]
                start, end = at(day, h1, m1), at(day, h2, m2)
                hero = employee_id == HERO
                callout = bool(not hero and rng.random() < callout_rate)
                overtime = 0
                clock_in = clock_out = None
                if not callout:
                    clock_in = start + timedelta(minutes=int(rng.integers(-10, 5)))
                    if hero:
                        overtime = int(clipped_normal(62, 18, 25, 110))
                    elif rng.random() < 0.28:
                        overtime = int(clipped_normal(32, 16, 5, 75))
                    jitter = 0 if overtime else int(rng.integers(-5, 1))
                    clock_out = end + timedelta(minutes=overtime or jitter)
                    on_duty.setdefault(role, []).append(employee_id)
                rows.append(
                    {
                        "shift_id": f"SHF-{len(rows) + 1:05d}",
                        "event_date": day.isoformat(),
                        "employee_id": employee_id,
                        "assigned_or_room_id": ROOMS[(slot + day.toordinal()) % 4],
                        "shift_type": shift_type,
                        "scheduled_start_utc": iso(start),
                        "scheduled_end_utc": iso(end),
                        "actual_clock_in_utc": iso(clock_in) if clock_in else None,
                        "actual_clock_out_utc": iso(clock_out) if clock_out else None,
                        "overtime_minutes": overtime,
                        "callout_flag": callout,
                        "float_coverage_flag": bool(not callout and (hero or rng.random() < 0.07)),
                    }
                )
        roster[day] = on_duty
    return pd.DataFrame(rows), roster, hero_days


# --- Cases --------------------------------------------------------------------------------


def plan_cases(days: list[date], pool: dict) -> list[dict]:
    """Booked schedule only; no room is double-booked."""
    plans = []
    for day in days:
        volume = int(choose([5, 6, 7, 8, 9, 10, 11, 12],
                            [0.06, 0.08, 0.10, 0.15, 0.20, 0.19, 0.13, 0.09]))  # fmt: skip
        per_room = {room: 1 for room in ROOMS}
        per_room["OR-3"] = 2
        for _ in range(volume - 5):
            open_rooms = [r for r in ROOMS if per_room[r] < (4 if r == "OR-3" else 3)]
            per_room[str(choose(open_rooms))] += 1
        for room in ROOMS:
            count = per_room[room]
            morning = count // 2 if room == "OR-3" else (count + 1) // 2
            if room == "OR-3":
                morning = max(1, morning)
            cursor = at(day, 7, int(choose([0, 15, 30])))
            for position in range(count):
                if position == morning:
                    cursor = max(cursor, at(day, 12, int(choose([0, 15, 30]))))
                mix = ROOM_MIX[room]
                service = str(choose(list(mix), list(mix.values())))
                if room == "OR-3" and position >= morning and rng.random() < 0.7:
                    service = "Orthopedics"
                options = pool[service]
                procedure = options[int(rng.integers(len(options)))]
                booked = procedure["booked"]
                # Keep the booked day inside 07:00-19:00.
                if cursor + timedelta(minutes=booked) > at(day, 18, 30):
                    short = [p for p in options if p["booked"] <= 75]
                    procedure = short[int(rng.integers(len(short)))]
                    booked = procedure["booked"]
                    if cursor + timedelta(minutes=booked) > at(day, 19, 0):
                        break
                plans.append(
                    {
                        "day": day,
                        "room": room,
                        "service": service,
                        "procedure": procedure,
                        "start": cursor,
                        "booked": booked,
                    }  # fmt: skip
                )
                # The OR-3 afternoon block is booked tighter, so its delays carry into later cases.
                buffer = 30 if room == "OR-3" and position >= morning else 40
                cursor = ceil_5(cursor + timedelta(minutes=booked + buffer))
    plans.sort(key=lambda p: (p["day"], p["start"], p["room"]))
    for number, plan in enumerate(plans, start=1):
        plan["case_id"] = f"CASE-{number:04d}"
    return plans


def is_target(plan: dict) -> bool:
    return plan["room"] == "OR-3" and plan["service"] == "Orthopedics" and plan["start"].hour >= 12


def simulate_cases(plans: list[dict], hero_days: set):
    """Play out each room-day so turnovers, supply runs and cascades stay causally consistent."""
    cancelled = {p["case_id"] for p in plans if rng.random() < 0.03}
    targets = [p["case_id"] for p in plans if is_target(p) and p["case_id"] not in cancelled]
    stockouts = exact_subset(targets, 0.38)
    rows, truth = [], {}
    ordered = sorted(plans, key=lambda p: (p["day"], p["room"], p["start"]))
    free_at: dict = {}
    tray_short: set = set()
    surgeon_busy: dict = {}
    for plan in ordered:
        case_id, day, room = plan["case_id"], plan["day"], plan["room"]
        eligible = SURGEONS[plan["service"]]
        window = (plan["start"], plan["start"] + timedelta(minutes=plan["booked"]))
        free = [
            s for s in eligible
            if all(window[1] <= a or window[0] >= b for a, b in surgeon_busy.get((s, day), []))
        ]  # fmt: skip
        surgeon = str(choose(free or eligible))
        surgeon_busy.setdefault((surgeon, day), []).append(window)

        base = {
            "case_id": case_id,
            "event_date": day.isoformat(),
            "or_room_id": room,
            "service_line": plan["service"],
            "cpt_code": plan["procedure"]["cpt"],
            "procedure_name": plan["procedure"]["name"],
            "surgeon_id": surgeon,
            "scheduled_start_utc": iso(plan["start"]),
            "scheduled_duration_min": plan["booked"],
        }
        if case_id in cancelled:
            rows.append(
                base
                | {
                    "actual_start_utc": None,
                    "actual_duration_min": None,
                    "delay_min": 0,
                    "delay_reason_code": str(choose(["PATIENT_LATE", "EQUIPMENT_ISSUE"])),
                    "case_status": "CANCELLED",
                    "reimbursement_usd": 0.0,
                }  # fmt: skip
            )
            continue

        own = float(rng.gamma(1.3, 2.6)) if rng.random() < 0.55 else 0.0
        own_reason = str(choose(["PATIENT_LATE", "SURGEON_LATE", "EQUIPMENT_ISSUE"],
                                [0.45, 0.35, 0.20]))  # fmt: skip
        supply = run = 0.0
        if case_id in stockouts:
            run = clipped_normal(870, 180, 600, 1320)
            supply = clipped_normal(16, 2.5, 12, 20)
            tray_short.add(day)
        elif is_target(plan) and day in tray_short:
            # The borrowed tray is still in reprocessing for the rest of that afternoon.
            supply = clipped_normal(11, 2, 7, 15)
        ready = free_at.get((day, room), plan["start"])
        start = max(plan["start"] + timedelta(minutes=own), ready) + timedelta(minutes=supply)
        start = start.replace(second=0, microsecond=0)
        if start < ready:
            start += timedelta(minutes=1)
        delay = int((start - plan["start"]).total_seconds() // 60)
        ratio = plan["procedure"]["ratio"] * float(rng.normal(0.93, 0.05))
        duration = int(np.clip(round(plan["booked"] * ratio), 30, round(plan["booked"] * 1.25)))

        if day in hero_days:
            turnover = clipped_normal(21, 3.0, 15, 29)
        else:
            turnover = clipped_normal(29, 3.5, 21, 38)
        turnover_sec = round(turnover * 60)
        # +1 min between wheels-out and the start of cleanup.
        free_at[(day, room)] = start + timedelta(minutes=duration + 1, seconds=turnover_sec)

        if case_id in stockouts or (supply and delay >= 5):
            reason = "TURNOVER_DELAY"
        elif delay < 5:
            reason = "NONE"
        elif delay - own >= own:
            reason = "TURNOVER_DELAY"
        else:
            reason = own_reason
        mean, std = REIMBURSEMENT[plan["service"]]
        rows.append(
            base
            | {
                "actual_start_utc": iso(start),
                "actual_duration_min": duration,
                "delay_min": delay,
                "delay_reason_code": reason,
                "case_status": "COMPLETED",
                "reimbursement_usd": round(clipped_normal(mean, std, mean * 0.6, mean * 1.5), 2),
            }  # fmt: skip
        )
        truth[case_id] = plan | {
            "actual_start": start, "duration": duration, "turnover_sec": turnover_sec,
            "run_sec": round(run),
        }  # fmt: skip
    frame = pd.DataFrame(rows).sort_values("case_id").reset_index(drop=True)
    columns = [
        "case_id", "event_date", "or_room_id", "service_line", "cpt_code", "procedure_name",
        "surgeon_id", "scheduled_start_utc", "actual_start_utc", "scheduled_duration_min",
        "actual_duration_min", "delay_min", "delay_reason_code", "case_status",
        "reimbursement_usd",
    ]  # fmt: skip
    frame["actual_duration_min"] = frame["actual_duration_min"].astype("Int64")
    return frame[columns], dict(sorted(truth.items())), stockouts


# --- CV telemetry -------------------------------------------------------------------------


def build_telemetry(truth: dict, roster: dict, hero_days: set) -> pd.DataFrame:
    volume: dict = {}
    for case in truth.values():
        volume[case["day"]] = volume.get(case["day"], 0) + 1
    busy = [c for c, case in truth.items() if volume[case["day"]] >= 7]
    waiting = exact_subset(busy, 0.34)

    assists: dict[str, str] = {}
    for case_id, case in truth.items():
        day = case["day"]
        hero_on = day in hero_days
        if rng.random() < (0.55 if hero_on else 0.20):
            others = [e for e in roster[day]["rn_circulator"] if e != HERO]
            use_hero = hero_on and rng.random() < 0.80
            assists[case_id] = HERO if use_hero else str(choose(others))

    rows = []
    for case_id, case in truth.items():
        day, start = case["day"], case["actual_start"]
        end = start + timedelta(minutes=case["duration"])
        nurses = roster[day]["rn_circulator"]
        circulator = str(choose([n for n in nurses if n != HERO]))
        scrub = str(choose(roster[day]["scrub_tech"]))
        anesthetist = str(choose(roster[day]["anesthesiologist"]))
        sterile = str(choose(roster[day]["sterile_processing_tech"]))
        events = []

        def add(when, phase, kind, who, duration, count, cue="none", events=events):
            events.append((when, phase, kind, who, round(duration), count, cue))

        def minutes(value):
            return timedelta(minutes=value)

        add(start, "setup", "patient_in", circulator, 120, 4)
        add(start + minutes(4), "setup", "anesthesia_start", anesthetist,
            clipped_normal(480, 90, 300, 720), 5)  # fmt: skip
        add(start + minutes(23), "procedure", "incision", scrub, 60, 6, "timeout_called")
        if case["service"] == "Orthopedics" or rng.random() < 0.5:
            add(start + minutes(3), "setup", "tray_opened", scrub, 90, 4, "tray_count")
        if case["run_sec"]:
            add(start - timedelta(seconds=case["run_sec"] + 90), "setup",
                "staff_exit_supply_run", circulator, case["run_sec"], 2,
                "missing_arthroscopy_tray")  # fmt: skip
        elif rng.random() < 0.05:
            add(start + minutes(2), "setup", "staff_exit_supply_run", circulator,
                clipped_normal(240, 60, 120, 420), 3, "restock_gloves")  # fmt: skip
        if case_id in waiting:
            add(start + minutes(9), "setup", "instrument_wait", sterile,
                clipped_normal(660, 120, 420, 840), 4, "waiting_on_sterile_set")  # fmt: skip
        if case_id in assists:
            add(end + minutes(3), "turnover", "float_assist_arrival", assists[case_id],
                clipped_normal(420, 90, 240, 660), 4, "float_nurse_arrived")  # fmt: skip
        add(end, "procedure", "patient_out", circulator, 120, 5)
        turnover = case["turnover_sec"]
        add(end + minutes(1), "turnover", "cleanup_start", circulator, turnover * 0.45, 3)
        add(end + minutes(1) + timedelta(seconds=turnover), "turnover", "room_ready",
            circulator, turnover, 2, "room_ready_callout")  # fmt: skip

        for when, phase, kind, who, duration, count, cue in sorted(events, key=lambda e: e[0]):
            rows.append(
                {
                    "event_id": f"EVT-{len(rows) + 1:06d}",
                    "case_id": case_id,
                    "event_date": day.isoformat(),
                    "or_room_id": case["room"],
                    "timestamp_utc": iso(when),
                    "phase": phase,
                    "event_type": kind,
                    "primary_employee_id": who,
                    "duration_sec": duration,
                    "staff_count_in_room": count,
                    "audio_cue": cue,
                    "confidence_score": round(float(rng.uniform(0.86, 0.99)), 3),
                }
            )
    return pd.DataFrame(rows)


def build_audit(truth: dict, skus: pd.DataFrame) -> pd.DataFrame:
    by_category = {c: g.to_dict(orient="records") for c, g in skus.groupby("category", sort=False)}
    # Sample month by month so every month carries a comparable amount of waste.
    wasteful: set = set()
    for month in sorted({case["day"].month for case in truth.values()}):
        ids = [c for c, case in truth.items() if case["day"].month == month]
        weights = np.array(
            [2.4 if truth[c]["service"] in ("Orthopedics", "Cardiology") else 1.0 for c in ids]
        )
        size = round(len(ids) * 0.221)
        picked = rng.choice(len(ids), size=size, replace=False, p=weights / weights.sum())
        wasteful |= {ids[i] for i in picked}
    rows = []
    for case_id, case in truth.items():
        lines = []
        total = int(rng.integers(3, 7))
        used_ids: set = set()
        if case_id in wasteful:
            high = by_category["Sterile_Consumable"]
            item = high[int(rng.integers(len(high)))]
            wasted = int(choose([1, 2], [0.8, 0.2]))
            used = int(choose([0, 1]))
            lines.append((item, used + wasted, used + wasted, used, True))
            used_ids.add(item["sku_id"])
        while len(lines) < total:
            category = str(choose(["PPE", "Pharma", "Sterile_Consumable", "Implant"],
                                  [0.4, 0.3, 0.2, 0.1]))  # fmt: skip
            options = by_category[category]
            item = options[int(rng.integers(len(options)))]
            if item["sku_id"] in used_ids:
                continue
            used_ids.add(item["sku_id"])
            quantity = int(rng.integers(2, 9)) if category == "PPE" else 1
            spare = int(rng.random() < 0.15)  # pulled, left sealed, returned to stock
            lines.append((item, quantity + spare, quantity, quantity, False))
        for item, pulled, opened, used, unbilled in lines:
            rows.append(
                {
                    "audit_id": f"AUD-{len(rows) + 1:06d}",
                    "case_id": case_id,
                    "event_date": case["day"].isoformat(),
                    "or_room_id": case["room"],
                    "sku_id": item["sku_id"],
                    "qty_pulled": pulled,
                    "qty_opened": opened,
                    "qty_actually_used": used,
                    "qty_wasted": opened - used,
                    "wasted_cost_usd": round((opened - used) * item["unit_cost_usd"], 2),
                    "unbilled_usage_flag": unbilled,
                    "detection_confidence": round(float(rng.uniform(0.85, 0.99)), 3),
                }
            )
    return pd.DataFrame(rows)


def build_stock(
    days: list[date], skus: pd.DataFrame, audit: pd.DataFrame, truth: dict, stockouts: set
) -> pd.DataFrame:
    opened = audit.groupby(["event_date", "or_room_id", "sku_id"])["qty_opened"].sum().to_dict()
    tray_days = {truth[c]["day"] for c in stockouts}
    items = skus.to_dict(orient="records")
    on_hand = {(r, s["sku_id"]): s["par_level_per_or"] for r in ROOMS for s in items}
    rows = []
    for day in days:
        for room in ROOMS:
            for item in items:
                sku, par = item["sku_id"], item["par_level_per_or"]
                opening = on_hand[(room, sku)]
                demand = int(opened.get((day.isoformat(), room, sku), 0))
                if item["category"] in ("PPE", "Pharma"):
                    demand += int(rng.poisson(par * 0.08))
                short = False
                if sku == TRAY_SKU:
                    demand = int(room == "OR-3" or rng.random() < 0.3)
                    short = room == "OR-3" and day in tray_days
                elif rng.random() < 0.0015:
                    short = True
                if short:
                    consumed, restocked = opening, 0
                else:
                    restocked = 0
                    if opening - demand <= item["reorder_point"]:
                        restocked = max(0, par - (opening - demand))
                    consumed = min(demand, opening + restocked)
                closing = opening - consumed + restocked
                rush = round(float(rng.uniform(180, 420)), 2) if short else 0.0
                rows.append(
                    {
                        "stock_record_id": f"STK-{len(rows) + 1:06d}",
                        "event_date": day.isoformat(),
                        "or_room_id": room,
                        "sku_id": sku,
                        "opening_qty": opening,
                        "consumed_qty": consumed,
                        "restocked_qty": restocked,
                        "closing_qty": closing,
                        "stockout_flag": short,
                        "rush_order_cost_usd": rush,
                    }
                )
                # An emptied bin is replenished before the next operating day starts.
                on_hand[(room, sku)] = closing
    return pd.DataFrame(rows)


def read_raw(relative: str) -> pd.DataFrame:
    path = RAW / relative
    if not path.exists():
        raise SystemExit(f"Missing raw file {path}. Run `make data-fetch` first.")
    return pd.read_csv(path)


def main() -> None:
    utilization = read_raw("or_utilization/2022_Q1_OR_Utilization.csv")
    inventory = read_raw("supply_chain/inventory_data.csv")
    hr = read_raw("hr_attrition/WA_Fn-UseC_-HR-Employee-Attrition.csv")
    scheduling = read_raw("staff_scheduling/staff_scheduling_dataset.csv")
    callout_rate = float(
        (scheduling["Absenteeism (Days)"] / scheduling["Workdays per Month"]).median() * 0.4
    )

    days = operating_days()
    employees = build_employees(hr)
    skus = build_skus(inventory)
    pool = procedure_pool(utilization)
    shifts, roster, hero_days = build_shifts(employees, days, callout_rate)
    cases, truth, stockouts = simulate_cases(plan_cases(days, pool), hero_days)
    telemetry = build_telemetry(truth, roster, hero_days)
    audit = build_audit(truth, skus)
    stock = build_stock(days, skus, audit, truth, stockouts)

    OUT.mkdir(parents=True, exist_ok=True)
    tables = {
        "ehr_cases": cases,
        "hr_employees": employees,
        "staff_shifts": shifts,
        "inventory_skus": skus,
        "inventory_daily_stock": stock,
        "cv_room_telemetry": telemetry,
        "cv_consumable_audit": audit,
    }
    for name, frame in tables.items():
        frame.to_csv(OUT / f"{name}.csv", index=False, lineterminator="\n", encoding="utf-8")
        print(f"[ok] {name}.csv: {len(frame)} rows")


if __name__ == "__main__":
    main()
