from django.db.models import Avg, Count

from core.patterns.observer.observers import Event, EventObserver
from places.models import Place


class RatingObserver(EventObserver):  # ConcreteObserver
    """Keeps the cached average rating of a place up to date."""

    events = ("review.changed",)

    def notify(self, event: Event):
        place_id = event.payload["place_id"]
        agg = Place.objects.get(pk=place_id).reviews.aggregate(avg=Avg("rating"), n=Count("id"))
        Place.objects.filter(pk=place_id).update(avg_rating=round(agg["avg"] or 0, 2), review_count=agg["n"])
