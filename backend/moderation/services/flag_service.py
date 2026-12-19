from moderation.patterns.factory.registry import FlaggableTargetRegistry


# Uses the Factory pattern to turn (target_type, target_id) into a handler object
class FlagTargetService:

    @staticmethod
    def get_target(target_type, target_id):
        factory = FlaggableTargetRegistry.get_instance().get_factory(target_type)

        if factory is None:
            raise ValueError(f"Unknown content type: {target_type}")

        return factory.create_target(target_id)
