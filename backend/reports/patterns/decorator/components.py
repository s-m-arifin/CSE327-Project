from abc import ABC, abstractmethod

from django.db.models import Avg, Count, Max, Min


class SummaryComponent(ABC):  # Component
    @abstractmethod
    def get_summary(self) -> dict:
        pass


class BasicSummary(SummaryComponent):  # ConcreteComponent
    """Average, minimum, maximum, report count and latest report date."""

    def __init__(self, queryset, amount_field="amount", date_field="reported_at"):
        self.queryset = queryset
        self.amount_field = amount_field
        self.date_field = date_field

    def get_summary(self) -> dict:
        agg = self.queryset.aggregate(
            avg=Avg(self.amount_field), min=Min(self.amount_field), max=Max(self.amount_field),
            count=Count("id"), latest=Max(self.date_field))
        return {
            "average": round(float(agg["avg"]), 2) if agg["avg"] is not None else None,
            "minimum": float(agg["min"]) if agg["min"] is not None else None,
            "maximum": float(agg["max"]) if agg["max"] is not None else None,
            "count": agg["count"],
            "latest_report": agg["latest"].isoformat() if agg["latest"] else None,
        }
