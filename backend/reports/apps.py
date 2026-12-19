from django.apps import AppConfig


class ReportsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "reports"

    def ready(self):
        from core.patterns.observer.subject import event_subject

        from .patterns.factory.registry import register_report_factories
        from .patterns.observer.observers import SummaryCacheObserver

        event_subject.register_observer(SummaryCacheObserver())
        register_report_factories()
