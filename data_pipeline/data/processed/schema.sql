-- Clinic Digital Twin: PostgreSQL / Supabase schema (generated; do not edit).
-- Run from data_pipeline/data/processed/:  psql "$SUPABASE_DB_URL" -f schema.sql
-- Timestamps are clinic wall-clock time labelled UTC.
\set ON_ERROR_STOP on

BEGIN;

DROP TABLE IF EXISTS cv_consumable_audit, cv_room_telemetry, inventory_daily_stock, staff_shifts, ehr_cases, inventory_skus, hr_employees, or_rooms CASCADE;

CREATE TABLE or_rooms (
    or_room_id text PRIMARY KEY
);
INSERT INTO or_rooms VALUES ('OR-1'), ('OR-2'), ('OR-3'), ('OR-4');

CREATE TABLE hr_employees (
    employee_id text PRIMARY KEY,
    full_name text NOT NULL,
    role text NOT NULL,
    department text NOT NULL,
    hire_date date NOT NULL,
    tenure_years numeric(5,1) NOT NULL,
    hourly_rate_usd numeric(8,2) NOT NULL,
    overtime_multiplier numeric(4,2) NOT NULL,
    overtime_eligible boolean NOT NULL,
    certifications text NOT NULL,
    satisfaction_score numeric(3,1) NOT NULL,
    attrition_risk_score numeric(4,2) NOT NULL
);

CREATE TABLE inventory_skus (
    sku_id text PRIMARY KEY,
    item_name text NOT NULL,
    category text NOT NULL,
    unit_cost_usd numeric(10,2) NOT NULL,
    par_level_per_or integer NOT NULL,
    reorder_point integer NOT NULL,
    max_capacity integer NOT NULL,
    supplier_lead_time_days integer NOT NULL,
    lead_time_std_days numeric(6,2) NOT NULL,
    vendor_id text NOT NULL
);

CREATE TABLE ehr_cases (
    case_id text PRIMARY KEY,
    event_date date NOT NULL,
    or_room_id text NOT NULL REFERENCES or_rooms (or_room_id),
    service_line text NOT NULL,
    cpt_code integer NOT NULL,
    procedure_name text NOT NULL,
    surgeon_id text NOT NULL REFERENCES hr_employees (employee_id),
    scheduled_start_utc timestamptz NOT NULL,
    actual_start_utc timestamptz,
    scheduled_duration_min integer NOT NULL,
    actual_duration_min integer,
    delay_min integer NOT NULL,
    delay_reason_code text NOT NULL,
    case_status text NOT NULL,
    reimbursement_usd numeric(12,2) NOT NULL
);

CREATE TABLE staff_shifts (
    shift_id text PRIMARY KEY,
    event_date date NOT NULL,
    employee_id text NOT NULL REFERENCES hr_employees (employee_id),
    assigned_or_room_id text NOT NULL REFERENCES or_rooms (or_room_id),
    shift_type text NOT NULL,
    scheduled_start_utc timestamptz NOT NULL,
    scheduled_end_utc timestamptz NOT NULL,
    actual_clock_in_utc timestamptz,
    actual_clock_out_utc timestamptz,
    overtime_minutes integer NOT NULL,
    callout_flag boolean NOT NULL,
    float_coverage_flag boolean NOT NULL
);

CREATE TABLE inventory_daily_stock (
    stock_record_id text PRIMARY KEY,
    event_date date NOT NULL,
    or_room_id text NOT NULL REFERENCES or_rooms (or_room_id),
    sku_id text NOT NULL REFERENCES inventory_skus (sku_id),
    opening_qty integer NOT NULL,
    consumed_qty integer NOT NULL,
    restocked_qty integer NOT NULL,
    closing_qty integer NOT NULL,
    stockout_flag boolean NOT NULL,
    rush_order_cost_usd numeric(10,2) NOT NULL
);

CREATE TABLE cv_room_telemetry (
    event_id text PRIMARY KEY,
    case_id text NOT NULL REFERENCES ehr_cases (case_id),
    event_date date NOT NULL,
    or_room_id text NOT NULL REFERENCES or_rooms (or_room_id),
    timestamp_utc timestamptz NOT NULL,
    phase text NOT NULL,
    event_type text NOT NULL,
    primary_employee_id text NOT NULL REFERENCES hr_employees (employee_id),
    duration_sec integer NOT NULL,
    staff_count_in_room integer NOT NULL,
    audio_cue text NOT NULL,
    confidence_score numeric(4,3) NOT NULL
);

CREATE TABLE cv_consumable_audit (
    audit_id text PRIMARY KEY,
    case_id text NOT NULL REFERENCES ehr_cases (case_id),
    event_date date NOT NULL,
    or_room_id text NOT NULL REFERENCES or_rooms (or_room_id),
    sku_id text NOT NULL REFERENCES inventory_skus (sku_id),
    qty_pulled integer NOT NULL,
    qty_opened integer NOT NULL,
    qty_actually_used integer NOT NULL,
    qty_wasted integer NOT NULL,
    wasted_cost_usd numeric(10,2) NOT NULL,
    unbilled_usage_flag boolean NOT NULL,
    detection_confidence numeric(4,3) NOT NULL
);

CREATE INDEX idx_ehr_cases_event_date ON ehr_cases (event_date);
CREATE INDEX idx_ehr_cases_or_room_id ON ehr_cases (or_room_id);
CREATE INDEX idx_ehr_cases_surgeon_id ON ehr_cases (surgeon_id);
CREATE INDEX idx_staff_shifts_assigned_or_room_id ON staff_shifts (assigned_or_room_id);
CREATE INDEX idx_staff_shifts_employee_id ON staff_shifts (employee_id);
CREATE INDEX idx_staff_shifts_event_date ON staff_shifts (event_date);
CREATE INDEX idx_inventory_daily_stock_event_date ON inventory_daily_stock (event_date);
CREATE INDEX idx_inventory_daily_stock_or_room_id ON inventory_daily_stock (or_room_id);
CREATE INDEX idx_inventory_daily_stock_sku_id ON inventory_daily_stock (sku_id);
CREATE INDEX idx_cv_room_telemetry_case_id ON cv_room_telemetry (case_id);
CREATE INDEX idx_cv_room_telemetry_event_date ON cv_room_telemetry (event_date);
CREATE INDEX idx_cv_room_telemetry_or_room_id ON cv_room_telemetry (or_room_id);
CREATE INDEX idx_cv_room_telemetry_primary_employee_id ON cv_room_telemetry (primary_employee_id);
CREATE INDEX idx_cv_consumable_audit_case_id ON cv_consumable_audit (case_id);
CREATE INDEX idx_cv_consumable_audit_event_date ON cv_consumable_audit (event_date);
CREATE INDEX idx_cv_consumable_audit_or_room_id ON cv_consumable_audit (or_room_id);
CREATE INDEX idx_cv_consumable_audit_sku_id ON cv_consumable_audit (sku_id);

\copy hr_employees (employee_id, full_name, role, department, hire_date, tenure_years, hourly_rate_usd, overtime_multiplier, overtime_eligible, certifications, satisfaction_score, attrition_risk_score) FROM 'hr_employees.csv' WITH (FORMAT csv, HEADER true)
\copy inventory_skus (sku_id, item_name, category, unit_cost_usd, par_level_per_or, reorder_point, max_capacity, supplier_lead_time_days, lead_time_std_days, vendor_id) FROM 'inventory_skus.csv' WITH (FORMAT csv, HEADER true)
\copy ehr_cases (case_id, event_date, or_room_id, service_line, cpt_code, procedure_name, surgeon_id, scheduled_start_utc, actual_start_utc, scheduled_duration_min, actual_duration_min, delay_min, delay_reason_code, case_status, reimbursement_usd) FROM 'ehr_cases.csv' WITH (FORMAT csv, HEADER true)
\copy staff_shifts (shift_id, event_date, employee_id, assigned_or_room_id, shift_type, scheduled_start_utc, scheduled_end_utc, actual_clock_in_utc, actual_clock_out_utc, overtime_minutes, callout_flag, float_coverage_flag) FROM 'staff_shifts.csv' WITH (FORMAT csv, HEADER true)
\copy inventory_daily_stock (stock_record_id, event_date, or_room_id, sku_id, opening_qty, consumed_qty, restocked_qty, closing_qty, stockout_flag, rush_order_cost_usd) FROM 'inventory_daily_stock.csv' WITH (FORMAT csv, HEADER true)
\copy cv_room_telemetry (event_id, case_id, event_date, or_room_id, timestamp_utc, phase, event_type, primary_employee_id, duration_sec, staff_count_in_room, audio_cue, confidence_score) FROM 'cv_room_telemetry.csv' WITH (FORMAT csv, HEADER true)
\copy cv_consumable_audit (audit_id, case_id, event_date, or_room_id, sku_id, qty_pulled, qty_opened, qty_actually_used, qty_wasted, wasted_cost_usd, unbilled_usage_flag, detection_confidence) FROM 'cv_consumable_audit.csv' WITH (FORMAT csv, HEADER true)

COMMIT;
