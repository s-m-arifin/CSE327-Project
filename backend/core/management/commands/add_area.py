"""
Add a main area or a child place from the terminal.

"""
from django.core.management.base import BaseCommand, CommandError

from places.models import Area


class Command(BaseCommand):
    help = "Add a main area, or a child place inside a main area."

    def add_arguments(self, parser):
        parser.add_argument("name", help="name of the new area / child place")
        parser.add_argument("--parent", help="name of the main area it sits inside (e.g. Bashundhara)")
        parser.add_argument("--city", default="Dhaka")

    def handle(self, *args, **opts):
        name, city = opts["name"].strip(), opts["city"].strip()
        if not name:
            raise CommandError("Name cannot be empty.")

        parent = None
        if opts["parent"]:
            parent = Area.objects.filter(name__iexact=opts["parent"].strip(), city__iexact=city).first()
            if parent is None:
                raise CommandError(f'Parent area "{opts["parent"]}" not found. '
                                   f"Existing areas: {', '.join(Area.objects.values_list('name', flat=True))}")
            if parent.parent_id:
                raise CommandError(f'"{parent.name}" is itself inside "{parent.parent.name}". '
                                   "Choose a main area as the parent (one level only).")

        if Area.objects.filter(name__iexact=name, city__iexact=city).exists():
            raise CommandError(f'"{name}" already exists in {city}.')

        area = Area.objects.create(name=name, city=city, parent=parent)
        self.stdout.write(self.style.SUCCESS(f"Added: {area.display_name}  (id {area.pk})"))
