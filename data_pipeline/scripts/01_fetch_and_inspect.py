"""Download the four public Kaggle datasets and write a raw schema report."""

import shutil
import sys
from pathlib import Path

import kagglehub
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
REPORT = RAW / "raw_schema_report.txt"

DATASETS = {
    "or_utilization": "thedevastator/optimizing-operating-room-utilization",
    "supply_chain": "vanpatangan/hospital-supply-chain",
    "hr_attrition": "pavansubhasht/ibm-hr-analytics-attrition-dataset",
    "staff_scheduling": "kenwasisa/healthcare-staff-scheduling",
}


def fetch(key: str, slug: str) -> str | None:
    target = RAW / key
    if any(target.rglob("*.csv")):
        print(f"[skip] {key}: already present in {target}")
        return None
    try:
        cached = Path(kagglehub.dataset_download(slug))
        shutil.copytree(cached, target, dirs_exist_ok=True)
    except Exception as exc:  # kagglehub raises many unrelated types; report them all
        return f"{type(exc).__name__}: {exc}"
    print(f"[ok]   {key}: {slug} -> {target}")
    return None


def inspect() -> str:
    lines: list[str] = []
    for path in sorted(RAW.rglob("*.csv")):
        try:
            frame = pd.read_csv(path)
        except UnicodeDecodeError:
            frame = pd.read_csv(path, encoding="latin-1")
        lines += [
            "=" * 88,
            f"FILE: {path.relative_to(RAW)}",
            f"ROWS: {len(frame)}",
            f"COLUMNS ({len(frame.columns)}):",
        ]
        for column in frame.columns:
            lines.append(
                f"  - {column!r} dtype={frame[column].dtype} "
                f"null_pct={frame[column].isna().mean() * 100:.2f}"
            )
        lines.append("SAMPLE (3 rows):")
        lines += [f"  {row}" for row in frame.head(3).to_dict(orient="records")]
        lines.append("")
    return "\n".join(lines) + "\n"


def main() -> int:
    failures: dict[str, str] = {}
    for key, slug in DATASETS.items():
        (RAW / key).mkdir(parents=True, exist_ok=True)
        error = fetch(key, slug)
        if error:
            failures[key] = error
    if failures:
        print("\nKaggle download failed. No files were fabricated.", file=sys.stderr)
        for key, error in failures.items():
            print(
                f"  - {DATASETS[key]}\n    https://www.kaggle.com/datasets/{DATASETS[key]}\n"
                f"    target: {RAW / key}/\n    error: {error}",
                file=sys.stderr,
            )
        print(
            "\nAuthenticate (~/.kaggle/kaggle.json, or KAGGLE_USERNAME and KAGGLE_KEY), "
            "or unzip the files into the target paths, then run: make data-all",
            file=sys.stderr,
        )
        return 1
    REPORT.write_text(inspect(), encoding="utf-8")
    print(f"[ok]   schema report -> {REPORT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
