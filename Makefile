.PHONY: setup lock engine engine-test dev-api dev-mcp ask-eval data-fetch data-build data-validate data-all check test format

# Installs the exact versions in requirements.lock, then the project itself.
setup:
	python3 -m venv .venv && .venv/bin/pip install --upgrade pip
	.venv/bin/pip install -r requirements.lock && .venv/bin/pip install --no-deps -e .

# Re-pin requirements.lock after changing dependencies in pyproject.toml (needs uv).
lock:
	uv pip compile pyproject.toml --extra data --extra dev --universal --python-version 3.11 -o requirements.lock

# Live engine (SIM_MODE=live). Needs a Rust toolchain; mock mode does not.
engine:
	cargo build --release --manifest-path engine/sim/Cargo.toml

engine-test:
	cargo test --release --manifest-path engine/sim/Cargo.toml

dev-api:
	.venv/bin/uvicorn orchestrator.main:app --reload --port 8000

dev-mcp:
	.venv/bin/python mcp_server/server.py

ask-eval:
	.venv/bin/python -m orchestrator.eval_router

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
