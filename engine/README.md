# Engine

Two engines sit behind `engine.adapter.run_simulation`, chosen by `SIM_MODE`:

| Mode | What runs | Needs |
|---|---|---|
| `mock` (default) | Golden fixtures in `engine/adapter.py` | Nothing |
| `live` | Compiled discrete-event Monte Carlo simulator in `engine/sim` | `make engine` and a calibrated baseline (`make data-all`) |

## Layout

- `sim/`: the simulator, a standalone Rust binary. One JSON experiment on stdin, metric bands on
  stdout. No Python bindings, so nothing else in the repo needs Rust.
- `translators.py`: turns the calibrated `TwinBaseline` and an `ExperimentSpec` into simulator
  arms and metric formulas. **Hardcoded for this demo** (see the note at the top of the file).
- `live_engine.py`: runs the binary and builds the `SimulationResult`.

## Run it

```
make engine            # cargo build --release
make engine-test       # Rust unit tests
SIM_MODE=live make dev-api
```

`CLINIC_DES_BIN` overrides the binary path. Without the binary, or with an uncalibrated baseline,
live mode answers HTTP 501 and mock mode is unaffected. `tests/test_live_engine.py` is skipped
when the binary is not built.

## What the simulator models

Each iteration plays `horizon_days * 0.7` operating days. Each day is an event-driven run of four
rooms working through a booked list:

- **Schedule**: daily volume, room mix, booked durations, and morning and afternoon blocks with
  buffers, from the booking template in `translators.py`.
- **Lateness and knock-on**: each case has its own lateness; a room cannot start its next case
  until the previous one and its turnover are done.
- **Turnover crew**: turnover is drawn from the key float nurse's on-shift or off-shift
  distribution, depending on whether she is working that day.
- **Tray**: OR-3 holds `par` SKU-007 trays per day. A case that needs one when none is left
  waits for a supply run.
- **Sterile processing**: technicians reprocess the sets each finished case sends back and hand a
  set to each starting case. A case waits when every technician is busy.
- **Waste, liability and the vending machine**: per-case and per-day draws.

Events are ordered by time, then by the order they were scheduled. Every random draw is keyed by
(seed, iteration, day, purpose, room, case), so a seed replays exactly, results do not depend on
thread count, and every arm of an experiment sees the same schedule and durations.

## Scenario overrides

`translators.py` reads these keys from `ExperimentSpec.overrides`. Anything else is ignored.

| Scenario | Override | Effect |
|---|---|---|
| `or3_bottleneck` | `or3_sku007_par_level` | Trays held in OR-3 (default 4; today 2, so 1 is a cut) |
| `fire_sarah` | `key_employee_change` | `leave` (default), `replace` (a regular RN fills her slot), `half_shifts`, `all_shifts` |
| `add_staff_10pct` | `rn_circulator_pct_delta` | RN circulators +/- a share (default +10%) |
| | `rn_circulator_count_delta` | RN circulators +/- a headcount; takes precedence over the share |
| | `compare_sterile_tech_plus_1` | Adds the +1 sterile tech arm (cameras on; default true) |
| `cv_supply_savings` | `target_waste_rate` | Opened-but-unused rate the cards learn toward (default 5%) |
| `vending_machine` | `sterility_breach_prob` | Share of dispensed parts with a sterility breach |

`operations` (live only) takes exactly one lever per experiment:

| Override | Effect |
|---|---|
| `cancel_rate_scale` | Same-day cancellation rate x scale (0.5 halves it) |
| `daily_cases_delta` | Booked cases per day +/- n; rooms still cap the day |
| `turnover_delta_min` | Turnover +/- n minutes (floor 5 min) |
| `start_delay_scale` | Case start lateness x scale (0 = every case on time) |
| `close_room` | `OR-1`..`OR-4` closed; its cases are not rebooked, staff stay the same |
| `callout_scale` | Staff call-out rate x scale |
| `sterile_tech_delta` | Sterile processing techs +/- n; with cameras off only their wages show |

Its net margin metric is revenue change, minus OR overtime (room time past its booked finish at
the assumed OR-minute cost), minus RN payroll and backfill, minus any added techs' wages.

## Camera toggle

With `include_cv_telemetry=false` the translators build the arm from back-office data only:

| Mechanism | Cameras on | Cameras off |
|---|---|---|
| Turnover | On-shift and off-shift distributions for the float nurse | One planning standard |
| Tray stockout | Causes a supply run that delays the case | Counted, not linked to the case |
| OR-3 afternoon Orthopedic lateness | Emerges from the tray and knock-on | Replayed from the EHR |
| Instrument waits | Technician queueing | Not modelled |
| Opened-but-unused supplies | Modelled per case | Not modelled |

No `CV_SENSOR` finding and no camera-only metric is emitted with cameras off.

## Assumptions to know before quoting a number

- **Case volume is booked, not capacity-driven.** Only the `operations` levers for
  cancellations, daily volume and room closure change how many cases complete; in the other
  scenarios `quarterly_cases` and `cases_per_day` are the same in every arm. Money effects come from
  payroll, backfill overtime, and non-operating room minutes (lateness, turnover, instrument
  waits) priced at `economics.assumed_or_minute_cost_usd`.
- **Tuning constants** in `translators.py` (tray need rate, reprocessing time, sets per case,
  replay scale) were fitted by hand so the baseline arm reproduces the calibration.
  `test_baseline_arm_reproduces_the_calibration` holds that fit to 2-10%.
- **Vending machine** rates are invented.
- **Live numbers differ from the mock fixtures.** The mock values are hand-set; the live values
  are what this model produces.

## Speed

Measured on a 10-core Apple-silicon laptop, cameras on (the slower setting):

| Iterations | 90-day scenarios | 540-day scenario |
|---|---|---|
| 10,000 | 0.2-0.5 s | 1.2 s |
| 100,000 | 2-6 s | about 15 s |
| 1,000,000 | 31-56 s | about 150 s |

Time grows linearly with iterations, days and arms. One million iterations of a two-arm, 90-day
experiment is about 1.2 billion simulated cases. The MCP server's HTTP timeout is 60 s, so
1,000,000 iterations is not safe through it; the engine's own subprocess timeout is 600 s.
