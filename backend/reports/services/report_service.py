from rest_framework.exceptions import ValidationError

from reports.patterns.factory.registry import ReportFactoryRegistry


# Uses the Factory pattern to create price and fare reports
class ReportService:

    @staticmethod
    def create_report(user, report_type, data):
        factory = ReportFactoryRegistry.get_instance().get_factory(report_type)

        if factory is None:
            raise ValidationError({"kind": f"Unknown report type '{report_type}'."})

        return factory.create_report(user, data)
