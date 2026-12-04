//! Keyed random streams.
//!
//! Every draw comes from a small generator seeded by a key such as (seed, iteration, day,
//! purpose, room, case). A draw therefore never depends on how many draws another mechanism
//! made, on thread count, or on which arm is running: two arms of one experiment see the same
//! schedule, durations and callouts (common random numbers), and a seed replays exactly.

use serde::Deserialize;

/// SplitMix64 finalizer, used to fold key parts into a state.
fn mix(z: u64) -> u64 {
    let mut z = z.wrapping_add(0x9E37_79B9_7F4A_7C15);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

/// Folds key parts into one 64-bit hash, order-sensitive.
pub fn fold(seed: u64, parts: &[u64]) -> u64 {
    parts.iter().fold(mix(seed), |h, part| mix(h ^ mix(*part)))
}

/// Mean and standard deviation of a fitted distribution.
#[derive(Clone, Copy, Deserialize)]
pub struct MeanStd {
    pub mean: f64,
    pub std: f64,
}

/// xoshiro256++ seeded from a key.
pub struct Rng {
    s: [u64; 4],
}

impl Rng {
    #[cfg(test)]
    pub fn keyed(seed: u64, parts: &[u64]) -> Self {
        Self::from_hash(fold(seed, parts))
    }

    /// A generator whose whole state derives from one 64-bit key. The four words are mixed
    /// independently, so a hot loop pays about four multiplies to open a stream.
    #[inline]
    pub fn from_hash(h: u64) -> Self {
        const STEP: u64 = 0x9E37_79B9_7F4A_7C15;
        Self {
            s: [
                mix(h),
                mix(h.wrapping_add(STEP)),
                mix(h.wrapping_add(STEP.wrapping_mul(2))),
                mix(h.wrapping_add(STEP.wrapping_mul(3))),
            ],
        }
    }

    #[inline]
    fn next_u64(&mut self) -> u64 {
        let result = self.s[0]
            .wrapping_add(self.s[3])
            .rotate_left(23)
            .wrapping_add(self.s[0]);
        let t = self.s[1] << 17;
        self.s[2] ^= self.s[0];
        self.s[3] ^= self.s[1];
        self.s[1] ^= self.s[2];
        self.s[0] ^= self.s[3];
        self.s[2] ^= t;
        self.s[3] = self.s[3].rotate_left(45);
        result
    }

    /// Uniform on the open interval (0, 1).
    pub fn uniform(&mut self) -> f64 {
        ((self.next_u64() >> 11) as f64 + 0.5) / (1u64 << 53) as f64
    }

    pub fn chance(&mut self, p: f64) -> bool {
        self.uniform() < p
    }

    pub fn index(&mut self, n: usize) -> usize {
        ((self.uniform() * n as f64) as usize).min(n - 1)
    }

    /// Index drawn in proportion to `weights`.
    pub fn weighted(&mut self, weights: &[f64]) -> usize {
        let total: f64 = weights.iter().sum();
        let mut left = self.uniform() * total;
        for (i, w) in weights.iter().enumerate() {
            left -= w;
            if left < 0.0 {
                return i;
            }
        }
        weights.len() - 1
    }

    /// Standard normal by inversion: one uniform per draw, and no log or trig call for the
    /// central 95% of draws.
    #[inline]
    pub fn std_normal(&mut self) -> f64 {
        inverse_normal(self.uniform())
    }

    pub fn normal(&mut self, d: MeanStd) -> f64 {
        d.mean + d.std * self.std_normal()
    }

    /// Normal, floored at a tenth of the mean so durations stay positive.
    pub fn positive_normal(&mut self, d: MeanStd) -> f64 {
        self.normal(d).max(d.mean * 0.1)
    }

    /// Gamma with shape `k` and scale 1 (Marsaglia and Tsang).
    fn gamma_shape(&mut self, k: f64) -> f64 {
        if k < 1.0 {
            let boost = self.uniform().powf(1.0 / k);
            return self.gamma_shape(k + 1.0) * boost;
        }
        let d = k - 1.0 / 3.0;
        let c = 1.0 / (9.0 * d).sqrt();
        loop {
            let x = self.std_normal();
            let v = (1.0 + c * x).powi(3);
            if v <= 0.0 {
                continue;
            }
            let u = self.uniform();
            // Cheap acceptance test first; the exact one needs two logs.
            if u < 1.0 - 0.0331 * x.powi(4) || u.ln() < 0.5 * x * x + d - d * v + d * v.ln() {
                return d * v;
            }
        }
    }

    /// Gamma matched to a mean and standard deviation; zero when the mean is zero.
    pub fn gamma(&mut self, d: MeanStd) -> f64 {
        if d.mean <= 0.0 || d.std <= 0.0 {
            return d.mean.max(0.0);
        }
        let shape = (d.mean / d.std).powi(2);
        self.gamma_shape(shape) * d.std * d.std / d.mean
    }

    /// Lognormal matched to a mean and standard deviation.
    pub fn lognormal(&mut self, d: MeanStd) -> f64 {
        if d.mean <= 0.0 {
            return 0.0;
        }
        let sigma2 = (1.0 + (d.std / d.mean).powi(2)).ln();
        (d.mean.ln() - 0.5 * sigma2 + sigma2.sqrt() * self.std_normal()).exp()
    }

    pub fn binomial(&mut self, n: u32, p: f64) -> u32 {
        (0..n).filter(|_| self.uniform() < p).count() as u32
    }

    /// Poisson by multiplication; means here are small (a handful per day).
    pub fn poisson(&mut self, mean: f64) -> u32 {
        let limit = (-mean).exp();
        let (mut product, mut count) = (self.uniform(), 0);
        while product > limit {
            product *= self.uniform();
            count += 1;
        }
        count
    }
}

/// Inverse of the standard normal CDF (Acklam's rational approximation, relative error
/// below 1.2e-9).
fn inverse_normal(p: f64) -> f64 {
    const A: [f64; 6] = [
        -3.969683028665376e+01,
        2.209460984245205e+02,
        -2.759285104469687e+02,
        1.383577518672690e+02,
        -3.066479806614716e+01,
        2.506628277459239e+00,
    ];
    const B: [f64; 5] = [
        -5.447609879822406e+01,
        1.615858368580409e+02,
        -1.556989798598866e+02,
        6.680131188771972e+01,
        -1.328068155288572e+01,
    ];
    const C: [f64; 6] = [
        -7.784894002430293e-03,
        -3.223964580411365e-01,
        -2.400758277161838e+00,
        -2.549732539343734e+00,
        4.374664141464968e+00,
        2.938163982698783e+00,
    ];
    const D: [f64; 4] = [
        7.784695709041462e-03,
        3.224671290700398e-01,
        2.445134137142996e+00,
        3.754408661907416e+00,
    ];
    const LOW: f64 = 0.02425;
    let tail = |q: f64| {
        (((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5])
            / ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1.0)
    };
    if p < LOW {
        tail((-2.0 * p.ln()).sqrt())
    } else if p > 1.0 - LOW {
        -tail((-2.0 * (1.0 - p).ln()).sqrt())
    } else {
        let q = p - 0.5;
        let r = q * q;
        (((((A[0] * r + A[1]) * r + A[2]) * r + A[3]) * r + A[4]) * r + A[5]) * q
            / (((((B[0] * r + B[1]) * r + B[2]) * r + B[3]) * r + B[4]) * r + 1.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inverse_normal_matches_known_quantiles() {
        let known = [
            (0.5, 0.0),
            (0.9, 1.2815515655446004),
            (0.975, 1.959963984540054),
            (0.01, -2.3263478740408408),
            (0.001, -3.090232306167813),
            (0.3, -0.5244005127080407),
        ];
        for (p, z) in known {
            assert!((inverse_normal(p) - z).abs() < 1e-8, "p={p}: {}", inverse_normal(p));
        }
    }

    #[test]
    fn same_key_replays_and_different_keys_differ() {
        let a: Vec<f64> = (0..4).map(|_| Rng::keyed(42, &[1, 2]).uniform()).collect();
        assert!(a.windows(2).all(|w| w[0] == w[1]));
        assert_ne!(Rng::keyed(42, &[1, 2]).uniform(), Rng::keyed(42, &[2, 1]).uniform());
    }

    #[test]
    fn fitted_distributions_recover_their_moments() {
        let target = MeanStd { mean: 11.5, std: 12.9 };
        let mut rng = Rng::keyed(7, &[]);
        let n = 200_000;
        for sample in [Rng::gamma as fn(&mut Rng, MeanStd) -> f64, Rng::lognormal] {
            let draws: Vec<f64> = (0..n).map(|_| sample(&mut rng, target)).collect();
            let mean = draws.iter().sum::<f64>() / n as f64;
            let var = draws.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / n as f64;
            assert!((mean - target.mean).abs() < 0.2, "mean {mean}");
            assert!((var.sqrt() - target.std).abs() < 0.6, "std {}", var.sqrt());
        }
    }
}
