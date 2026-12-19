from abc import ABC, abstractmethod

from moderation.patterns.factory.products import (
    FareTarget,
    FlaggableTarget,
    PhotoTarget,
    PlaceTarget,
    PriceTarget,
    ReviewTarget,
)


class FlaggableTargetCreator(ABC):  # CreatorInterface

    @abstractmethod
    def factory_method(self, target_id) -> FlaggableTarget:
        pass

    def create_target(self, target_id) -> FlaggableTarget:
        return self.factory_method(target_id)


class PlaceTargetCreator(FlaggableTargetCreator):  # ConcreteCreator
    def factory_method(self, target_id) -> FlaggableTarget:
        return PlaceTarget(target_id)


class ReviewTargetCreator(FlaggableTargetCreator):  # ConcreteCreator
    def factory_method(self, target_id) -> FlaggableTarget:
        return ReviewTarget(target_id)


class PriceTargetCreator(FlaggableTargetCreator):  # ConcreteCreator
    def factory_method(self, target_id) -> FlaggableTarget:
        return PriceTarget(target_id)


class FareTargetCreator(FlaggableTargetCreator):  # ConcreteCreator
    def factory_method(self, target_id) -> FlaggableTarget:
        return FareTarget(target_id)


class PhotoTargetCreator(FlaggableTargetCreator):  # ConcreteCreator
    def factory_method(self, target_id) -> FlaggableTarget:
        return PhotoTarget(target_id)
