"""python manage.py seed  - loads demo data from /seed/seed.json"""
import json
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from accounts.models import User
from places.models import Area, Category, Place, Review
from reports.models import FareReport, PricePoint, Route

SEED = Path(settings.BASE_DIR).parent / "seed" / "seed.json"


def backdate(model, obj, field, days):
    model.objects.filter(pk=obj.pk).update(**{field: timezone.now() - timedelta(days=days)})


class Command(BaseCommand):
    help = "Load SeekDest demo data (safe to run more than once)."

    @transaction.atomic
    def handle(self, *args, **opts):
        if Place.objects.exists():
            self.stdout.write("Data already present - skipping.")
            return
        data = json.loads(SEED.read_text(encoding="utf-8"))
        users = []
        for u in data["users"]:
            creator = User.objects.create_superuser if u["role"] == "admin" else User.objects.create_user
            users.append(creator(u["email"], u["password"], name=u["name"]))
        areas = {n: Area.objects.create(name=n) for n in data["areas"]}
        cats = {c["name"]: Category.objects.create(**c) for c in data["categories"]}
        by_name = {}
        for i, p in enumerate(data["places"]):
            place = Place.objects.create(
                name=p["name"], address=p["address"], description=p["description"], area=areas[p["area"]],
                category=cats[p["category"]], submitted_by=users[p["by"]], status=p["status"],
                approved_by=users[0] if p["status"] == "approved" else None,
                parent=by_name.get(p.get("parent")))  # optional: a place inside another place
            by_name[p["name"]] = place
            backdate(Place, place, "created_at", 40 - i)
            for j, (item, amount, days) in enumerate(p["prices"]):
                pp = PricePoint.objects.create(place=place, item_name=item, amount=amount,
                                               user=users[1 + (i + j) % 3])
                backdate(PricePoint, pp, "reported_at", days)
            for uid, rating, comment in p["reviews"]:
                Review.objects.create(place=place, user=users[uid], rating=rating, comment=comment)
            if p["reviews"]:
                ratings = [r[1] for r in p["reviews"]]
                Place.objects.filter(pk=place.pk).update(avg_rating=round(sum(ratings) / len(ratings), 2),
                                                         review_count=len(ratings))
        for k, (o, d, mode, reports) in enumerate(data["fares"]):
            route = Route.objects.create(origin_area=areas[o], destination_area=areas[d], transport_mode=mode,
                                         created_by=users[1])
            for j, (amount, days) in enumerate(reports):
                fr = FareReport.objects.create(route=route, amount=amount, user=users[1 + (k + j) % 3])
                backdate(FareReport, fr, "reported_at", days)
        # routes whose ends are places (or a place and an area)
        for k, f in enumerate(data.get("place_fares", [])):
            def end(spec, prefix):
                return ({f"{prefix}_place": by_name[spec["place"]]} if "place" in spec
                        else {f"{prefix}_area": areas[spec["area"]]})
            route = Route.objects.create(transport_mode=f["mode"], created_by=users[1],
                                         **end(f["from"], "origin"), **end(f["to"], "destination"))
            for j, (amount, days) in enumerate(f["reports"]):
                fr = FareReport.objects.create(route=route, amount=amount, user=users[1 + (k + j) % 3])
                backdate(FareReport, fr, "reported_at", days)
        self.stdout.write(self.style.SUCCESS("Seeded demo data."))