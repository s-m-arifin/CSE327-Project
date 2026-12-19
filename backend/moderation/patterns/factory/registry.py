import threading

from moderation.patterns.factory.creators import (
    FareTargetCreator,
    FlaggableTargetCreator,
    PhotoTargetCreator,
    PlaceTargetCreator,
    PriceTargetCreator,
    ReviewTargetCreator,
)


class FlaggableTargetRegistry:  # Singleton Factory Registry (slide: FactoryRegistry)

    _instance = None                  # private static instance
    _lock = threading.Lock()          # mutex (thread-safe version of the slides)

    def __new__(cls, *args, **kwargs):  # private constructor
        raise RuntimeError("FlaggableTargetRegistry is a Singleton - use FlaggableTargetRegistry.get_instance()")

    @classmethod
    def get_instance(cls):              # public static getter (slide: getLogger())
        with cls._lock:
            if cls._instance is None:   # lazy loading
                cls._instance = object.__new__(cls)
                cls._instance._factories = {}
            return cls._instance

    def register_factory(self, target_type, factory: FlaggableTargetCreator):
        self._factories[target_type] = factory

    def get_factory(self, target_type):
        """Return the creator for ``target_type``, or ``None`` if there is none."""
        return self._factories.get(target_type)


def register_target_factories():
    """Register the Concrete Creators (called once from ``ModerationConfig.ready``)."""
    registry = FlaggableTargetRegistry.get_instance()
    registry.register_factory("place", PlaceTargetCreator())
    registry.register_factory("review", ReviewTargetCreator())
    registry.register_factory("price", PriceTargetCreator())
    registry.register_factory("fare", FareTargetCreator())
    registry.register_factory("photo", PhotoTargetCreator())
