# ruff: noqa: E501  (the Markdown provenance table has long rows)
"""Validate the processed tables and planted signals, then export the handoff artifacts."""

import sys
from pathlib import Path

import pandas as pd

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO))

from contracts.schemas import TwinBaseline  # noqa: E402

OUT = REPO / "data_pipeline" / "data" / "processed"
ROOMS = ["OR-1", "OR-2", "OR-3", "OR-4"]
HERO = "EMP-014"
TRAY_SKU = "SKU-007"
HORIZON_18M = 540
WINDOW_DAYS = 90

# column -> (kind, sql type). A trailing "?" on the kind marks a nullable column.
TABLES: dict[str, dict[str, tuple[str, str]]] = {
    "hr_employees": {
        "employee_id": ("str", "text"),
        "full_name": ("str", "text"),
        "role": ("str", "text"),
        "department": ("str", "text"),
        "hire_date": ("date", "date"),
        "tenure_years": ("num", "numeric(5,1)"),
        "hourly_rate_usd": ("num", "numeric(8,2)"),
        "overtime_multiplier": ("num", "numeric(4,2)"),
        "overtime_eligible": ("bool", "boolean"),
        "certifications": ("str", "text"),
        "satisfaction_score": ("num", "numeric(3,1)"),
        "attrition_risk_score": ("num", "numeric(4,2)"),
    },
    "inventory_skus": {
        "sku_id": ("str", "text"),
        "item_name": ("str", "text"),
        "category": ("str", "text"),
        "unit_cost_usd": ("num", "numeric(10,2)"),
        "par_level_per_or": ("int", "integer"),
        "reorder_point": ("int", "integer"),
        "max_capacity": ("int", "integer"),
        "supplier_lead_time_days": ("int", "integer"),
        "lead_time_std_days": ("num", "numeric(6,2)"),
        "vendor_id": ("str", "text"),
    },
    "ehr_cases": {
        "case_id": ("str", "text"),
        "event_date": ("date", "date"),
        "or_room_id": ("str", "text"),
        "service_line": ("str", "text"),
        "cpt_code": ("int", "integer"),
        "procedure_name": ("str", "text"),
        "surgeon_id": ("str", "text"),
        "scheduled_start_utc": ("ts", "timestamptz"),
        "actual_start_utc": ("ts?", "timestamptz"),
        "scheduled_duration_min": ("int", "integer"),
        "actual_duration_min": ("int?", "integer"),
        "delay_min": ("int", "integer"),
        "delay_reason_code": ("str", "text"),
        "case_status": ("str", "text"),
        "reimbursement_usd": ("num", "numeric(12,2)"),
    },
    "staff_shifts": {
        "shift_id": ("str", "text"),
        "event_date": ("date", "date"),
        "employee_id": ("str", "text"),
        "assigned_or_room_id": ("str", "text"),
        "shift_type": ("str", "text"),
        "scheduled_start_utc": ("ts", "timestamptz"),
        "scheduled_end_utc": ("ts", "timestamptz"),
        "actual_clock_in_utc": ("ts?", "timestamptz"),
        "actual_clock_out_utc": ("ts?", "timestamptz"),
        "overtime_minutes": ("int", "integer"),
        "callout_flag": ("bool", "boolean"),
        "float_coverage_flag": ("bool", "boolean"),
    },
    "inventory_daily_stock": {
        "stock_record_id": ("str", "text"),
        "event_date": ("date", "date"),
        "or_room_id": ("str", "text"),
        "sku_id": ("str", "text"),
        "opening_qty": ("int", "integer"),
        "consumed_qty": ("int", "integer"),
        "restocked_qty": ("int", "integer"),
        "closing_qty": ("int", "integer"),
        "stockout_flag": ("bool", "boolean"),
        "rush_order_cost_usd": ("num", "numeric(10,2)"),
    },
    "cv_room_telemetry": {
        "event_id": ("str", "text"),
        "case_id": ("str", "text"),
        "event_date": ("date", "date"),
        "or_room_id": ("str", "text"),
        "timestamp_utc": ("ts", "timestamptz"),
        "phase": ("str", "text"),
        "event_type": ("str", "text"),
        "primary_employee_id": ("str", "text"),
        "duration_sec": ("int", "integer"),
        "staff_count_in_room": ("int", "integer"),
        "audio_cue": ("str", "text"),
        "confidence_score": ("num", "numeric(4,3)"),
    },
    "cv_consumable_audit": {
        "audit_id": ("str", "text"),
        "case_id": ("str", "text"),
        "event_date": ("date", "date"),
        "or_room_id": ("str", "text"),
        "sku_id": ("str", "text"),
        "qty_pulled": ("int", "integer"),
        "qty_opened": ("int", "integer"),
        "qty_actually_used": ("int", "integer"),
        "qty_wasted": ("int", "integer"),
        "wasted_cost_usd": ("num", "numeric(10,2)"),
        "unbilled_usage_flag": ("bool", "boolean"),
        "detection_confidence": ("num", "numeric(4,3)"),
    },
}
ENUMS = {
    ("hr_employees", "role"): {
        "rn_circulator",
        "scrub_tech",
        "surgeon",
        "anesthesiologist",
        "sterile_processing_tech",
        "or_coordinator",
    },  # fmt: skip
    ("inventory_skus", "category"): {
        "Surgical_Tray",
        "Sterile_Consumable",
        "Implant",
        "PPE",
        "Pharma",
    },  # fmt: skip
    ("ehr_cases", "service_line"): {"Orthopedics", "General", "Cardiology", "ENT", "Urology"},
    ("ehr_cases", "delay_reason_code"): {
        "NONE",
        "TURNOVER_DELAY",
        "PATIENT_LATE",
        "SURGEON_LATE",
        "EQUIPMENT_ISSUE",
    },  # fmt: skip
    ("ehr_cases", "case_status"): {"COMPLETED", "CANCELLED"},
    ("staff_shifts", "shift_type"): {"MORNING", "AFTERNOON", "FULL_DAY"},
    ("cv_room_telemetry", "phase"): {"setup", "procedure", "turnover", "idle"},
    ("cv_room_telemetry", "event_type"): {
        "patient_in",
        "anesthesia_start",
        "incision",
        "tray_opened",
        "staff_exit_supply_run",
        "instrument_wait",
        "float_assist_arrival",
        "patient_out",
        "cleanup_start",
        "room_ready",
    },  # fmt: skip
}
PRIMARY_KEYS = {name: next(iter(columns)) for name, columns in TABLES.items()}
FOREIGN_KEYS = [
    ("ehr_cases", "surgeon_id", "hr_employees", "employee_id"),
    ("staff_shifts", "employee_id", "hr_employees", "employee_id"),
    ("inventory_daily_stock", "sku_id", "inventory_skus", "sku_id"),
    ("cv_room_telemetry", "case_id", "ehr_cases", "case_id"),
    ("cv_room_telemetry", "primary_employee_id", "hr_employees", "employee_id"),
    ("cv_consumable_audit", "case_id", "ehr_cases", "case_id"),
    ("cv_consumable_audit", "sku_id", "inventory_skus", "sku_id"),
]
ROOM_COLUMNS = {
    "ehr_cases": "or_room_id",
    "staff_shifts": "assigned_or_room_id",
    "inventory_daily_stock": "or_room_id",
    "cv_room_telemetry": "or_room_id",
    "cv_consumable_audit": "or_room_id",
}


class ValidationError(Exception):
    pass


def check(condition: bool, message: str) -> None:
    if not condition:
        raise ValidationError(message)


def load() -> dict[str, pd.DataFrame]:
    frames = {}
    for name, columns in TABLES.items():
        path = OUT / f"{name}.csv"
        check(path.exists(), f"missing {path}; run `make data-build`")
        raw = pd.read_csv(path, dtype=str, keep_default_na=False)
        check(list(raw.columns) == list(columns), f"{name}: unexpected columns {list(raw.columns)}")
        frame = pd.DataFrame()
        for column, (kind, _) in columns.items():
            values = raw[column]
            nullable = kind.endswith("?")
            kind = kind.rstrip("?")
            blank = values == ""
            check(nullable or not blank.any(), f"{name}.{column}: unexpected nulls")
            present = values[~blank]
            if kind == "int":
                check(present.str.fullmatch(r"-?\d+").all(), f"{name}.{column}: non-integer")
                frame[column] = pd.to_numeric(values.where(~blank)).astype("Int64")
            elif kind == "num":
                frame[column] = pd.to_numeric(values, errors="raise")
            elif kind == "bool":
                check(present.isin(["True", "False"]).all(), f"{name}.{column}: non-boolean")
                frame[column] = values == "True"
            elif kind == "ts":
                check(
                    present.str.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ").all(),
                    f"{name}.{column}: bad timestamp format",
                )
                frame[column] = pd.to_datetime(values.where(~blank), utc=True)
            elif kind == "date":
                frame[column] = pd.to_datetime(values, format="%Y-%m-%d").dt.date.astype(str)
            else:
                frame[column] = values
        frames[name] = frame
    return frames


def check_no_overlap(frame: pd.DataFrame, group: list[str], start: str, end: str, label: str):
    ordered = frame.sort_values(group + [start])
    previous_end = ordered.groupby(group)[end].shift()
    clashes = ordered[previous_end.notna() & (ordered[start] < previous_end)]
    check(clashes.empty, f"{label}: {len(clashes)} overlaps, first:\n{clashes.head(1).T}")


def validate_integrity(t: dict[str, pd.DataFrame]) -> None:
    for name, key in PRIMARY_KEYS.items():
        check(not t[name][key].duplicated().any(), f"{name}: duplicate {key}")
    for child, column, parent, key in FOREIGN_KEYS:
        orphans = set(t[child][column]) - set(t[parent][key])
        check(not orphans, f"{child}.{column}: orphans {sorted(orphans)[:5]}")
    for name, column in ROOM_COLUMNS.items():
        check(set(t[name][column]) <= set(ROOMS), f"{name}.{column}: unknown room")
    for (name, column), allowed in ENUMS.items():
        extra = set(t[name][column]) - allowed
        check(not extra, f"{name}.{column}: unexpected values {extra}")
    for name, frame in t.items():
        if "event_date" in frame:
            check(
                frame["event_date"].between("2026-09-01", "2026-11-30").all(),
                f"{name}: event_date outside the 90-day window",
            )

    employees = t["hr_employees"]
    expected = {
        "rn_circulator": 12, "scrub_tech": 8, "surgeon": 5, "anesthesiologist": 4,
        "sterile_processing_tech": 3, "or_coordinator": 3,
    }  # fmt: skip
    check(employees["role"].value_counts().to_dict() == expected, "hr_employees: role mix")
    check(len(t["inventory_skus"]) == 80, "inventory_skus: expected 80 SKUs")

    cases = t["ehr_cases"]
    check(500 <= len(cases) <= 650, f"ehr_cases: {len(cases)} rows, expected 500-650")
    done = cases[cases["case_status"] == "COMPLETED"].copy()
    check(done[["actual_start_utc", "actual_duration_min"]].notna().all().all(),
          "completed cases need actuals")  # fmt: skip
    cancelled = cases[cases["case_status"] == "CANCELLED"]
    check(cancelled[["actual_start_utc", "actual_duration_min"]].isna().all().all(),
          "cancelled cases must not carry actuals")  # fmt: skip
    scheduled = cases.copy()
    scheduled["end"] = scheduled["scheduled_start_utc"] + pd.to_timedelta(
        scheduled["scheduled_duration_min"].astype(int), unit="min"
    )
    check((scheduled["scheduled_start_utc"].dt.hour >= 7).all(), "case booked before 07:00")
    closing = scheduled["scheduled_start_utc"].dt.normalize() + pd.Timedelta(hours=19)
    check((scheduled["end"] <= closing).all(), "case booked past 19:00")
    done["end"] = done["actual_start_utc"] + pd.to_timedelta(
        done["actual_duration_min"].astype(int), unit="min"
    )
    check_no_overlap(scheduled, ["or_room_id"], "scheduled_start_utc", "end", "scheduled cases")
    check_no_overlap(done, ["or_room_id"], "actual_start_utc", "end", "actual cases")
    lag = (done["actual_start_utc"] - done["scheduled_start_utc"]).dt.total_seconds() / 60
    check((lag.astype(int) == done["delay_min"].astype(int)).all(), "delay_min mismatch")

    shifts = t["staff_shifts"]
    check_no_overlap(shifts, ["employee_id"], "scheduled_start_utc", "scheduled_end_utc",
                     "scheduled shifts")  # fmt: skip
    worked = shifts[~shifts["callout_flag"]]
    check(worked[["actual_clock_in_utc", "actual_clock_out_utc"]].notna().all().all(),
          "worked shifts need clock times")  # fmt: skip
    check_no_overlap(worked, ["employee_id"], "actual_clock_in_utc", "actual_clock_out_utc",
                     "actual shifts")  # fmt: skip

    events = t["cv_room_telemetry"].merge(
        done[["case_id", "actual_start_utc", "end", "or_room_id", "event_date"]],
        on="case_id", how="left", suffixes=("", "_case"),
    )  # fmt: skip
    check(events["actual_start_utc"].notna().all(), "telemetry attached to a non-completed case")
    margin = pd.Timedelta(minutes=45)
    check(
        events["timestamp_utc"]
        .between(events["actual_start_utc"] - margin, events["end"] + margin)
        .all(),
        "telemetry timestamp outside case window +/- 45 min",
    )
    for column in ("or_room_id", "event_date"):
        check((events[column] == events[f"{column}_case"]).all(), f"telemetry {column} mismatch")
    per_case = events.groupby("case_id").size()
    check(set(per_case.index) == set(done["case_id"]), "every completed case needs telemetry")
    check(per_case.between(6, 12).all(), "telemetry rows per case must be 6-12")
    on_shift = set(zip(worked["event_date"], worked["employee_id"], strict=True))
    seen = set(zip(events["event_date"], events["primary_employee_id"], strict=True))
    check(seen <= on_shift, "telemetry names an employee who was not on shift")

    audit = t["cv_consumable_audit"].merge(
        done[["case_id", "or_room_id", "event_date"]], on="case_id", how="left",
        suffixes=("", "_case"),
    )  # fmt: skip
    for column in ("or_room_id", "event_date"):
        check((audit[column] == audit[f"{column}_case"]).all(), f"audit {column} mismatch")
    rows_per_case = audit.groupby("case_id").size()
    check(set(rows_per_case.index) == set(done["case_id"]), "every completed case needs audit rows")
    check(rows_per_case.between(3, 6).all(), "audit rows per case must be 3-6")
    check(
        ((audit["qty_pulled"] >= audit["qty_opened"])
         & (audit["qty_opened"] >= audit["qty_actually_used"])
         & (audit["qty_wasted"] == audit["qty_opened"] - audit["qty_actually_used"])).all(),
        "audit quantities inconsistent",
    )  # fmt: skip

    stock = t["inventory_daily_stock"]
    check(not stock.duplicated(["event_date", "or_room_id", "sku_id"]).any(), "duplicate stock row")
    balance = stock["opening_qty"] - stock["consumed_qty"] + stock["restocked_qty"]
    check((balance == stock["closing_qty"]).all(), "stock arithmetic broken")
    check((stock[["opening_qty", "consumed_qty", "restocked_qty", "closing_qty"]] >= 0).all().all(),
          "negative stock quantity")  # fmt: skip
    ordered = stock.sort_values(["or_room_id", "sku_id", "event_date"])
    carried = ordered.groupby(["or_room_id", "sku_id"])["closing_qty"].shift()
    check((ordered["opening_qty"] == carried)[carried.notna()].all(), "opening != prior closing")


def validate_signals(t: dict[str, pd.DataFrame]) -> dict:
    cases, events = t["ehr_cases"], t["cv_room_telemetry"]
    shifts, stock = t["staff_shifts"], t["inventory_daily_stock"]
    audit, skus = t["cv_consumable_audit"], t["inventory_skus"]
    done = cases[cases["case_status"] == "COMPLETED"].copy()
    s: dict = {}

    # 1. OR-3 supply bottleneck
    tray = skus.set_index("sku_id").loc[TRAY_SKU]
    check(tray["item_name"] == "Arthroscopy Instrument Tray", "SKU-007 has the wrong name")
    target = (
        (done["or_room_id"] == "OR-3")
        & (done["service_line"] == "Orthopedics")
        & (done["scheduled_start_utc"].dt.hour >= 12)
    )
    runs = events[events["audio_cue"] == "missing_arthroscopy_tray"]
    check((runs["event_type"] == "staff_exit_supply_run").all(), "tray cue on wrong event type")
    check(set(runs["case_id"]) <= set(done[target]["case_id"]), "tray run outside OR-3 PM Ortho")
    check(runs["duration_sec"].between(600, 1320).all(), "supply run outside 600-1320s")
    done["tray_run"] = done["case_id"].isin(runs["case_id"])
    tray_out = stock[(stock["sku_id"] == TRAY_SKU) & stock["stockout_flag"]]
    check((tray_out["or_room_id"] == "OR-3").all(), "SKU-007 stockout outside OR-3")
    check(set(tray_out["event_date"]) == set(done[done["tray_run"]]["event_date"]),
          "SKU-007 stockout days do not match supply-run days")  # fmt: skip
    pm = done[target]
    others = done[done["or_room_id"] != "OR-3"]
    s["or3_pm_ortho_cases"] = int(len(pm))
    s["or3_pm_ortho_stockout_rate"] = float(pm["tray_run"].mean())
    s["or3_pm_ortho_mean_delay_min"] = float(pm["delay_min"].mean())
    s["non_or3_mean_delay_min"] = float(others["delay_min"].mean())
    s["or3_delay_gap_min"] = s["or3_pm_ortho_mean_delay_min"] - s["non_or3_mean_delay_min"]
    s["or3_stockout_case_mean_delay_min"] = float(pm[pm["tray_run"]]["delay_min"].mean())
    s["or3_no_stockout_case_mean_delay_min"] = float(pm[~pm["tray_run"]]["delay_min"].mean())
    s["or3_delay_stockout_correlation"] = float(
        pm["tray_run"].astype(float).corr(pm["delay_min"].astype(float))
    )
    s["supply_run_mean_sec"] = float(runs["duration_sec"].astype(float).mean())
    s["sku007_stockout_days"] = int(len(tray_out))
    check(0.33 <= s["or3_pm_ortho_stockout_rate"] <= 0.43, f"stockout rate off: {s}")
    check(s["or3_delay_gap_min"] >= 8, f"OR-3 delay gap {s['or3_delay_gap_min']:.2f} < 8 min")
    check(s["or3_delay_stockout_correlation"] >= 0.4, "delay not correlated with supply runs")
    masked = done[done["tray_run"]]["delay_reason_code"]
    check((masked == "TURNOVER_DELAY").all(), "stockout delays must be coded TURNOVER_DELAY")

    # 2. Hidden key employee
    hero = t["hr_employees"].set_index("employee_id").loc[HERO]
    check(hero["full_name"] == "Sarah Chen" and hero["role"] == "rn_circulator", "EMP-014 identity")
    check(56 <= hero["hourly_rate_usd"] <= 62, "EMP-014 rate outside $56-62")
    hero_shifts = shifts[(shifts["employee_id"] == HERO) & ~shifts["callout_flag"]]
    operating = shifts["event_date"].nunique()
    hero_days = set(hero_shifts["event_date"])
    s["operating_days"] = int(operating)
    s["emp014_on_shift_share"] = len(hero_days) / operating
    turnover = events[events["event_type"] == "room_ready"]
    on = turnover[turnover["event_date"].isin(hero_days)]["duration_sec"].astype(float) / 60
    off = turnover[~turnover["event_date"].isin(hero_days)]["duration_sec"].astype(float) / 60
    s["turnover_on_min"], s["turnover_off_min"] = float(on.mean()), float(off.mean())
    s["turnover_improvement"] = 1 - s["turnover_on_min"] / s["turnover_off_min"]
    floats = events[events["event_type"] == "float_assist_arrival"]
    s["float_assist_events"] = int(len(floats))
    s["emp014_float_share"] = float((floats["primary_employee_id"] == HERO).mean())
    other_rn = t["hr_employees"].query("role == 'rn_circulator' and employee_id != @HERO")
    rest = shifts[shifts["employee_id"].isin(other_rn["employee_id"]) & ~shifts["callout_flag"]]
    s["emp014_mean_overtime_min"] = float(hero_shifts["overtime_minutes"].astype(float).mean())
    s["other_rn_mean_overtime_min"] = float(rest["overtime_minutes"].astype(float).mean())
    check(0.55 <= s["emp014_on_shift_share"] <= 0.65, "EMP-014 should work ~60% of days")
    check(
        s["turnover_improvement"] >= 0.20, f"turnover improvement {s['turnover_improvement']:.3f}"
    )
    check(0.55 <= s["emp014_float_share"] <= 0.75, f"float share {s['emp014_float_share']:.3f}")
    check(hero_shifts["float_coverage_flag"].all(), "EMP-014 shifts need float_coverage_flag")
    check(s["emp014_mean_overtime_min"] >= 2 * s["other_rn_mean_overtime_min"],
          "EMP-014 overtime not elevated")  # fmt: skip

    # 3. Sterile processing bottleneck
    sterile = t["hr_employees"].query("role == 'sterile_processing_tech'")
    check(len(sterile) == 3, "sterile processing headcount must be 3")
    volume = done.groupby("event_date").size()
    busy_days = set(volume[volume >= 7].index)
    waits = events[events["event_type"] == "instrument_wait"]
    check(set(waits["event_date"]) <= busy_days, "instrument_wait on a low-volume day")
    check(set(waits["primary_employee_id"]) <= set(sterile["employee_id"]),
          "instrument_wait not tied to sterile processing")  # fmt: skip
    busy_cases = done[done["event_date"].isin(busy_days)]
    s["high_volume_days"] = len(busy_days)
    s["instrument_wait_events"] = int(len(waits))
    s["instrument_wait_rate_high_volume"] = len(waits) / len(busy_cases)
    s["instrument_wait_mean_min"] = float(waits["duration_sec"].astype(float).mean() / 60)
    check(9 <= s["instrument_wait_mean_min"] <= 13, "instrument_wait mean not ~11 min")
    check(s["instrument_wait_rate_high_volume"] >= 0.2, "instrument_wait too rare")

    # 4. Preference card waste
    priced = audit.merge(skus[["sku_id", "category", "unit_cost_usd"]], on="sku_id")
    recomputed = priced["qty_wasted"].astype(float) * priced["unit_cost_usd"]
    check(((recomputed - priced["wasted_cost_usd"]).abs() < 0.01).all(), "wasted cost mismatch")
    waste = priced[priced["unbilled_usage_flag"]]
    check((waste["category"] == "Sterile_Consumable").all(), "waste rows must be sterile")
    check(waste["unit_cost_usd"].between(140, 650).all(), "waste unit cost outside $140-650")
    check((waste["qty_opened"] > waste["qty_actually_used"]).all(), "waste rows need opened>used")
    wasteful = done["case_id"].isin(waste["case_id"])
    favoured = done["service_line"].isin(["Orthopedics", "Cardiology"])
    s["waste_case_share"] = float(wasteful.mean())
    s["waste_case_share_ortho_cardio"] = float(wasteful[favoured].mean())
    s["waste_case_share_other"] = float(wasteful[~favoured].mean())
    s["waste_cost_90d_usd"] = float(priced["wasted_cost_usd"].sum())
    s["waste_cost_18mo_usd"] = s["waste_cost_90d_usd"] * HORIZON_18M / WINDOW_DAYS
    monthly = priced.groupby(priced["event_date"].str[:7])["wasted_cost_usd"].sum()
    s["waste_cost_by_month_usd"] = {month: round(float(v), 2) for month, v in monthly.items()}
    check(0.19 <= s["waste_case_share"] <= 0.25, f"waste case share {s['waste_case_share']:.3f}")
    check(s["waste_case_share_ortho_cardio"] > s["waste_case_share_other"], "waste not skewed")
    check(monthly.between(15_000, 25_000).all(), f"monthly waste outside $15-25K: {monthly}")
    check(250_000 <= s["waste_cost_18mo_usd"] <= 480_000, "18-month waste out of range")
    return {k: round(v, 4) if isinstance(v, float) else v for k, v in s.items()}


def distribution(values: pd.Series, dist: str = "empirical") -> dict:
    values = values.dropna().astype(float)
    return {
        "dist": dist,
        "mean": round(float(values.mean()), 3),
        "std": round(float(values.std()), 3),
        "p50": round(float(values.quantile(0.5)), 3),
        "p90": round(float(values.quantile(0.9)), 3),
    }


def build_baseline(t: dict[str, pd.DataFrame], s: dict) -> TwinBaseline:
    cases, events = t["ehr_cases"], t["cv_room_telemetry"]
    shifts, employees = t["staff_shifts"], t["hr_employees"]
    skus, stock = t["inventory_skus"], t["inventory_daily_stock"]
    done = cases[cases["case_status"] == "COMPLETED"]
    hero_days = set(shifts[(shifts["employee_id"] == HERO) & ~shifts["callout_flag"]]["event_date"])
    turnover = events[events["event_type"] == "room_ready"]
    turnover_min = turnover["duration_sec"].astype(float) / 60
    on = turnover["event_date"].isin(hero_days)
    pm = done[
        (done["or_room_id"] == "OR-3")
        & (done["service_line"] == "Orthopedics")
        & (done["scheduled_start_utc"].dt.hour >= 12)
    ]

    def event_minutes(mask) -> pd.Series:
        return events[mask]["duration_sec"].astype(float) / 60

    distributions = {
        "case_duration_min": distribution(done["actual_duration_min"]),
        "scheduled_duration_min": distribution(done["scheduled_duration_min"]),
        "case_delay_min": distribution(done["delay_min"]),
        "or3_pm_ortho_delay_min": distribution(pm["delay_min"]),
        "non_or3_delay_min": distribution(done[done["or_room_id"] != "OR-3"]["delay_min"]),
        "turnover_min": distribution(turnover_min),
        "turnover_min_emp014_on": distribution(turnover_min[on], "normal"),
        "turnover_min_emp014_off": distribution(turnover_min[~on], "normal"),
        "or3_tray_supply_run_min": distribution(
            event_minutes(events["audio_cue"] == "missing_arthroscopy_tray"), "normal"
        ),
        "instrument_wait_min": distribution(
            event_minutes(events["event_type"] == "instrument_wait"), "normal"
        ),
        "cases_per_day": distribution(done.groupby("event_date").size()),
        "reimbursement_usd": distribution(done["reimbursement_usd"]),
        "supplier_lead_time_days": distribution(skus["supplier_lead_time_days"]),
        "shift_overtime_min": distribution(shifts[~shifts["callout_flag"]]["overtime_minutes"]),
    }
    for line, group in done.groupby("service_line"):
        distributions[f"case_duration_min_{line.lower()}"] = distribution(
            group["actual_duration_min"]
        )

    probabilities = {
        "case_cancellation": float((cases["case_status"] == "CANCELLED").mean()),
        "case_delayed_over_15_min": float((done["delay_min"] > 15).mean()),
        "staff_callout": float(shifts["callout_flag"].mean()),
        "or3_pm_ortho_sku007_stockout": s["or3_pm_ortho_stockout_rate"],
        "emp014_on_shift": s["emp014_on_shift_share"],
        "emp014_float_assist_share": s["emp014_float_share"],
        "instrument_wait_per_case_high_volume_day": s["instrument_wait_rate_high_volume"],
        "preference_card_waste_case": s["waste_case_share"],
        "sku_day_stockout": float(stock["stockout_flag"].mean()),
    }

    resources = {f"{role}_count": int(n) for role, n in employees["role"].value_counts().items()}
    resources |= {"or_rooms": len(ROOMS), "staff_total": len(employees), "sku_count": len(skus)}

    rate = employees.groupby("role")["hourly_rate_usd"].mean()
    paid = shifts[~shifts["callout_flag"]].merge(employees, on="employee_id")
    hours = (paid["actual_clock_out_utc"] - paid["actual_clock_in_utc"]).dt.total_seconds() / 3600
    overtime_hours = paid["overtime_minutes"].astype(float) / 60
    premium = overtime_hours * (paid["overtime_multiplier"] - 1) * paid["overtime_eligible"]
    paid["pay"] = (hours + premium) * paid["hourly_rate_usd"]
    economics = {
        "revenue_90d_usd": float(done["reimbursement_usd"].sum()),
        "mean_reimbursement_per_case_usd": float(done["reimbursement_usd"].mean()),
        "completed_cases_90d": float(len(done)),
        "rn_circulator_mean_hourly_usd": float(rate["rn_circulator"]),
        "sterile_tech_mean_hourly_usd": float(rate["sterile_processing_tech"]),
        "emp014_hourly_usd": float(employees.set_index("employee_id").loc[HERO, "hourly_rate_usd"]),
        "emp014_payroll_90d_usd": float(paid[paid["employee_id"] == HERO]["pay"].sum()),
        "hourly_staff_payroll_90d_usd": float(paid["pay"].sum()),
        "rush_order_cost_90d_usd": float(stock["rush_order_cost_usd"].sum()),
        "waste_cost_90d_usd": s["waste_cost_90d_usd"],
        "waste_cost_18mo_extrapolated_usd": s["waste_cost_18mo_usd"],
        "sku007_unit_cost_usd": float(skus.set_index("sku_id").loc[TRAY_SKU, "unit_cost_usd"]),
        # Planning assumption, not derived from any dataset.
        "assumed_or_minute_cost_usd": 62.0,
    }

    hidden = {
        "or3_supply_bottleneck": {
            "or_room_id": "OR-3",
            "sku_id": TRAY_SKU,
            "item_name": "Arthroscopy Instrument Tray",
            "current_par_level": int(skus.set_index("sku_id").loc[TRAY_SKU, "par_level_per_or"]),
            "pm_ortho_stockout_rate": s["or3_pm_ortho_stockout_rate"],
            "pm_ortho_mean_delay_min": s["or3_pm_ortho_mean_delay_min"],
            "non_or3_mean_delay_min": s["non_or3_mean_delay_min"],
            "mean_supply_run_sec": s["supply_run_mean_sec"],
            "ehr_masking_reason_code": "TURNOVER_DELAY",
        },
        "key_employee": {
            "employee_id": HERO,
            "full_name": "Sarah Chen",
            "turnover_on_shift_min": s["turnover_on_min"],
            "turnover_off_shift_min": s["turnover_off_min"],
            "turnover_improvement": s["turnover_improvement"],
            "float_assist_share": s["emp014_float_share"],
            "mean_overtime_min": s["emp014_mean_overtime_min"],
            "other_rn_mean_overtime_min": s["other_rn_mean_overtime_min"],
        },
        "sterile_processing_bottleneck": {
            "sterile_tech_count": 3,
            "high_volume_threshold_cases": 7,
            "high_volume_days": s["high_volume_days"],
            "instrument_wait_events": s["instrument_wait_events"],
            "instrument_wait_mean_min": s["instrument_wait_mean_min"],
        },
        "preference_card_waste": {
            "waste_case_share": s["waste_case_share"],
            "waste_cost_90d_usd": s["waste_cost_90d_usd"],
            "waste_cost_18mo_usd": s["waste_cost_18mo_usd"],
        },
    }

    def rounded(mapping: dict) -> dict:
        return {k: round(v, 4) if isinstance(v, float) else v for k, v in mapping.items()}

    return TwinBaseline.model_validate(
        {
            "clinic_name": "Provo Surgical Center (Demo Twin)",
            "window_days": WINDOW_DAYS,
            "or_rooms": len(ROOMS),
            "operating_hours_per_day": 12.0,
            "distributions": distributions,
            "probabilities": rounded(probabilities),
            "resources": resources,
            "economics": rounded(economics),
            "cv_hidden_signals": hidden,
        }
    )


def schema_sql() -> str:
    lines = [
        "-- Clinic Digital Twin: PostgreSQL / Supabase schema (generated; do not edit).",
        '-- Run from data_pipeline/data/processed/:  psql "$SUPABASE_DB_URL" -f schema.sql',
        "-- Timestamps are clinic wall-clock time labelled UTC.",
        "\\set ON_ERROR_STOP on",
        "",
        "BEGIN;",
        "",
    ]
    drop = ", ".join([*reversed(TABLES), "or_rooms"])
    lines += [
        f"DROP TABLE IF EXISTS {drop} CASCADE;",
        "",
        "CREATE TABLE or_rooms (",
        "    or_room_id text PRIMARY KEY",
        ");",
        "INSERT INTO or_rooms VALUES " + ", ".join(f"('{r}')" for r in ROOMS) + ";",
        "",
    ]
    references = {(c, col): (p, key) for c, col, p, key in FOREIGN_KEYS}
    references |= {(name, col): ("or_rooms", "or_room_id") for name, col in ROOM_COLUMNS.items()}
    for name, columns in TABLES.items():
        body = []
        for column, (kind, sql_type) in columns.items():
            definition = f"    {column} {sql_type}"
            if column == PRIMARY_KEYS[name]:
                definition += " PRIMARY KEY"
            elif not kind.endswith("?"):
                definition += " NOT NULL"
            if (name, column) in references:
                parent, key = references[(name, column)]
                definition += f" REFERENCES {parent} ({key})"
            body.append(definition)
        lines += [f"CREATE TABLE {name} (", ",\n".join(body), ");", ""]
    for name, columns in TABLES.items():
        indexed = [c for (child, c) in references if child == name]
        indexed += ["event_date"] if "event_date" in columns else []
        for column in sorted(indexed):
            lines.append(f"CREATE INDEX idx_{name}_{column} ON {name} ({column});")
    lines.append("")
    for name, columns in TABLES.items():
        lines.append(
            f"\\copy {name} ({', '.join(columns)}) FROM '{name}.csv' WITH (FORMAT csv, HEADER true)"
        )
    lines += ["", "COMMIT;", ""]
    return "\n".join(lines)


NOTES = {
    "case_id": "Parent case",
    "employee_id": "Joins `hr_employees`",
    "surgeon_id": "Joins `hr_employees.employee_id`",
    "primary_employee_id": "Joins `hr_employees.employee_id`; always on shift that day",
    "sku_id": "Joins `inventory_skus`",
    "or_room_id": "`OR-1`..`OR-4`",
    "assigned_or_room_id": "Nominal home room",
    "actual_start_utc": "Wheels in. Empty for cancelled cases",
    "actual_duration_min": "Wheels in to wheels out. Empty for cancelled cases",
    "delay_min": "actual_start minus scheduled_start; 0 for cancelled cases",
    "actual_clock_in_utc": "Empty on callouts",
    "actual_clock_out_utc": "Empty on callouts",
    "duration_sec": "Turnover length = `duration_sec` on `room_ready` rows",
    "audio_cue": "`missing_arthroscopy_tray` marks signal 1; `none` when silent",
}

PROVENANCE = """\
## Provenance: what is real and what is synthetic

This is **synthetic demo data**. The Kaggle sources shape a few distributions; they do not
describe a real clinic, and the four causal signals below are **planted by construction**.

| Source (Kaggle slug) | License shown on Kaggle | What is actually used | What is not usable |
|---|---|---|---|
| `thedevastator/optimizing-operating-room-utilization` (2022 Q1) | "Data files © Original Authors" | CPT codes, procedure names, booked minutes, actual/booked duration ratios (wheels in to out) for Orthopedics+Podiatry, General, ENT+Pediatrics, Urology | No Cardiology at all (4 CPTs added synthetically, borrowing General ratios). Dates, rooms and delays are regenerated |
| `vanpatangan/hospital-supply-chain` | MIT | Vendor IDs, restock lead times (divided by 3), min/max capacity ratios, lead-time spread | Only 5 item names with implausible unit costs: all SKU names, categories, costs and par levels are synthetic |
| `pavansubhasht/ibm-hr-analytics-attrition-dataset` | Open Database (contents: Database Contents) | 35 sampled rows: tenure, job satisfaction; attrition, overtime and work-life balance feed the risk score | Fictional IBM data with no clinical roles: roles, names, pay rates and certifications are synthetic |
| `kenwasisa/healthcare-staff-scheduling` | "Other (specified in description)", description empty | Absenteeism / workdays ratio sets the callout rate (scaled by 0.4) | Shift rows themselves are regenerated |

Licenses were read from Kaggle's public metadata. Two are unclear (OR utilization and staff
scheduling): check them before publishing processed files in a public repository.

`cv_room_telemetry` and `cv_consumable_audit` are 100% synthetic. Reimbursements, stock
movements and all schedules are synthetic. `assumed_or_minute_cost_usd` is an assumption.
"""


def data_dictionary(t: dict[str, pd.DataFrame], s: dict) -> str:
    lines = [
        "# Data dictionary: 90-day clinic twin",
        "",
        "Generated by `scripts/03_validate_and_profile.py`. Window 2026-09-01 to 2026-11-30,",
        f"{s['operating_days']} operating days (weekdays minus Labor Day and Thanksgiving), "
        "seed 42.",
        "Timestamps are clinic wall-clock time labelled `Z`.",
        "",
        PROVENANCE,
        "## Row counts",
        "",
        "| Table | Rows | Primary key |",
        "|---|---:|---|",
    ]
    lines += [f"| `{n}.csv` | {len(t[n]):,} | `{PRIMARY_KEYS[n]}` |" for n in TABLES]
    lines += ["", "## Join keys", "", "| Child | Parent |", "|---|---|"]
    lines += [f"| `{c}.{col}` | `{p}.{key}` |" for c, col, p, key in FOREIGN_KEYS]
    lines += [f"| `{n}.{col}` | `or_rooms.or_room_id` (SQL only) |" for n, col in
              ROOM_COLUMNS.items()]  # fmt: skip
    lines += ["", "## Columns", ""]
    for name, columns in TABLES.items():
        lines += [
            f"### `{name}`",
            "",
            "| Column | SQL type | Nullable | Note |",
            "|---|---|---|---|",
        ]
        for column, (kind, sql_type) in columns.items():
            note = NOTES.get(column, "")
            if column == PRIMARY_KEYS[name]:
                note = "Primary key"
            if column == "duration_sec" and name != "cv_room_telemetry":
                note = ""
            nullable = "yes" if kind.endswith("?") else "no"
            lines.append(f"| `{column}` | {sql_type} | {nullable} | {note} |")
        lines.append("")
    months = ", ".join(f"{m}: ${v:,.0f}" for m, v in s["waste_cost_by_month_usd"].items())
    lines += [
        "## Verified ground-truth signals",
        "",
        "### 1. OR-3 supply bottleneck",
        f"- OR-3 afternoon Orthopedics cases: {s['or3_pm_ortho_cases']}; "
        f"{s['or3_pm_ortho_stockout_rate']:.1%} hit a `SKU-007` stockout "
        f"({s['sku007_stockout_days']} stockout days).",
        f"- Mean delay {s['or3_pm_ortho_mean_delay_min']:.1f} min vs "
        f"{s['non_or3_mean_delay_min']:.1f} min in other rooms "
        f"(gap {s['or3_delay_gap_min']:.1f} min).",
        f"- Stockout cases average {s['or3_stockout_case_mean_delay_min']:.1f} min vs "
        f"{s['or3_no_stockout_case_mean_delay_min']:.1f} min for the same cohort without one "
        f"(r = {s['or3_delay_stockout_correlation']:.2f}).",
        f"- Mean tray supply run {s['supply_run_mean_sec']:.0f} s. EHR codes it `TURNOVER_DELAY`.",
        "- Modelled cascade: after a stockout, later OR-3 afternoon Ortho cases that day carry",
        "  an extra 7-15 min while the borrowed tray is reprocessed. The cohort gap depends on it.",
        "",
        "### 2. EMP-014 (Sarah Chen)",
        f"- Works {s['emp014_on_shift_share']:.1%} of operating days.",
        f"- Turnover {s['turnover_on_min']:.1f} min on her days vs {s['turnover_off_min']:.1f} min "
        f"off ({s['turnover_improvement']:.1%} faster).",
        f"- Primary on {s['emp014_float_share']:.1%} of {s['float_assist_events']} float assists.",
        f"- Mean overtime {s['emp014_mean_overtime_min']:.0f} min per shift vs "
        f"{s['other_rn_mean_overtime_min']:.0f} min for other RNs.",
        "",
        "### 3. Sterile processing",
        f"- 3 techs. {s['instrument_wait_events']} `instrument_wait` events, mean "
        f"{s['instrument_wait_mean_min']:.1f} min, only on the {s['high_volume_days']} days with "
        "7+ completed cases",
        f"  ({s['instrument_wait_rate_high_volume']:.1%} of cases on those days).",
        "- Waits sit inside the case window; they do not feed `delay_min`.",
        "",
        "### 4. Preference card waste",
        f"- {s['waste_case_share']:.1%} of completed cases waste a high-cost sterile consumable "
        f"(Ortho/Cardiology {s['waste_case_share_ortho_cardio']:.1%}, others "
        f"{s['waste_case_share_other']:.1%}).",
        f"- ${s['waste_cost_90d_usd']:,.0f} over 90 days, ${s['waste_cost_18mo_usd']:,.0f} "
        "extrapolated to 18 months.",
        f"- By month: {months}.",
        "",
        "## Modelling notes",
        "- The OR-3 afternoon block is booked with 30 min buffers (40 elsewhere) so delays cascade.",
        "- `operating_hours_per_day` is 12 (07:00-19:00), overriding the contract default of 10.",
        "- Surgeon double-booking across rooms is avoided where possible but not asserted.",
        "- Staff overtime is generated independently of case overruns.",
        "",
    ]
    return "\n".join(lines)


def main() -> int:
    try:
        tables = load()
        validate_integrity(tables)
        print("[ok] integrity: keys, nulls, types, overlaps, CV windows, stock ledger")
        signals = validate_signals(tables)
        print("[ok] planted signals")
        baseline = build_baseline(tables, signals)
    except ValidationError as exc:
        print(f"VALIDATION FAILED: {exc}", file=sys.stderr)
        return 1
    outputs = {
        "calibration_summary.json": baseline.model_dump_json(indent=2) + "\n",
        "schema.sql": schema_sql(),
        "DATA_DICTIONARY.md": data_dictionary(tables, signals),
    }
    for name, text in outputs.items():
        (OUT / name).write_text(text, encoding="utf-8", newline="\n")
        print(f"[ok] wrote {name}")
    for name, frame in tables.items():
        print(f"     {name}: {len(frame)} rows")
    for key, value in signals.items():
        print(f"     {key} = {value}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
