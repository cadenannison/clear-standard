"""Experiment Designer: maps a free-text question to one preset experiment with Claude.

Claude only chooses from the preset catalog (`orchestrator/experiments.py`) through a JSON
schema whose experiment ids are an enum, so it cannot invent an experiment or a number. It also
reports the period and size the question asked for; `assess` (plain code, not the model) then
decides whether the chosen preset is close enough to run or should only be offered. With no
credentials, or if the call fails, the router reports itself unavailable and the caller falls
back to the suggestion chips (the web UI also keeps its own strict keyword router).
"""

import json
import logging
import os
from dataclasses import dataclass, field

import anthropic

from contracts.schemas import ExperimentPreset

logger = logging.getLogger(__name__)

DEFAULT_MODEL = "claude-opus-5-5"
NO_MATCH = "none"
MAX_SUGGESTIONS = 3

SYSTEM_PROMPT = """\
You route questions for a demo operating-room digital twin of an outpatient surgical center. \
People type a question in a chat box. You choose which one of a fixed catalog of pre-built \
simulation experiments answers it. You never answer the question yourself, and the simulation \
runs only the experiment you pick, exactly as the catalog describes it.

Choose an experiment only when running it answers the question that was asked: the same \
intervention or event, the same person, room or resource, and the same direction of change. \
Paraphrases, typos, casual wording and partial phrasings are fine. If the question names a \
size or a time span the catalog does not have, choose the closest one; the interface decides \
whether that is close enough to run.

Report what the question itself asked for, not what the chosen experiment uses:
- `asked_horizon_days`: the time span the question names, in days (a month is 30, a quarter \
90, half a year 180, a year 365). Use 0 when the question names no time span.
- `asked_amount`: the size the question names for the change: the percentage of nurses added \
(15 for 15%), the target opened-but-unused waste percentage (3 for 3%), or the OR-3 tray par \
level (5). Use 0 when the question names no size.
- `cameras`: "off" when the question asks what back-office data alone shows or says without \
cameras; "on" when it explicitly asks for camera data; otherwise "unspecified".

Choose "none" when no experiment answers the question: a different person, role, room or \
service line; a cut where the catalog only has increases; a cause or intervention the catalog \
does not model; or a question that is not about this clinic. A wrong experiment is worse than \
none, because people will read its numbers as the answer. With "none", write `reply` as one or \
two plain sentences saying what the twin can answer instead, and list up to three related \
experiment ids in `suggestions`. When an experiment is chosen, `suggestions` may list up to \
three related follow-ups, and `reply` stays empty.

Whether OR camera telemetry is on is a separate switch in the interface. Ignore mentions of \
cameras when choosing, except where the catalog entry itself is about cameras; only report them \
in `cameras`.

The catalog, one experiment per line as `id | question`:
"""


@dataclass
class Route:
    router: str  # "claude" or "unavailable"
    experiment_id: str | None = None
    message: str = ""
    suggestions: list[str] = field(default_factory=list)
    asked_horizon_days: int = 0  # 0: the question named no period
    asked_amount: float = 0.0  # 0: the question named no size
    cameras: str = "unspecified"  # what the question says about cameras: on, off, unspecified


def _model() -> str:
    return os.getenv("ASK_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL


def _system(presets: list[ExperimentPreset]) -> str:
    lines = "\n".join(f"{p.experiment_id} | {p.question}" for p in presets)
    return SYSTEM_PROMPT + lines


def _schema(presets: list[ExperimentPreset]) -> dict:
    ids = [p.experiment_id for p in presets]
    return {
        "type": "object",
        "properties": {
            "experiment_id": {"type": "string", "enum": [*ids, NO_MATCH]},
            "asked_horizon_days": {"type": "integer"},
            "asked_amount": {"type": "number"},
            "cameras": {"type": "string", "enum": ["on", "off", "unspecified"]},
            "reply": {"type": "string"},
            "suggestions": {"type": "array", "items": {"type": "string", "enum": ids}},
        },
        "required": [
            "experiment_id",
            "asked_horizon_days",
            "asked_amount",
            "cameras",
            "reply",
            "suggestions",
        ],
        "additionalProperties": False,
    }


def _client() -> anthropic.Anthropic:
    # Chat is interactive: fail fast and let the UI fall back to the chips.
    return anthropic.Anthropic(timeout=20.0, max_retries=1)


def route(question: str, presets: list[ExperimentPreset]) -> Route:
    """Pick the preset that answers `question`, or none. Never raises."""
    try:
        response = _client().beta.messages.create(
            model=_model(),
            max_tokens=4096,
            # Claude Opus 5.5: re-run on a fallback model if a safety classifier declines.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={
                "effort": "low",
                "format": {"type": "json_schema", "schema": _schema(presets)},
            },
            system=[
                {"type": "text", "text": _system(presets), "cache_control": {"type": "ephemeral"}}
            ],
            messages=[{"role": "user", "content": question}],
        )
    except (anthropic.AnthropicError, TypeError) as error:
        # TypeError: the SDK found no API key or auth token.
        logger.warning("Experiment router unavailable: %s", error)
        return Route("unavailable", message=_unavailable_message(error))

    if response.stop_reason != "end_turn":
        logger.warning("Experiment router stopped with %s", response.stop_reason)
        return Route("unavailable", message="The question router could not answer this one.")
    try:
        text = next(b.text for b in response.content if b.type == "text")
        data = json.loads(text)
    except (StopIteration, ValueError) as error:
        logger.warning("Experiment router returned unreadable output: %s", error)
        return Route("unavailable", message="The question router returned an unreadable answer.")

    known = {p.experiment_id for p in presets}
    chosen = data.get("experiment_id")
    picked = dict.fromkeys(data.get("suggestions", []))
    suggestions = [s for s in picked if s in known and s != chosen][:MAX_SUGGESTIONS]
    asked = {
        "asked_horizon_days": max(0, int(data.get("asked_horizon_days") or 0)),
        "asked_amount": max(0.0, float(data.get("asked_amount") or 0)),
        "cameras": data.get("cameras") if data.get("cameras") in ("on", "off") else "unspecified",
    }
    if chosen in known:
        return Route("claude", chosen, "", suggestions, **asked)
    reply = data.get("reply", "").strip() or "None of the prepared experiments answers that."
    return Route("claude", None, reply, suggestions, **asked)


# --- How far a preset may be from the question and still run --------------------------------
# A different period changes every total (dollars scale with it), so any real period gap is
# only offered. A size gap runs only when it is under half the catalog's step (so the preset is
# the nearest one by a clear margin); a par level must match exactly.

_PERIOD_TOLERANCE = 0.10  # "half a year" (182 days) still matches the 180-day preset
# scenario -> (override key, scale to the asked unit, tolerance, phrase)
_SIZE_KNOBS: dict[str, tuple[str, float, float, str]] = {
    "add_staff_10pct": ("rn_circulator_pct_delta", 100.0, 2.5, "{:g}% more nurses"),
    "cv_supply_savings": ("target_waste_rate", 100.0, 1.0, "a {:g}% waste target"),
    "or3_bottleneck": ("or3_sku007_par_level", 1.0, 0.0, "a tray par level of {:g}"),
}


@dataclass
class Fit:
    run: bool  # close enough to run; otherwise offer the preset and wait for a click
    note: str = ""  # what differs from the question, shown with the answer


def _months(days: int) -> str:
    if days < 28:
        return f"{days} days"
    months = round(days / 30.42)
    return "1 month" if months == 1 else f"{months} months"


def assess(preset: ExperimentPreset, route: Route, cameras_on: bool) -> Fit:
    """Decide from the asked period and size whether `preset` may run for this question."""
    gaps, small = [], []
    asked_days, days = route.asked_horizon_days, preset.horizon_days
    if asked_days and abs(asked_days - days) > _PERIOD_TOLERANCE * days:
        gaps.append(f"you asked about {_months(asked_days)}; it covers {_months(days)}")

    knob = _SIZE_KNOBS.get(preset.scenario_id)
    if knob and route.asked_amount and knob[0] in preset.overrides:
        key, scale, tolerance, phrase = knob
        value = float(preset.overrides[key]) * scale
        diff = abs(route.asked_amount - value)
        if diff > tolerance + 1e-9:
            gaps.append(f"you asked about {phrase.format(route.asked_amount)}; it uses {value:g}")
        elif diff > 1e-9:
            small.append(
                f"You asked about {phrase.format(route.asked_amount)}; this ran the nearest "
                f"prepared experiment, {phrase.format(value)}."
            )

    camera_note = ""
    if route.cameras != "unspecified" and (route.cameras == "on") != cameras_on:
        setting, other = ("ON", "OFF") if cameras_on else ("OFF", "ON")
        camera_note = (
            f"Your question mentions cameras {route.cameras}, but the OR camera switch is "
            f"{setting}. Flip the switch or use Re-run with cameras {other} to compare."
        )
    if gaps:
        offer = (
            "The closest prepared experiment differs from your question ("
            + "; ".join(gaps)
            + "), so it has not been run. Pick it below to run it anyway."
        )
        return Fit(False, " ".join(filter(None, [offer, camera_note])))
    return Fit(True, " ".join(filter(None, [*small, camera_note])))


def _unavailable_message(error: Exception) -> str:
    if isinstance(error, TypeError | anthropic.AuthenticationError):
        return "Free-text questions need ANTHROPIC_API_KEY on the API host. Pick a suggestion."
    return "The question router is unreachable right now. Pick a suggestion."
