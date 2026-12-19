"""
Events published in SeekDest:

=====================  ==========================================
``place.submitted``    a user adds a new place (pending)
``place.reviewed``     an admin approves / rejects a place
``report.created``     a price or fare report was added
``report.removed``     a report was deleted by moderation
``review.changed``     a review was created / edited / deleted
``flag.raised``        a user flagged some content
``flag.resolved``      an admin resolved a flag
``fare.submitted``     a normal user's fare report is waiting for approval
``fare.reviewed``      an admin approved / rejected a fare report
=====================  ==========================================

Concrete observers live in ``<app>/patterns/observer/observers.py`` and are
registered in each ``AppConfig.ready()``.
"""
import threading
from abc import ABC, abstractmethod

from core.patterns.observer.observers import Event


class Subject(ABC):  # SubjectInterface
    @abstractmethod
    def register_observer(self, observer):
        pass

    @abstractmethod
    def unregister_observer(self, observer):
        pass

    @abstractmethod
    def notify_observers(self, event):
        pass


class EventSubject(Subject):  # ConcreteSubject (also a Singleton, like Logger in the slides)
    """Every module publishes to - and every observer registers with - this one object.

    Like ``WeatherStation`` in the slides: ``publish()`` plays the role of
    ``setState()`` (build the new state, then notify), and the observers are
    called through ``notify_observers()``.

    Singleton recipe from the slides: private constructor, private static
    instance, public static getter ``get_instance()``, lazy loading, mutex.
    A Singleton never takes constructor parameters.
    """

    _instance = None                  # private static instance
    _lock = threading.Lock()          # mutex (thread-safe version of the slides)

    def __new__(cls, *args, **kwargs):  # private constructor
        raise RuntimeError("EventSubject is a Singleton - use EventSubject.get_instance()")

    @classmethod
    def get_instance(cls):              # public static getter (slide: getLogger())
        with cls._lock:
            if cls._instance is None:   # lazy loading
                cls._instance = object.__new__(cls)
                cls._instance.observers = []
            return cls._instance

    def register_observer(self, observer):
        if observer not in self.observers:
            self.observers.append(observer)

    def unregister_observer(self, observer):
        if observer in self.observers:
            self.observers.remove(observer)

    def notify_observers(self, event):
        for observer in list(self.observers):
            if event.name in observer.events:
                observer.notify(event)

    def publish(self, name, **payload):
        event = Event(name, payload)
        self.notify_observers(event)
        return event


event_subject = EventSubject.get_instance()


def publish(name, **payload):
    """Small helper so callers don't have to import the subject."""
    return event_subject.publish(name, **payload)
