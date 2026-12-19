from django.db.models import Avg, Q

from places.patterns.strategy.context import PlaceSearch
from places.patterns.strategy.strategies import (
    CheapestFirst,
    MostReported,
    NameAZ,
    NewestFirst,
    PriciestFirst,
    TopRated,
)


class PlaceFilter:
    """Narrows the places down (name, category, area, price range).
    This is plain filtering, separate from the Strategy pattern."""

    @staticmethod
    def apply(queryset, params):
        q = (params.get("q") or "").strip()
        # a missing / empty value gives a falsy entry, and filter(None, ...) drops it
        simple = [
            q and Q(name__icontains=q),
            params.get("category") and Q(category_id=params.get("category")),
            params.get("area") and Q(area_id=params.get("area")),
        ]
        price = [
            params.get("min_price") and Q(_avg__gte=params.get("min_price")),
            params.get("max_price") and Q(_avg__lte=params.get("max_price")),
        ]
        return (
            queryset.filter(*filter(None, simple))
            .annotate(_avg=Avg("price_points__amount"))
            .filter(*filter(None, price))
        )


# Client (like main() in the lecture): picks a ConcreteStrategy and gives it to the Context
class PlaceSearchService:
    # sort key from ?sort=  ->  ConcreteStrategy (also feeds the sort dropdown)
    STRATEGIES = {
        "newest": NewestFirst,
        "rating": TopRated,
        "price_low": CheapestFirst,
        "price_high": PriciestFirst,
        "popular": MostReported,
        "name": NameAZ,
    }

    @classmethod
    def search(cls, queryset, params):
        context = PlaceSearch(NewestFirst())  # default strategy
        # unknown or missing keys keep the default (newest)
        context.set_strategy(cls.STRATEGIES.get(params.get("sort"), NewestFirst)())
        return context.search(PlaceFilter.apply(queryset, params))

    @classmethod
    def sort_options(cls):
        return [{"key": key, "label": s.label} for key, s in cls.STRATEGIES.items()]