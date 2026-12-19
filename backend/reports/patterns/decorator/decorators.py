"""
DECORATOR PATTERN  (Lecture 11 - Window / Text editor / Sandwich order)
=======================================================================
=====================  ======================================================
Component              ``SummaryComponent`` 
Concrete Component     ``BasicSummary``       
Decorator              ``SummaryDecorator``   
Concrete Decorators    ``FreshnessDecorator``, ``ConfidenceDecorator``,
                       ``CurrencyDecorator`` 
=====================  ======================================================

Each decorator holds a ``SummaryComponent``, delegates to it and then adds
one more piece of information, so decorators can be stacked like the
sandwich order::

    CurrencyDecorator(ConfidenceDecorator(FreshnessDecorator(BasicSummary(qs))))
"""
from datetime import datetime

from django.utils import timezone

from reports.patterns.decorator.components import BasicSummary, SummaryComponent


class SummaryDecorator(SummaryComponent):  # Decorator
    def __init__(self, summary: SummaryComponent):
        self.summary = summary

    def get_summary(self) -> dict:
        return self.summary.get_summary()  # delegate to the wrapped component


class FreshnessDecorator(SummaryDecorator):  # ConcreteDecorator
    """Adds days since the latest report and a stale warning."""

    STALE_AFTER_DAYS = 90

    def get_summary(self) -> dict:
        data = super().get_summary()
        if data.get("latest_report"):
            latest = datetime.fromisoformat(data["latest_report"])
            days = (timezone.now() - latest).days
            data["days_since_latest"] = days
            data["is_stale"] = days > self.STALE_AFTER_DAYS
        else:
            data["days_since_latest"], data["is_stale"] = None, False
        return data


class ConfidenceDecorator(SummaryDecorator):  # ConcreteDecorator
    """Adds a trust level (none / low / medium / high) from the report count."""

    def get_summary(self) -> dict:
        data = super().get_summary()
        n = data.get("count", 0)
        data["confidence"] = "none" if n == 0 else "low" if n < 3 else "medium" if n < 8 else "high"
        return data


class CurrencyDecorator(SummaryDecorator):  # ConcreteDecorator
    """Adds ready-to-show taka strings, e.g. ৳1,250."""

    SYMBOL = "৳"

    def get_summary(self) -> dict:
        data = super().get_summary()

        def fmt(value):
            return None if value is None else f"{self.SYMBOL}{value:,.0f}"

        data["display"] = {k: fmt(data.get(k)) for k in ("average", "minimum", "maximum")}
        return data


def decorated_summary(queryset) -> dict:
    """The full stack used by the API."""
    summary = BasicSummary(queryset)
    summary = FreshnessDecorator(summary)
    summary = ConfidenceDecorator(summary)
    summary = CurrencyDecorator(summary)
    return summary.get_summary()
