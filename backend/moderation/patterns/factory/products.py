from abc import ABC, abstractmethod

from core.images import delete_image
from core.patterns.observer.subject import publish
from places.models import Place, PlacePhoto, Review
from reports.models import FareReport, PricePoint


class FlaggableTarget(ABC):  # ProductInterface
    model = None

    def __init__(self, target_id):
        self.target_id = target_id

    def get(self):
        return self.model.objects.filter(pk=self.target_id).first()

    def exists(self) -> bool:
        return self.get() is not None

    @abstractmethod
    def describe(self, obj) -> str:
        pass

    def link(self, obj) -> str:
        return f"/places/{obj.place_id}"

    def remove(self, obj) -> None:
        obj.delete()


class PlaceTarget(FlaggableTarget):  # ConcreteProduct
    model = Place

    def describe(self, obj):
        return f'Place "{obj.name}"'

    def link(self, obj):
        return f"/places/{obj.pk}"


class ReviewTarget(FlaggableTarget):  # ConcreteProduct
    model = Review

    def describe(self, obj):
        return f'Review ({obj.rating}★) by {obj.user.name}: "{obj.comment[:80]}"'

    def remove(self, obj):
        place_id = obj.place_id
        obj.delete()
        publish("review.changed", place_id=place_id)


class PriceTarget(FlaggableTarget):  # ConcreteProduct
    model = PricePoint

    def describe(self, obj):
        return f"Price report: {obj.item_name} = ৳{obj.amount} at {obj.place.name}"

    def remove(self, obj):
        place_id = obj.place_id
        obj.delete()
        publish("report.removed", place_id=place_id)


class FareTarget(FlaggableTarget):  # ConcreteProduct
    model = FareReport

    def describe(self, obj):
        return f"Fare report: {obj.route} = ৳{obj.amount}"

    def link(self, obj):
        return f"/fares?route={obj.route_id}"

    def remove(self, obj):
        route_id = obj.route_id
        obj.delete()
        publish("report.removed", route_id=route_id)


class PhotoTarget(FlaggableTarget):  # ConcreteProduct
    model = PlacePhoto

    def describe(self, obj):
        return f"Photo on {obj.place.name}: {obj.caption or obj.image_url}"

    def remove(self, obj):
        delete_image(obj.image_url)
        obj.delete()
