from django.apps import AppConfig


class AccountsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "accounts"

    def ready(self):
        from core.patterns.observer.subject import event_subject

        from .patterns.observer.observers import (
            AdminNotificationObserver,
            ContributorNotificationObserver,
        )

        event_subject.register_observer(AdminNotificationObserver())
        event_subject.register_observer(ContributorNotificationObserver())
