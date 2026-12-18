from .direct import DirectOnly

"""Narrow tools run by the server. Network access requires the dish lookup opt-in."""

from strands import tool, Agent

from ..database.references import Reference, SQLiteCatalog
from ..integrations.discovery import feed
from ..services.final import reconcile


@tool
def discover_measurements(dish: str) -> list[str]:
    """Return validated measurement records for an exact title in the fixed feed."""
    return [r.model_dump_json() for r in feed.search(dish)]


def discover(dish):
    return [Reference.model_validate_json(row) for row in discover_measurements(dish)]


def conversation_tool(db, sid, state):
    from ..services.conversation import recover, speech_records

    records = speech_records(db, sid)
    if not records:
        return {}

    result = {}
    terms = {n for r in SQLiteCatalog(db).all() for n in r.ingredients if " " in n}

    @tool
    def read_conversation() -> int:
        """Join all speech clauses in order and associate split measures with ingredients."""
        result.update(recover(records, state, terms))
        return len(result["rows"])

    agent = Agent(
        name="Ingredient Extraction",
        tools=[read_conversation],
        model=DirectOnly(),
        callback_handler=None,
        load_tools_from_directory=False,
        record_direct_tool_call=False,
    )
    response = agent.tool.read_conversation()
    if response["status"] != "success":
        raise ValueError("Unable to reconcile spoken measurements")
    from .whole_recipe import merge
    return merge(db, sid, state, result, records)


def reconstruction_tool(db, sid, state):
    build = reconcile(db, sid, state)
    result = {}

    @tool
    def final_method() -> dict:
        """Replay the current cook's steps and gather evidence for this session."""
        result.update(build())
        return {"steps": len(result["method"]), "warnings": result["warnings"]}

    agent = Agent(
        name="Recipe Assembly",
        tools=[final_method],
        model=DirectOnly(),
        callback_handler=None,
        load_tools_from_directory=False,
        record_direct_tool_call=False,
    )

    def assemble():
        response = agent.tool.final_method()
        if response["status"] != "success":
            raise ValueError("Recipe reconciliation failed")
        return result

    return assemble
