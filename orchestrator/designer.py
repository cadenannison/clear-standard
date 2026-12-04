"""Experiment Designer: maps a free-text question to one preset experiment with Claude.

Claude only chooses from the preset catalog (`orchestrator/experiments.py`) through a JSON
schema whose experiment ids are an enum, so it cannot invent an experiment or a number. With no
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
size or a time span the catalog does not have, choose the closest one and say what differs in \
`differences` (for example: "The closest preset is 15% more nurses; you asked about 12%."). \
Leave `differences` empty when the preset matches what was asked.

Choose "none" when no experiment answers the question: a different person, role, room or \
service line; a cut where the catalog only has increases; a cause or intervention the catalog \
does not model; or a question that is not about this clinic. A wrong experiment is worse than \
none, because people will read its numbers as the answer. With "none", write `reply` as one or \
two plain sentences saying what the twin can answer instead, and list up to three related \
experiment ids in `suggestions`. When an experiment is chosen, `suggestions` may list up to \
three related follow-ups, and `reply` stays empty.

Whether OR camera telemetry is on is a separate switch in the interface. Ignore mentions of \
cameras when choosing, except where the catalog entry itself is about cameras.

The catalog, one experiment per line as `id | question`:
"""


@dataclass
class Route:
    router: str  # "claude" or "unavailable"
    experiment_id: str | None = None
    message: str = ""
    suggestions: list[str] = field(default_factory=list)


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
            "differences": {"type": "string"},
            "reply": {"type": "string"},
            "suggestions": {"type": "array", "items": {"type": "string", "enum": ids}},
        },
        "required": ["experiment_id", "differences", "reply", "suggestions"],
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
    if chosen in known:
        return Route("claude", chosen, data.get("differences", "").strip(), suggestions)
    reply = data.get("reply", "").strip() or "None of the prepared experiments answers that."
    return Route("claude", None, reply, suggestions)


def _unavailable_message(error: Exception) -> str:
    if isinstance(error, TypeError | anthropic.AuthenticationError):
        return "Free-text questions need ANTHROPIC_API_KEY on the API host. Pick a suggestion."
    return "The question router is unreachable right now. Pick a suggestion."
