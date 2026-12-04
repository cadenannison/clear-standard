"""FastMCP server. Talks to the orchestrator over HTTP and never imports engine/."""

import os
from pathlib import Path

import httpx
from dotenv import load_dotenv
from mcp.server.fastmcp import FastMCP

from contracts.schemas import ScenarioId

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

mcp = FastMCP("clinic-digital-twin")


def _orchestrator_url() -> str:
    return os.getenv("ORCHESTRATOR_URL", "http://127.0.0.1:8000").rstrip("/")


def _request(method: str, path: str, **kwargs):
    url = _orchestrator_url()
    try:
        response = httpx.request(method, f"{url}{path}", timeout=60.0, **kwargs)
        response.raise_for_status()
    except httpx.HTTPStatusError as error:
        raise RuntimeError(
            f"Orchestrator returned {error.response.status_code} for {path}: {error.response.text}"
        ) from error
    except httpx.RequestError as error:
        raise RuntimeError(
            f"Could not reach the orchestrator at {url} ({error}). Start it with `make dev-api`."
        ) from error
    return response.json()


@mcp.tool()
def list_clinic_scenarios() -> list[dict]:
    """List the clinic what-if scenarios that can be simulated."""
    return _request("GET", "/api/scenarios")


@mcp.tool()
def run_clinic_simulation(
    scenario_id: ScenarioId,
    include_cv_telemetry: bool = True,
    iterations: int = 10_000,
) -> dict:
    """Run a clinic digital twin simulation and return its Evidence Packet.

    Set include_cv_telemetry=False to see what back-office logs alone would conclude.
    In live mode the orchestrator caps iterations at 100,000 (LIVE_MAX_ITERATIONS); the
    audit receipt reports the count that actually ran.
    """
    payload = {
        "scenario_id": scenario_id,
        "include_cv_telemetry": include_cv_telemetry,
        "iterations": iterations,
    }
    return _request("POST", "/api/simulate", json=payload)


@mcp.tool()
def list_clinic_experiments() -> list[dict]:
    """List every preset experiment the clinic twin can run in its current mode.

    Live mode has 131 presets: the five base scenarios at other sizes and time spans (nurse
    uplift, cuts and headcount, Sarah Chen variants, OR-3 tray par level, supply waste target,
    horizon), plus `operations` experiments that change one thing about how the clinic runs
    (cancellations, daily case volume, turnover, start lateness, closing a room, staff call-outs,
    sterile processing techs). Mock mode has the five.
    """
    return _request("GET", "/api/experiments")


@mcp.tool()
def ask_clinic_twin(
    question: str,
    include_cv_telemetry: bool = True,
    iterations: int = 10_000,
    experiment_id: str | None = None,
) -> dict:
    """Ask the clinic digital twin a question in plain language.

    The orchestrator maps the question to one preset experiment (it never invents one), runs
    it, and returns {matched, message, experiment, suggestions, packet}. Always relay `message`
    to the user word for word: it says where the run differs from the question (a nearby size,
    or a camera setting other than the one the question mentions). When matched is false,
    nothing ran: the first suggestion is the closest preset when the question named a period or
    size the catalog lacks; offer it and run it with experiment_id only if the user agrees.
    """
    payload = {
        "question": question,
        "include_cv_telemetry": include_cv_telemetry,
        "iterations": iterations,
        "experiment_id": experiment_id,
    }
    return _request("POST", "/api/ask", json=payload)


if __name__ == "__main__":
    mcp.run()
