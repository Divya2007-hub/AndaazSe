"""One bounded plan per final segment, dispatched through Strands direct tools."""

import json
import os
from decimal import Decimal

from strands import Agent, tool

from ..database.references import SQLiteCatalog
from ..integrations.quantity_tools import QuantityTools
from ..integrations.reasoning import Bedrock, extract
from ..models.context import Extraction
from ..services.language import Local
from ..services.measures import normalize


class CookingAgent:
    def __init__(self, cloud, sid, request, state, maximum=8):
        self.calls = []
        self.maximum = min(maximum, 8)
        self.result = None
        preview = Local().extract(request)
        projection = state["estimation"]
        context = request.context
        names = {x.ingredient for x in preview.events if x.ingredient}
        names.update(x["ingredient"] for x in context["lots"])

        @tool
        def current_recipe() -> str:
            """Retrieve bounded recipe context for this session only."""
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
                for x in candidates[:3]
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
        def unresolved() -> str:
            """Find unmeasured additions and pending events."""
            return json.dumps(
                [p["id"] for p in context["pending"]]
                + [
                    str(x.segment_ids[-1])
                    for x in preview.events
                    if x.status == "unresolved"
                ]
            )

        @tool
        def calibration() -> str:
            """Retrieve only relevant ingredient measures, without profile names."""
            context["calibrations"] = [
                x for x in projection["profile"] if x["ingredient"] in names
            ][:6]
            return json.dumps(context["calibrations"])

        @tool
        def calculate_estimates() -> str:
            """Project hypothetical pending measurements without persisting them."""
            pending = [
                dict(x.model_dump(mode="json"), id=f"proposed-{n}")
                for n, x in enumerate(preview.events)
                if x.action == "add" and not x.quantity
            ]
            draft = {
                **state,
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
            context["reference_only"] = [
                dict(name=x["ingredient"], bounds=x.get("range"), method=x["method"])
                for x in list(result["estimates"].values())[-4:]
            ]
            return json.dumps(context["reference_only"])

        @tool
        def propose_events() -> str:
            """Propose typed events. Only this tool can invoke the configured text provider."""
            self.result = extract(
                request,
                Local(),
                Bedrock(cloud, sid) if cloud.consent(sid).text else None,
            )
            return self.result[0].model_dump_json()

        @tool
        def validate_recipe() -> str:
            """Check event schema and positive contribution invariants before handoff."""
            Extraction.model_validate_json(self.result[0].model_dump_json())
            if any(Decimal(x["quantity"]) <= 0 for x in state["lots"]):
                raise ValueError()
            return "validated"

        self.agent = Agent(
            model=os.getenv("BEDROCK_MODEL_ID", "amazon.nova-lite-v1:0"),
            tools=[
                current_recipe,
                similar_recipes,
                normalizations,
                unresolved,
                calibration,
                calculate_estimates,
                propose_events,
                validate_recipe,
            ],
            load_tools_from_directory=False,
            record_direct_tool_call=False,
            callback_handler=None,
            system_prompt="Use only supplied tools. Propose cooking events for validation. Never edit the recipe.",
        )

    def run(self):
        for name in (
            "current_recipe",
            "similar_recipes",
            "normalizations",
            "unresolved",
            "calibration",
            "calculate_estimates",
            "propose_events",
            "validate_recipe",
        ):
            if len(self.calls) >= self.maximum:
                raise RuntimeError("Tool limit")
            self.calls.append(name)
            result = getattr(self.agent.tool, name)()
            if result["status"] != "success":
                raise RuntimeError("Tool failed")
        return self.result


def orchestrate(cloud, sid, request, state):
    try:
        cloud.flag(sid, "Strands", "Processing")
        agent = CookingAgent(cloud, sid, request, state)
        result = agent.run()
        cloud.flag(
            sid, "Strands", f"Successfully tested · {len(agent.calls)} local tools"
        )
        if (
            result[1].endswith("(fallback)")
            and cloud.status.get(str(sid), {}).get("Bedrock") == "Successfully tested"
        ):
            cloud.flag(
                sid, "Bedrock", "Connected · output rejected, local fallback active"
            )
        return result
    except Exception:
        cloud.flag(sid, "Strands", "Unavailable · local fallback active")
        return Local().extract(request), "Local rules (fallback)"
