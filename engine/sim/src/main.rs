//! Reads one experiment as JSON on stdin, runs every arm for every iteration, and writes the
//! requested metrics as JSON on stdout.
//!
//! An experiment is a list of arms (full model parameter sets) and a list of metrics. Each
//! metric is `offset + scale * sum(num) / sum(den)` over per-iteration totals, where a term
//! names an arm and a total, so a metric can compare arms within the same iteration.

mod model;
mod rng;

use std::collections::BTreeMap;
use std::io::Read;
use std::sync::Mutex;
use std::time::Instant;

use serde::{Deserialize, Serialize};

use model::{acc, simulate, Arm, Scratch, Totals};

#[derive(Deserialize)]
struct Request {
    iterations: u64,
    days: u64,
    seed: u64,
    threads: Option<usize>,
    arms: Vec<Arm>,
    metrics: Vec<Metric>,
}

#[derive(Deserialize)]
struct Metric {
    key: String,
    num: Vec<Term>,
    den: Option<Vec<Term>>,
    #[serde(default = "one")]
    scale: f64,
    #[serde(default)]
    offset: f64,
}

fn one() -> f64 {
    1.0
}

#[derive(Deserialize)]
struct Term {
    arm: usize,
    total: String,
    #[serde(default = "one")]
    weight: f64,
}

#[derive(Serialize)]
struct Band {
    mean: f64,
    p10: f64,
    p50: f64,
    p90: f64,
}

#[derive(Serialize)]
struct Response {
    iterations: u64,
    days: u64,
    seed: u64,
    threads: usize,
    elapsed_ms: u128,
    metrics: BTreeMap<String, Band>,
}

/// Iterations a thread claims at a time.
const BLOCK: usize = 64;

/// A term with its total resolved to an index.
type Resolved = (usize, usize, f64);

struct Formula {
    num: Vec<Resolved>,
    den: Option<Vec<Resolved>>,
    scale: f64,
    offset: f64,
}

impl Formula {
    fn value(&self, totals: &[Totals]) -> f64 {
        let sum = |terms: &[Resolved]| terms.iter().map(|&(a, i, w)| w * totals[a][i]).sum::<f64>();
        let ratio = match &self.den {
            None => sum(&self.num),
            Some(den) => {
                let d = sum(den);
                if d == 0.0 {
                    0.0
                } else {
                    sum(&self.num) / d
                }
            }
        };
        self.offset + self.scale * ratio
    }
}

fn resolve(terms: &[Term], arms: usize, metric: &str) -> Result<Vec<Resolved>, String> {
    terms
        .iter()
        .map(|term| {
            let index = acc::NAMES
                .iter()
                .position(|name| *name == term.total)
                .ok_or_else(|| format!("metric {metric:?}: unknown total {:?}", term.total))?;
            if term.arm >= arms {
                return Err(format!("metric {metric:?}: arm {} out of range", term.arm));
            }
            Ok((term.arm, index, term.weight))
        })
        .collect()
}

fn band(mut values: Vec<f64>) -> Band {
    // Summed in iteration order before sorting, so the mean does not depend on thread count.
    let mean = values.iter().sum::<f64>() / values.len() as f64;
    values.sort_by(f64::total_cmp);
    let at = |q: f64| values[(q * (values.len() - 1) as f64).round() as usize];
    Band { mean, p10: at(0.10), p50: at(0.50), p90: at(0.90) }
}

fn run(request: &mut Request) -> Result<Response, String> {
    if request.iterations == 0 || request.days == 0 || request.arms.is_empty() {
        return Err("iterations, days and arms must be non-empty".into());
    }
    for arm in &request.arms {
        arm.validate()?;
    }
    let formulas = request
        .metrics
        .iter()
        .map(|m| {
            Ok(Formula {
                num: resolve(&m.num, request.arms.len(), &m.key)?,
                den: m.den.as_ref().map(|d| resolve(d, request.arms.len(), &m.key)).transpose()?,
                scale: m.scale,
                offset: m.offset,
            })
        })
        .collect::<Result<Vec<_>, String>>()?;

    for (index, arm) in request.arms.iter_mut().enumerate() {
        let reads = |wanted: Option<usize>| {
            let hit = |terms: &[Resolved]| {
                terms.iter().any(|&(a, total, _)| a == index && wanted.is_none_or(|w| w == total))
            };
            formulas.iter().any(|f| hit(&f.num) || f.den.as_deref().is_some_and(hit))
        };
        arm.used = reads(None);
        arm.track_revenue = reads(Some(acc::REVENUE_USD));
    }
    let request = &*request;
    let started = Instant::now();
    let available = std::thread::available_parallelism().map_or(1, usize::from);
    let threads = request.threads.unwrap_or(available).clamp(1, request.iterations as usize);
    let width = formulas.len();
    // One row of metric values per iteration, kept in iteration order. Threads claim small
    // blocks of iterations as they go, so fast and slow cores share the work evenly.
    let mut rows = vec![0.0f64; request.iterations as usize * width];
    let blocks = Mutex::new(rows.chunks_mut(BLOCK * width.max(1)).enumerate());
    std::thread::scope(|scope| {
        for _ in 0..threads {
            scope.spawn(|| {
                let mut totals: Vec<Totals> = vec![[0.0; acc::COUNT]; request.arms.len()];
                let mut scratch = Scratch::default();
                loop {
                    let claimed = blocks.lock().expect("no thread panics while holding it").next();
                    let Some((index, block)) = claimed else { break };
                    let first = (index * BLOCK) as u64;
                    for (offset, row) in block.chunks_mut(width.max(1)).enumerate() {
                        for (arm, slot) in request.arms.iter().zip(&mut totals) {
                            if !arm.used {
                                continue;
                            }
                            *slot = simulate(arm, request.seed, first + offset as u64, request.days, &mut scratch);
                        }
                        for (formula, cell) in formulas.iter().zip(row) {
                            *cell = formula.value(&totals);
                        }
                    }
                }
            });
        }
    });

    let metrics = request
        .metrics
        .iter()
        .enumerate()
        .map(|(m, metric)| {
            let column = rows.iter().skip(m).step_by(width).copied().collect();
            (metric.key.clone(), band(column))
        })
        .collect();
    Ok(Response {
        iterations: request.iterations,
        days: request.days,
        seed: request.seed,
        threads,
        elapsed_ms: started.elapsed().as_millis(),
        metrics,
    })
}

fn main() {
    let mut input = String::new();
    let outcome = std::io::stdin()
        .read_to_string(&mut input)
        .map_err(|e| format!("cannot read stdin: {e}"))
        .and_then(|_| serde_json::from_str::<Request>(&input).map_err(|e| format!("invalid request: {e}")))
        .and_then(|mut request| run(&mut request));
    match outcome {
        Ok(response) => println!("{}", serde_json::to_string(&response).expect("response serializes")),
        Err(message) => {
            eprintln!("clinic-des: {message}");
            std::process::exit(2);
        }
    }
}
