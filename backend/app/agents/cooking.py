from .direct import DirectOnly

"""One bounded plan per final segment, dispatched through Strands direct tools."""

import json
import os
from decimal import Decimal

from strands import Agent, tool

from ..database.references import SQLiteCatalog
from ..integrations import reasoning
from ..integrations.quantity_tools import QuantityTools
from ..models.context import Extraction
from ..services.language import Local
from ..services.measures import normalize


class CookingAgent:
    def __init__(self, cloud, sid, request, state, maximum=9):
        self.calls = []
        self.maximum = min(maximum, 9)
        self.result = None
        self.preview = preview = Local().extract(request)
        projection = state["estimation"]
        context = request.context
        names = {x.ingredient for x in preview.events if x.ingredient}
        names.update(x["ingredient"] for x in context["lots"])

        @tool
        def current_recipe() -> str:
            """Retrieve bounded recipe context for this session only."""
            from ..services.language import clean

            context["normalized_speech"] = clean(request.text)
            return json.dumps(context, default=str)

        @tool
        def similar_recipes() -> str:
            """Rank compatible references using the current and new ingredients."""
            with cloud.db() as db:
                candidates = QuantityTools(SQLiteCatalog(db)).retrieve(
                    preview.dish or context["dish"], names, context["stages"]
                )
            context["similar"] = [
                dict(
                    id=x["reference"]["id"],
                    dish=x["reference"]["dish"],
                    score=x["score"],
                )
                for x in candidates
                if x["reasons"]["dish"]
            ]
            return json.dumps(context["similar"])

        @tool
        def normalizations() -> str:
            """Normalize explicit measurements with deterministic unit conversion."""
            context["normalized"] = [
                (e.ingredient, normalize(e.ingredient, e.quantity, e.unit))
                for e in preview.events
                if e.ingredient and e.quantity and e.unit
            ]
            return json.dumps(context["normalized"], default=str)

        @tool
        def resolve_pending() -> str:
            """Resolve pending expressions against the computed reference ledger without committing."""
            from ..services.spoken import variables

            resolved = variables(draft, directions, estimates, ledger)
            context["resolved_variables"] = resolved
            return json.dumps(resolved, default=str)

        draft, directions, estimates, ledger = {}, [], {}, {}

        @tool
        def calibration() -> str:
            """Retrieve only relevant ingredient measures, without profile names."""
            context["calibrations"] = [
                x for x in projection["profile"] if x["ingredient"] in names
            ][:6]
            return json.dumps(context["calibrations"])

        @tool
        def calculate_reference_average() -> str:
            """Project hypothetical pending measurements without persisting them."""
            nonlocal draft, directions, estimates, ledger
            from ..services.spoken import declared

            pending = [
                dict(x.model_dump(mode="json"), id=f"proposed-{n}")
                for n, x in enumerate(preview.events)
                if x.action in ("plan", "add") and not x.quantity
            ]
            draft = {
                **state,
                "history": [
                    *state["history"],
                    *[
                        dict(id=f"direction-{n}", action=x.action, transcript=x.phrase)
                        for n, x in enumerate(preview.events)
                        if x.action == "instruction"
                    ],
                ],
                "context": {
                    **state["context"],
                    "pending": state["context"]["pending"] + pending,
                },
            }
            with cloud.db() as db:
                result = QuantityTools(SQLiteCatalog(db)).estimate(
                    draft,
                    projection["settings"],
                    projection["profile"],
                    projection["unknown"],
                )
            directions = declared(draft, projection["profile"])
            estimates, ledger = result["estimates"], result["ledger"]
            context["reference_only"] = [
                dict(name=x["ingredient"], bounds=x.get("range"), method=x["method"])
                for x in list(result["estimates"].values())[-4:]
            ]
            context["arithmetic_totals"] = {
                n: r["reference"]["mean"]
                for n, r in result["ledger"].items()
                if r.get("reference")
            }
            return json.dumps(context["arithmetic_totals"])

        @tool
        def propose_events() -> str:
            """Keep measured events immutable. Recover unfamiliar techniques for user review."""
            self.result = preview.model_copy(deep=True)
            for event in self.result.events:
                if (
                    self.intent == "instruction"
                    and event.action == "ignore"
                    and event.summary
                    in {
                        "No clear cooking context",
                        "No supported cooking action",
                        "No cooking reference",
                    }
                ):
                    event.action = "instruction"
                    event.review = True
                    event.status = "suggested"
                    event.summary = (
                        "Possible cooking instruction. Check the original words."
                    )
                elif (
                    self.intent == "pending"
                    and event.action == "ignore"
                    and event.ingredient
                    and event.summary == "Mention only"
                ):
                    event.action = "plan"
                    event.status = "unresolved"
                    event.review = True
                    event.summary = "Check whether this ingredient should be added."
            return self.result.model_dump_json()

        @tool
        def validate_recipe() -> str:
            """Check event schema and positive contribution invariants before handoff."""
            Extraction.model_validate_json(self.result.model_dump_json())
            if any(Decimal(x["quantity"]) <= 0 for x in state["lots"]):
                raise ValueError()
            return "validated"

        @tool
        def instructions() -> str:
            """Identify verbal cues, timing and readiness while preserving the original clauses."""
            from ..services.spoken import cue_types

            context["cooking_cues"] = [
                cue_types(x.phrase)
                for x in preview.events
                if x.action in ("instruction", "cue")
            ]
            return json.dumps(context["cooking_cues"])

        self.roles = {}
        self.agents = []
        for role, tools in [
            ("Transcription Understanding", [current_recipe]),
            ("Ingredient Extraction", [normalizations, propose_events]),
            ("Recipe Context", [similar_recipes, resolve_pending]),
            ("Measurement Intelligence", [calibration, calculate_reference_average]),
            ("Cooking Instruction", [instructions]),
            ("Recipe Validation", [validate_recipe]),
        ]:
            agent = Agent(
                name=role,
                model=DirectOnly(),
                tools=tools,
                load_tools_from_directory=False,
                record_direct_tool_call=False,
                callback_handler=None,
                system_prompt=role
                + " for spoken cooking commentary. Use only validated session evidence.",
            )
            self.agents.append(agent)
            for name in agent.tool_names:
                self.roles[name] = agent

    def run(self, intent=None):
        self.intent = intent
        for name in (
            "current_recipe",
            "similar_recipes",
            "normalizations",
            "calibration",
            "calculate_reference_average",
            "resolve_pending",
            "instructions",
            "propose_events",
            "validate_recipe",
        ):
            if len(self.calls) >= self.maximum:
                raise RuntimeError("Tool limit")
            self.calls.append(name)
            result = getattr(self.roles[name].tool, name)()
            if result["status"] != "success":
                raise RuntimeError("Tool failed")
        return self.result


def orchestrate(cloud, sid, request, state):
    provider = os.getenv("ANDAAZ_PROVIDER", "local").lower()
    try:
        cloud.flag(sid, "Strands", "Processing")
        agent = CookingAgent(cloud, sid, request, state)
        if provider in {"ollama","gemini"}:
            result, label = reasoning.infer(
                request, agent.preview, agent.run, cloud.consent(sid).text
            )
            if not isinstance(result, Extraction) or agent.calls[-1:] != [
                "validate_recipe"
            ]:
                raise ValueError("No validated tool result")
            cloud.flag(sid, "Strands", label + " → " + " → ".join(agent.calls))
            return result, label
        if provider != "local":
            raise ValueError("Unsupported provider")
        result = agent.run()
        cloud.flag(
            sid, "Strands", f"Deterministic plan · {len(agent.calls)} local tools"
        )
        return result, "Local rules"
    except Exception as exc:
        cloud.flag(sid, "Strands", f"Local fallback · {type(exc).__name__}")
        return Local().extract(request), "Local rules (fallback)"
