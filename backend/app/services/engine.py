from decimal import Decimal

from ..models.events import Entry
from .measures import VOLUME


def require(condition, message):
    if not condition:
        raise ValueError(message)


def reconstruct(session_id, events: list[Entry]):
    active = []
    for event in events:
        if event.action == "undo":
            require(
                active and active[-1].id == event.target,
                "Undo the latest active event first",
            )
            active.pop()
        else:
            active.append(event)

    lots, plans, suggestions = {}, {}, {}
    instructions, cues = [], []
    complete = False
    for event in active:
        require(not complete, "Undo completion before editing")
        action, name = event.action, event.ingredient
        if action in ("add", "plan", "suggest", "replace"):
            require(
                name and event.quantity and event.unit,
                "Ingredient, quantity and unit required",
            )
            if action == "replace":
                require(
                    event.replacement and event.replacement != name,
                    "Specify a different replacement",
                )
                require(
                    any(x.ingredient == name for x in lots.values()),
                    "Unknown ingredient",
                )
                lots = {k: v for k, v in lots.items() if v.ingredient != name}
                event = event.model_copy(update={"ingredient": event.replacement})
            if action == "plan":
                plans[event.id] = event
            elif action == "suggest":
                suggestions[name] = event
            else:
                lots[event.id] = event
        elif action == "confirm":
            require(event.target in plans, "Pending plan required")
            lots[event.id] = plans.pop(event.target)
        elif action == "correct":
            require(
                event.target in lots and event.quantity,
                "Target an active addition with a new quantity",
            )
            original = lots[event.target]
            require(event.unit in (None, original.unit), "Use original unit")
            lots[event.target] = original.model_copy(
                update={"quantity": event.quantity, "estimated": event.estimated}
            )
        elif action == "remove":
            require(
                any(x.ingredient == name for x in lots.values()), "Unknown ingredient"
            )
            lots = {k: v for k, v in lots.items() if v.ingredient != name}
        elif action == "instruction":
            instructions.append(event.transcript)
        elif action == "cue":
            cues.append(event.transcript)
        elif action == "complete":
            complete = True

    totals = {}
    for item in lots.values():
        unit = "ml" if item.unit in VOLUME else "g" if item.unit == "kg" else item.unit
        row = totals.setdefault(
            item.ingredient,
            dict(
                ingredient=item.ingredient,
                quantity=Decimal(0),
                unit=unit,
                estimated=False,
            ),
        )
        require(row["unit"] == unit, "Incompatible units")
        row["quantity"] += item.quantity * VOLUME.get(
            item.unit, 1000 if item.unit == "kg" else 1
        )
        row["estimated"] |= item.estimated

    return dict(
        lots=[
            dict(
                id=str(k),
                ingredient=v.ingredient,
                quantity=str(v.quantity),
                unit=v.unit,
                estimated=v.estimated,
                status="INFERRED" if v.estimated else "CONFIRMED",
            )
            for k, v in lots.items()
        ],
        session_id=session_id,
        complete=complete,
        ingredients=list(totals.values()),
        planned=list(plans.values()),
        suggested=list(suggestions.values()),
        instructions=instructions,
        cues=cues,
        history=events,
        editable=list(lots),
        latest=active[-1].id if active else None,
    )
