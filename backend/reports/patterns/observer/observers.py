from django.core.cache import cache

from core.patterns.observer.observers import Event, EventObserver
from reports.summary import PriceSummaryService


class SummaryCacheObserver(EventObserver):  # ConcreteObserver
    """Drops cached price / fare summaries whenever reports change."""

    events = ("report.created", "report.removed", "fare.reviewed")

    def notify(self, event: Event):
        if event.payload.get("place_id"):
            cache.delete(PriceSummaryService.place_key(event.payload["place_id"]))

        route_id = event.payload.get("route_id")
        if not route_id and event.payload.get("fare_report"):
            route_id = event.payload["fare_report"].route_id

        if route_id:
            cache.delete(PriceSummaryService.route_key(route_id))
