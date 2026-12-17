"""Provider-independent tool entry points. No cloud registration or invocation."""

from ..database.references import Catalog
from ..services.estimation import project, rank


class QuantityTools:
    def __init__(self, catalog: Catalog):
        self.catalog = catalog

    def retrieve(self, dish, ingredients, stages, region="", servings=None):
        return [
            dict(reference=r.model_dump(mode="json"), score=score, reasons=why)
            for score, r, why in rank(
                self.catalog.all(), dish, set(ingredients), stages, region, servings
            )
        ]

    def estimate(self, state, settings, profile, unknown):
        return project(state, self.catalog.all(), settings, profile, unknown)
