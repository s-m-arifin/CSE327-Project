from django.apps import AppConfig


class PlacesConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "places"

    def ready(self):
        from core.patterns.observer.subject import event_subject

        from .patterns.observer.observers import RatingObserver

        event_subject.register_observer(RatingObserver())
