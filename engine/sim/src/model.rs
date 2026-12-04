//! The clinic model: one operating day played out as a discrete-event simulation.
//!
//! Rooms work through a booked list. They interact through three shared things: the sterile
//! processing technicians, who both reprocess used instrument sets and hand a sterile set to
//! each starting case; the specialty tray held in one room; and the turnover crew, which is
//! faster on days the key float nurse is on shift.
//! Each mechanism is optional, so an arm can run with only what its data sources can see.

use std::cmp::Ordering;
use std::collections::{BinaryHeap, VecDeque};

use serde::Deserialize;

use crate::rng::{fold, MeanStd, Rng};

/// Per-iteration totals. A metric is a ratio of weighted sums of these (see `main.rs`).
pub mod acc {
    pub const COMPLETED: usize = 0;
    pub const CANCELLED: usize = 1;
    pub const REVENUE_USD: usize = 2;
    pub const DELAY_MIN: usize = 3;
    pub const COHORT_CASES: usize = 4;
    pub const COHORT_DELAY_MIN: usize = 5;
    pub const COHORT_ON_TIME: usize = 6;
    pub const COHORT_STOCKOUTS: usize = 7;
    pub const SUPPLY_RUN_MIN: usize = 8;
    pub const SUPPLY_RUN_EVENTS: usize = 9;
    pub const TURNOVER_MIN: usize = 10;
    pub const TURNOVERS: usize = 11;
    pub const INSTRUMENT_WAIT_MIN: usize = 12;
    pub const INSTRUMENT_WAIT_EVENTS: usize = 13;
    pub const OVERRUN_MIN: usize = 14;
    pub const RN_PAYROLL_USD: usize = 15;
    pub const BACKFILL_USD: usize = 16;
    pub const WASTE_CASES: usize = 17;
    pub const WASTE_USD: usize = 18;
    pub const VENDING_SALES: usize = 19;
    pub const VENDING_SALES_USD: usize = 20;
    pub const BREACHES: usize = 21;
    pub const SHUTDOWN: usize = 22;
    pub const LIABILITY_USD: usize = 23;
    pub const OPEN_DAYS: usize = 24;
    pub const COHORT_ROOM_OVERRUN_MIN: usize = 25;
    pub const COUNT: usize = 26;

    pub const NAMES: [&str; COUNT] = [
        "completed",
        "cancelled",
        "revenue_usd",
        "delay_min",
        "cohort_cases",
        "cohort_delay_min",
        "cohort_on_time",
        "cohort_stockouts",
        "supply_run_min",
        "supply_run_events",
        "turnover_min",
        "turnovers",
        "instrument_wait_min",
        "instrument_wait_events",
        "overrun_min",
        "rn_payroll_usd",
        "backfill_usd",
        "waste_cases",
        "waste_usd",
        "vending_sales",
        "vending_sales_usd",
        "breaches",
        "shutdown",
        "liability_usd",
        "open_days",
        "cohort_room_overrun_min",
    ];
}

pub type Totals = [f64; acc::COUNT];

#[derive(Deserialize)]
pub struct Arm {
    pub name: String,
    pub services: Vec<Service>,
    pub rooms: Vec<Room>,
    /// Booked cases per day: `volume_min + index` drawn by `volume_weights`.
    pub volume_min: usize,
    pub volume_weights: Vec<f64>,
    /// Minutes after opening at which a block's first case may be booked.
    pub start_offsets: Vec<f64>,
    pub pm_block_start: f64,
    pub cancel_p: f64,
    /// Patient, surgeon and equipment lateness, drawn per case.
    pub own_delay: MeanStd,
    pub on_time_threshold_min: f64,
    pub reimbursement: MeanStd,
    pub turnover: Turnover,
    pub key_employee: KeyEmployee,
    pub staffing: Staffing,
    pub cohort: Option<Cohort>,
    pub tray: Option<Tray>,
    pub sterile: Option<Sterile>,
    pub waste: Option<Waste>,
    pub liability: Option<Liability>,
    pub vending: Option<Vending>,
    #[serde(default)]
    pub regulatory_hazard_per_day: f64,
    /// Set by the runner: false skips the per-case reimbursement draw when no metric reads it.
    #[serde(skip)]
    pub track_revenue: bool,
    /// Set by the runner: false when no metric reads this arm, so it is not simulated.
    #[serde(skip)]
    pub used: bool,
}

#[derive(Deserialize)]
pub struct Service {
    pub booked_min: Vec<f64>,
    pub booked_weights: Vec<f64>,
    /// Actual duration as a share of booked duration.
    pub ratio: MeanStd,
}

#[derive(Deserialize)]
pub struct Room {
    pub min_cases: usize,
    pub max_cases: usize,
    /// How a room's cases split across the two blocks: the morning takes the smaller half
    /// (at least one) when true, the larger half when false.
    pub afternoon_heavy: bool,
    pub service_weights: Vec<f64>,
    pub am_buffer_min: f64,
    pub pm_buffer_min: f64,
    pub pm_service_boost: Option<ServiceBoost>,
}

#[derive(Deserialize)]
pub struct ServiceBoost {
    pub service: usize,
    pub prob: f64,
}

/// The cases a question is about, for example afternoon Orthopedics in one room.
#[derive(Deserialize)]
pub struct Cohort {
    pub room: usize,
    pub service: usize,
    pub pm_only: bool,
    /// Lateness observed for this cohort, used in place of `own_delay` when the cause of the
    /// lateness is not modelled.
    pub observed_delay: Option<MeanStd>,
}

#[derive(Deserialize)]
pub struct Turnover {
    pub key_on_shift: MeanStd,
    pub key_off_shift: MeanStd,
    /// Wheels out to the start of cleanup.
    pub gap_min: f64,
}

#[derive(Deserialize)]
pub struct KeyEmployee {
    pub shift_prob: f64,
    pub employed: bool,
    pub shift_cost_usd: f64,
}

#[derive(Deserialize)]
pub struct Staffing {
    /// Circulating nurses rostered per day; a fraction is an extra nurse on that share of days.
    pub on_duty: f64,
    pub callout_p: f64,
    pub min_present: u32,
    pub shift_hours: f64,
    pub hourly_usd: f64,
    pub backfill_multiplier: f64,
}

#[derive(Deserialize)]
pub struct Tray {
    pub room: usize,
    pub service: usize,
    pub par: u32,
    pub need_prob: f64,
    pub supply_run: MeanStd,
    /// Re-setup after the run, on top of the run itself.
    pub resume_min: f64,
    /// False when the stockout is recorded but nothing links it to the case start.
    pub delays_case: bool,
}

#[derive(Deserialize)]
pub struct Sterile {
    pub techs: u32,
    /// Instrument sets a finished case sends back for reprocessing.
    pub sets_per_case: u32,
    /// Hands-on time to reprocess one set.
    pub reprocess: MeanStd,
    /// Time a tech spends handing a sterile set to a starting case. Hand-offs go ahead of
    /// reprocessing, but a tech never drops a set mid-way, so a case waits when all are busy.
    pub handoff_min: f64,
}

#[derive(Deserialize)]
pub struct Waste {
    pub case_share: f64,
    pub cost: MeanStd,
    /// Preference cards learn toward this share, closing 63% of the gap every `learn_days`.
    pub target_share: Option<f64>,
    pub learn_days: f64,
}

#[derive(Deserialize)]
pub struct Liability {
    pub claim_p_per_case: f64,
    pub claim: MeanStd,
}

#[derive(Deserialize)]
pub struct Vending {
    pub sales_per_day: f64,
    pub price_usd: f64,
    pub breach_p: f64,
    pub detect_p_per_breach: f64,
    pub claim_p_per_breach: f64,
    pub claim: MeanStd,
}

impl Arm {
    pub fn validate(&self) -> Result<(), String> {
        let services = self.services.len();
        let check = |ok: bool, what: &str| {
            if ok {
                Ok(())
            } else {
                Err(format!("arm {:?}: {what}", self.name))
            }
        };
        check(services > 0 && !self.rooms.is_empty(), "needs rooms and services")?;
        check(!self.volume_weights.is_empty(), "volume_weights is empty")?;
        check(!self.start_offsets.is_empty(), "start_offsets is empty")?;
        for s in &self.services {
            check(
                !s.booked_min.is_empty() && s.booked_min.len() == s.booked_weights.len(),
                "service booked_min and booked_weights must match and be non-empty",
            )?;
        }
        for r in &self.rooms {
            check(r.service_weights.len() == services, "room service_weights length")?;
            check(r.min_cases <= r.max_cases, "room min_cases exceeds max_cases")?;
            let boost_ok = r.pm_service_boost.as_ref().is_none_or(|b| b.service < services);
            check(boost_ok, "pm_service_boost service out of range")?;
        }
        let rooms = self.rooms.len();
        let cohort_ok = self.cohort.as_ref().is_none_or(|c| c.room < rooms && c.service < services);
        check(cohort_ok, "cohort room or service out of range")?;
        let tray_ok = self.tray.as_ref().is_none_or(|t| t.room < rooms && t.service < services);
        check(tray_ok, "tray room or service out of range")?;
        check(self.sterile.as_ref().is_none_or(|s| s.techs > 0), "sterile needs a tech")
    }
}

// Purposes for keyed draws. Each (purpose, room, case) gets its own stream.
const P_KEY_DAY: u64 = 1;
const P_STAFF: u64 = 2;
const P_PLAN: u64 = 3;
const P_CANCEL: u64 = 4;
const P_DELAY: u64 = 5;
const P_DURATION: u64 = 6;
const P_TRAY: u64 = 7;
const P_RUN: u64 = 8;
const P_TURNOVER: u64 = 9;
const P_REVENUE: u64 = 10;
const P_WASTE: u64 = 11;
const P_LIABILITY: u64 = 12;
const P_STERILE: u64 = 13;
const P_VENDING: u64 = 14;
const P_REGULATOR: u64 = 15;

#[derive(Clone, Copy)]
enum Kind {
    /// The room and its patient are ready for the room's next case.
    TryStart(usize),
    /// The case starts (directly, or after a supply run).
    Begin(usize),
    CaseEnd(usize),
    TechFree,
}

struct Event {
    time: f64,
    seq: u64,
    kind: Kind,
}

impl PartialEq for Event {
    fn eq(&self, other: &Self) -> bool {
        self.seq == other.seq
    }
}

impl Eq for Event {}

impl PartialOrd for Event {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for Event {
    /// Reversed so the max-heap pops the earliest time first; equal times pop in the order
    /// they were scheduled, never in memory or hash order.
    fn cmp(&self, other: &Self) -> Ordering {
        other.time.total_cmp(&self.time).then_with(|| other.seq.cmp(&self.seq))
    }
}

#[derive(Default)]
struct Queue {
    heap: BinaryHeap<Event>,
    seq: u64,
}

impl Queue {
    fn push(&mut self, time: f64, kind: Kind) {
        self.heap.push(Event { time, seq: self.seq, kind });
        self.seq += 1;
    }
}

struct Case {
    sched: f64,
    booked: f64,
    service: usize,
    cancelled: bool,
}

#[derive(Default)]
struct RoomDay {
    cases: Vec<Case>,
    current: usize,
    free_at: f64,
    last_end: f64,
    sched_end: f64,
}

fn ceil_5(minutes: f64) -> f64 {
    (minutes / 5.0).ceil() * 5.0
}

/// Buffers reused from day to day so the hot loop does not allocate.
#[derive(Default)]
pub struct Scratch {
    rooms: Vec<RoomDay>,
    counts: Vec<usize>,
    queue: Queue,
    waiting: VecDeque<(usize, f64)>,
}

/// Opens the stream for one (purpose, room, case) of one day.
#[derive(Clone, Copy)]
struct Keys {
    day: u64,
}

impl Keys {
    #[inline]
    fn rng(self, purpose: u64, a: usize, b: usize) -> Rng {
        // Purpose, room and case each fit in 16 bits; the odd multiplier spreads them.
        let slot = (purpose << 32) | ((a as u64) << 16) | b as u64;
        Rng::from_hash(self.day ^ slot.wrapping_mul(0xD6E8_FEB8_6659_FD93))
    }
}

/// The booked schedule for one day: how many cases each room gets and when.
fn plan_day(arm: &Arm, rng: &mut Rng, rooms: &mut Vec<RoomDay>, counts: &mut Vec<usize>) {
    let volume = arm.volume_min + rng.weighted(&arm.volume_weights);
    counts.clear();
    counts.extend(arm.rooms.iter().map(|r| r.min_cases));
    let is_open = |counts: &[usize], r: usize| counts[r] < arm.rooms[r].max_cases;
    for _ in counts.iter().sum::<usize>()..volume {
        let open = (0..counts.len()).filter(|&r| is_open(counts, r)).count();
        if open == 0 {
            break;
        }
        let pick = rng.index(open);
        let room = (0..counts.len()).filter(|&r| is_open(counts, r)).nth(pick).expect("pick < open");
        counts[room] += 1;
    }
    let offset = |rng: &mut Rng| arm.start_offsets[rng.index(arm.start_offsets.len())];
    rooms.resize_with(arm.rooms.len(), RoomDay::default);
    for ((room, &count), day) in arm.rooms.iter().zip(counts.iter()).zip(rooms.iter_mut()) {
        let morning = if room.afternoon_heavy { (count / 2).max(1) } else { count.div_ceil(2) };
        let mut cursor = offset(rng);
        day.cases.clear();
        (day.current, day.free_at, day.last_end, day.sched_end) = (0, 0.0, 0.0, 0.0);
        for position in 0..count {
            let afternoon = position >= morning;
            if position == morning {
                cursor = cursor.max(arm.pm_block_start + offset(rng));
            }
            let mut service = rng.weighted(&room.service_weights);
            if let Some(boost) = &room.pm_service_boost {
                if afternoon && rng.chance(boost.prob) {
                    service = boost.service;
                }
            }
            let options = &arm.services[service];
            let booked = options.booked_min[rng.weighted(&options.booked_weights)];
            day.cases.push(Case { sched: cursor, booked, service, cancelled: false });
            let buffer = if afternoon { room.pm_buffer_min } else { room.am_buffer_min };
            cursor = ceil_5(cursor + booked + buffer);
        }
    }
}

/// One iteration: `days` operating days of one arm. Returns the iteration's totals.
pub fn simulate(arm: &Arm, seed: u64, iteration: u64, days: u64, scratch: &mut Scratch) -> Totals {
    let mut t: Totals = [0.0; acc::COUNT];
    let iteration_key = fold(seed, &[iteration]);
    for day in 0..days {
        if t[acc::SHUTDOWN] > 0.0 {
            break;
        }
        t[acc::OPEN_DAYS] += 1.0;
        let keys = Keys { day: fold(iteration_key, &[day]) };
        let key = |purpose: u64, a: usize, b: usize| keys.rng(purpose, a, b);

        // Staffing. The key employee holds one of the rostered slots on the days she works;
        // if she no longer works here, that slot is simply not filled.
        let key_day = key(P_KEY_DAY, 0, 0).chance(arm.key_employee.shift_prob);
        let key_on = key_day && arm.key_employee.employed;
        let staffing = &arm.staffing;
        let mut staff_rng = key(P_STAFF, 0, 0);
        let whole = staffing.on_duty.floor();
        let mut regular = whole as u32 + u32::from(staff_rng.chance(staffing.on_duty - whole));
        if key_day {
            regular = regular.saturating_sub(1);
        }
        let present = regular - staff_rng.binomial(regular, staffing.callout_p) + u32::from(key_on);
        let shift_usd = staffing.shift_hours * staffing.hourly_usd;
        t[acc::RN_PAYROLL_USD] +=
            f64::from(regular) * shift_usd + f64::from(u32::from(key_on)) * arm.key_employee.shift_cost_usd;
        t[acc::BACKFILL_USD] += f64::from(staffing.min_present.saturating_sub(present))
            * shift_usd
            * staffing.backfill_multiplier;

        run_day(arm, keys, key_on, day, &mut t, scratch);

        if let Some(vending) = &arm.vending {
            let mut rng = key(P_VENDING, 0, 0);
            let sales = rng.poisson(vending.sales_per_day);
            let breaches = rng.binomial(sales, vending.breach_p);
            t[acc::VENDING_SALES] += f64::from(sales);
            t[acc::VENDING_SALES_USD] += f64::from(sales) * vending.price_usd;
            t[acc::BREACHES] += f64::from(breaches);
            for _ in 0..breaches {
                if rng.chance(vending.claim_p_per_breach) {
                    t[acc::LIABILITY_USD] += rng.lognormal(vending.claim);
                }
                if rng.chance(vending.detect_p_per_breach) {
                    t[acc::SHUTDOWN] = 1.0;
                }
            }
        }
        if key(P_REGULATOR, 0, 0).chance(arm.regulatory_hazard_per_day) {
            t[acc::SHUTDOWN] = 1.0;
        }
    }
    t
}

fn run_day(arm: &Arm, keys: Keys, key_on: bool, day: u64, t: &mut Totals, scratch: &mut Scratch) {
    let key = |purpose: u64, a: usize, b: usize| keys.rng(purpose, a, b);
    let Scratch { rooms, counts, queue, waiting } = scratch;
    plan_day(arm, &mut key(P_PLAN, 0, 0), rooms, counts);
    queue.heap.clear();
    queue.seq = 0;
    waiting.clear();
    for (r, room) in rooms.iter_mut().enumerate() {
        for (i, case) in room.cases.iter_mut().enumerate() {
            case.cancelled = key(P_CANCEL, r, i).chance(arm.cancel_p);
            t[acc::CANCELLED] += f64::from(u8::from(case.cancelled));
        }
    }

    let in_cohort = |r: usize, case: &Case| {
        arm.cohort.as_ref().is_some_and(|c| {
            c.room == r && c.service == case.service && (!c.pm_only || case.sched >= arm.pm_block_start)
        })
    };
    // The earliest the room's current case can start: its own lateness, or the room.
    let ready_time = |r: usize, i: usize, room: &RoomDay| {
        let case = &room.cases[i];
        let observed = arm.cohort.as_ref().and_then(|c| c.observed_delay);
        let dist = match observed {
            Some(d) if in_cohort(r, case) => d,
            _ => arm.own_delay,
        };
        (case.sched + key(P_DELAY, r, i).gamma(dist)).max(room.free_at)
    };
    let next_case = |room: &RoomDay, from: usize| (from..room.cases.len()).find(|&i| !room.cases[i].cancelled);

    for (r, room) in rooms.iter_mut().enumerate() {
        if let Some(i) = next_case(room, 0) {
            room.current = i;
            queue.push(ready_time(r, i, room), Kind::TryStart(r));
        }
    }

    let mut trays = arm.tray.as_ref().map_or(0, |tray| tray.par);
    let mut free_techs = arm.sterile.as_ref().map_or(0, |s| s.techs);
    let mut dirty_sets = 0u32;
    let mut reprocessed = 0usize;
    let waste_share = arm.waste.as_ref().map(|w| match w.target_share {
        Some(target) => target + (w.case_share - target) * (-(day as f64) / w.learn_days).exp(),
        None => w.case_share,
    });

    while let Some(Event { time, kind, .. }) = queue.heap.pop() {
        match kind {
            Kind::TryStart(r) => {
                let i = rooms[r].current;
                let case = &rooms[r].cases[i];
                let mut at = time;
                if let Some(tray) = &arm.tray {
                    let needs =
                        tray.room == r && tray.service == case.service && key(P_TRAY, r, i).chance(tray.need_prob);
                    if needs && trays > 0 {
                        trays -= 1;
                    } else if needs {
                        if in_cohort(r, case) {
                            t[acc::COHORT_STOCKOUTS] += 1.0;
                        }
                        if tray.delays_case {
                            let run = key(P_RUN, r, i).positive_normal(tray.supply_run);
                            t[acc::SUPPLY_RUN_MIN] += run;
                            t[acc::SUPPLY_RUN_EVENTS] += 1.0;
                            at = time + run + tray.resume_min;
                        }
                    }
                }
                queue.push(at, Kind::Begin(r));
            }
            Kind::Begin(r) => {
                let i = rooms[r].current;
                let case = &rooms[r].cases[i];
                let delay = time - case.sched;
                t[acc::DELAY_MIN] += delay;
                if in_cohort(r, case) {
                    t[acc::COHORT_CASES] += 1.0;
                    t[acc::COHORT_DELAY_MIN] += delay;
                    t[acc::COHORT_ON_TIME] += f64::from(u8::from(delay <= arm.on_time_threshold_min));
                }
                match &arm.sterile {
                    Some(_) if free_techs == 0 => {
                        // Patient is in the room; the case waits for a tech to bring a set.
                        waiting.push_back((r, time));
                    }
                    Some(sterile) => {
                        free_techs -= 1;
                        queue.push(time + sterile.handoff_min, Kind::TechFree);
                        queue.push(time + duration(arm, keys, r, i, case), Kind::CaseEnd(r));
                    }
                    None => queue.push(time + duration(arm, keys, r, i, case), Kind::CaseEnd(r)),
                }
            }
            Kind::CaseEnd(r) => {
                let i = rooms[r].current;
                t[acc::COMPLETED] += 1.0;
                if arm.track_revenue {
                    t[acc::REVENUE_USD] += key(P_REVENUE, r, i).lognormal(arm.reimbursement);
                }
                if let (Some(waste), Some(share)) = (&arm.waste, waste_share) {
                    let mut rng = key(P_WASTE, r, i);
                    if rng.chance(share) {
                        t[acc::WASTE_CASES] += 1.0;
                        t[acc::WASTE_USD] += rng.lognormal(waste.cost);
                    }
                }
                if let Some(liability) = &arm.liability {
                    let mut rng = key(P_LIABILITY, r, i);
                    if rng.chance(liability.claim_p_per_case) {
                        t[acc::LIABILITY_USD] += rng.lognormal(liability.claim);
                    }
                }
                if let Some(sterile) = &arm.sterile {
                    for _ in 0..sterile.sets_per_case {
                        if free_techs > 0 {
                            free_techs -= 1;
                            let service =
                                key(P_STERILE, reprocessed, 0).positive_normal(sterile.reprocess);
                            reprocessed += 1;
                            queue.push(time + service, Kind::TechFree);
                        } else {
                            dirty_sets += 1;
                        }
                    }
                }
                let dist = if key_on { arm.turnover.key_on_shift } else { arm.turnover.key_off_shift };
                let turnover = key(P_TURNOVER, r, i).positive_normal(dist);
                t[acc::TURNOVER_MIN] += turnover;
                t[acc::TURNOVERS] += 1.0;
                let room = &mut rooms[r];
                room.last_end = time;
                room.sched_end = room.cases[i].sched + room.cases[i].booked;
                room.free_at = time + arm.turnover.gap_min + turnover;
                if let Some(next) = next_case(room, i + 1) {
                    room.current = next;
                    queue.push(ready_time(r, next, room), Kind::TryStart(r));
                }
            }
            Kind::TechFree => {
                let sterile = arm.sterile.as_ref().expect("TechFree only with sterile processing");
                if let Some((r, since)) = waiting.pop_front() {
                    t[acc::INSTRUMENT_WAIT_MIN] += time - since;
                    t[acc::INSTRUMENT_WAIT_EVENTS] += 1.0;
                    let i = rooms[r].current;
                    queue.push(time + sterile.handoff_min, Kind::TechFree);
                    queue.push(time + duration(arm, keys, r, i, &rooms[r].cases[i]), Kind::CaseEnd(r));
                } else if dirty_sets > 0 {
                    dirty_sets -= 1;
                    let service = key(P_STERILE, reprocessed, 0).positive_normal(sterile.reprocess);
                    reprocessed += 1;
                    queue.push(time + service, Kind::TechFree);
                } else {
                    free_techs += 1;
                }
            }
        }
    }
    for (r, room) in rooms.iter().enumerate() {
        let overrun = (room.last_end - room.sched_end).max(0.0);
        t[acc::OVERRUN_MIN] += overrun;
        if arm.cohort.as_ref().is_some_and(|c| c.room == r) {
            t[acc::COHORT_ROOM_OVERRUN_MIN] += overrun;
        }
    }
}

fn duration(arm: &Arm, keys: Keys, r: usize, i: usize, case: &Case) -> f64 {
    let ratio = keys.rng(P_DURATION, r, i).normal(arm.services[case.service].ratio);
    (case.booked * ratio).clamp(30.0, case.booked * 1.25)
}
