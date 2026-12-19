from abc import ABC, abstractmethod

from reports.patterns.factory.products import (
    FareReportProduct,
    PriceReportProduct,
    ReportProduct,
)


class ReportCreator(ABC):  # Creator

    @abstractmethod
    def factory_method(self, user, data) -> ReportProduct:
        pass

    def create_report(self, user, data):  
        product = self.factory_method(user, data)
        return product.save()


class PriceReportCreator(ReportCreator):  # ConcreteCreator

    def factory_method(self, user, data) -> ReportProduct:
        return PriceReportProduct(user, data)


class FareReportCreator(ReportCreator):  # ConcreteCreator

    def factory_method(self, user, data) -> ReportProduct:
        return FareReportProduct(user, data)
