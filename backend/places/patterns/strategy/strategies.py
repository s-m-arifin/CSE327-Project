"""
STRATEGY PATTERN  (Lecture 9 - Sort/Search behaviours)
======================================================
=====================  ======================================================
Strategy interface     ``SortStrategy``            (slide: ``SortBehavior``)
Concrete Strategies    ``NewestFirst``, ``TopRated``, ``CheapestFirst``,
                       ``PriciestFirst``, ``MostReported``, ``NameAZ``
                       (slide: ``Merge``, ``Quick``, ``Heap``)
Context                ``PlaceSearch``             (slide: ``Collection``)
=====================  ======================================================

The context holds one strategy and can swap it at run time with
``set_strategy()``; the view picks the strategy from ``?sort=``, so no
``if`` chain is needed.
"""
from abc import ABC, abstractmethod

from django.db.models import Avg, Count, F


class SortStrategy(ABC):  # Strategy
    key = ""
    label = ""

    @abstractmethod
    def sort(self, queryset):
        pass


class NewestFirst(SortStrategy):  # ConcreteStrategy
    key, label = "newest", "Newest"

    def sort(self, queryset):
        return queryset.order_by("-created_at")


class TopRated(SortStrategy):  # ConcreteStrategy
    key, label = "rating", "Top rated"

    def sort(self, queryset):
        return queryset.order_by("-avg_rating", "-review_count")


class CheapestFirst(SortStrategy):  # ConcreteStrategy
    key, label = "price_low", "Cheapest"

    def sort(self, queryset):
        return queryset.annotate(_avg_price=Avg("price_points__amount")).order_by(
            F("_avg_price").asc(nulls_last=True))


class PriciestFirst(SortStrategy):  # ConcreteStrategy
    key, label = "price_high", "Most expensive"

    def sort(self, queryset):
        return queryset.annotate(_avg_price=Avg("price_points__amount")).order_by(
            F("_avg_price").desc(nulls_last=True))


class MostReported(SortStrategy):  # ConcreteStrategy
    key, label = "popular", "Most reports"

    def sort(self, queryset):
        return queryset.annotate(_n=Count("price_points", distinct=True)).order_by("-_n", "-review_count")


class NameAZ(SortStrategy):  # ConcreteStrategy
    key, label = "name", "Name A–Z"

    def sort(self, queryset):
        return queryset.order_by("name")
