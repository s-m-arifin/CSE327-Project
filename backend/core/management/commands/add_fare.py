"""
Add a fare report from the terminal (goes through the same Factory as the website).

Rules (same as the app): start and destination cannot be the same place; the route is created
automatically if nobody has reported it before.
"""
from django.core.management.base import BaseCommand, CommandError
from rest_framework.exceptions import ValidationError

from accounts.models import User
from places.models import Area
from reports.models import Route
from reports.services.report_service import ReportService


def find_area(label, name):
    matches = list(Area.objects.select_related("parent").filter(name__iexact=name.strip()))
    if not matches:
        known = ", ".join(a.display_name for a in Area.objects.select_related("parent").order_by("name"))
        raise CommandError(f'{label} "{name}" not found. Known places: {known}')
    if len(matches) > 1:
        raise CommandError(f'{label} "{name}" matches more than one place: '
                           + ", ".join(a.display_name for a in matches))
    return matches[0]


class Command(BaseCommand):
    help = "Add a fare report between two places."

    def add_arguments(self, parser):
        parser.add_argument("--from", dest="origin", required=True, help="start place, e.g. NSU")
        parser.add_argument("--to", dest="destination", required=True, help="destination place")
        parser.add_argument("--mode", required=True, choices=Route.Mode.values)
        parser.add_argument("--amount", required=True, help="fare in taka, e.g. 120")
        parser.add_argument("--user", default="user@seekdest.app", help="email of the reporting user")

    def handle(self, *args, **opts):
        origin = find_area("Start place", opts["origin"])
        destination = find_area("Destination", opts["destination"])
        if origin.pk == destination.pk:
            raise CommandError(f'Start and destination cannot be the same place ("{origin.display_name}").')

        user = User.objects.filter(email__iexact=opts["user"]).first()
        if user is None:
            raise CommandError(f'User "{opts["user"]}" not found. Use --user with an existing email.')

        try:
            report = ReportService.create_report(user, "fare", {
                "origin": origin.pk, "destination": destination.pk,
                "transport_mode": opts["mode"], "amount": opts["amount"]})
        except ValidationError as exc:
            raise CommandError(f"Not saved: {exc.detail}")

        self.stdout.write(self.style.SUCCESS(
            f"Fare saved: {origin.display_name} → {destination.display_name} "
            f"({report.route.get_transport_mode_display()}) ৳{report.amount:,.2f}  by {user.name}"))
