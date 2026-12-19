from django.apps import AppConfig


class ModerationConfig(AppConfig):
    name = "moderation"

    def ready(self):
        from .patterns.factory.registry import register_target_factories

        register_target_factories()
