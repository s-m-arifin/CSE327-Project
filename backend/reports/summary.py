"""
Price / fare summaries.

The numbers come from the **Decorator** stack in
``reports/patterns/decorator/``: ``BasicSummary`` (average, minimum, maximum,
count, latest date) wrapped by freshness, confidence and currency decorators.

``PriceSummaryService`` builds that stack for a place or a route and caches
the result for 5 minutes. The cache is cleared by ``SummaryCacheObserver``
(**Observer**) whenever a report is created or removed.
"""
from collections import defaultdict

from django.core.cache import cache

from reports.patterns.decorator.decorators import decorated_summary


class PriceSummaryService:
    TTL = 300

    @staticmethod
    def place_key(place_id):
        return f"summary:place:{place_id}"

    @staticmethod
    def route_key(route_id):
        return f"summary:route:{route_id}"

    @classmethod
    def summarize_place(cls, place) -> dict:
        def build():
            from .models import PricePoint
            qs = PricePoint.objects.filter(place=place)
            items = defaultdict(list)
            for name in qs.values_list("item_name", flat=True).distinct():
                items[name.strip().lower()].append(name)
            per_item = []
            for key, names in sorted(items.items()):
                item_qs = qs.filter(item_name__iexact=names[0])
                per_item.append({"item_name": names[0], **decorated_summary(item_qs)})
            return {"overall": decorated_summary(qs), "items": per_item}
        return cache.get_or_set(cls.place_key(place.pk), build, cls.TTL)

    @classmethod
    def summarize_route(cls, route) -> dict:
        from .models import FareReport
        return cache.get_or_set(cls.route_key(route.pk),
                                lambda: decorated_summary(FareReport.objects.filter(route=route, status=FareReport.Status.APPROVED)), cls.TTL)
