from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass
class Event:
    name: str
    payload: dict[str, Any] = field(default_factory=dict)


class EventObserver(ABC):  # ObserverInterface
    """Every observer lists the event names it cares about and implements notify()."""

    events: tuple[str, ...] = ()

    @abstractmethod
    def notify(self, event: Event):
        pass
