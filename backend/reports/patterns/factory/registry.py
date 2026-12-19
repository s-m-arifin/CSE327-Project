import threading

from reports.patterns.factory.creators import (
    FareReportCreator,
    PriceReportCreator,
    ReportCreator,
)


class ReportFactoryRegistry:  # Singleton Factory Registry

    _instance = None                  # private static instance
    _lock = threading.Lock()          # mutex

    def __new__(cls, *args, **kwargs):  # private constructor
        raise RuntimeError("ReportFactoryRegistry is a Singleton - use ReportFactoryRegistry.get_instance()")

    @classmethod
    def get_instance(cls):              # public static getter
        with cls._lock:
            if cls._instance is None: 
                cls._instance = object.__new__(cls)
                cls._instance._factories = {}
            return cls._instance

    def register_factory(self, report_type, factory: ReportCreator):
        self._factories[report_type] = factory

    def get_factory(self, report_type):
        """Return the creator for ``report_type``, or ``None`` if there is none."""
        return self._factories.get(report_type)


def register_report_factories():
    """Register the Concrete Creators (called once from ``ReportsConfig.ready``)."""
    registry = ReportFactoryRegistry.get_instance()
    registry.register_factory("price", PriceReportCreator())
    registry.register_factory("fare", FareReportCreator())
