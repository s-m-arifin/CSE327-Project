"""
STRATEGY PATTERN - Context  (Lecture 9: ``Context`` / ``Collection``)
=====================================================================
The Context keeps a reference to ONE strategy object and delegates the
work to it.  The strategy can be swapped at run time with ``set_strategy()``.
The Context never looks at which concrete strategy it holds.
"""
from places.patterns.strategy.strategies import SortStrategy


class PlaceSearch:  # Context
    def __init__(self, strategy: SortStrategy):
        self.strategy = strategy

    def set_strategy(self, strategy: SortStrategy):
        self.strategy = strategy

    def search(self, queryset):
        return self.strategy.sort(queryset).distinct()  # delegate to the strategy