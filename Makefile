.PHONY: setup engine engine-test dev-api dev-mcp data-fetch data-build data-validate data-all check test format

setup:
	python3 -m venv .venv && .venv/bin/pip install --upgrade pip && .venv/bin/pip install -e ".[data,dev]"

# Live engine (SIM_MODE=live). Needs a Rust toolchain; mock mode does not.
engine:
	cargo build --release --manifest-path engine/sim/Cargo.toml

engine-test:
	cargo test --release --manifest-path engine/sim/Cargo.toml

dev-api:
	.venv/bin/uvicorn orchestrator.main:app --reload --port 8000

dev-mcp:
	.venv/bin/python mcp_server/server.py

data-fetch:
	.venv/bin/python data_pipeline/scripts/01_fetch_and_inspect.py

data-build:
	.venv/bin/python data_pipeline/scripts/02_build_clinic_twin.py

data-validate:
	.venv/bin/python data_pipeline/scripts/03_validate_and_profile.py

data-all: data-fetch data-build data-validate

format:
	.venv/bin/ruff format . && .venv/bin/ruff check --fix .

check:
	.venv/bin/ruff check .
	.venv/bin/ruff format --check .
	.venv/bin/pytest -q

test:
	.venv/bin/pytest -q
