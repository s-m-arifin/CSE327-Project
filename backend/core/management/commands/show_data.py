from django.core.management.base import BaseCommand
from django.utils import timezone

from accounts.models import Notification, User
from moderation.models import ContentFlag
from places.models import (
    Area,
    Category,
    Favourite,
    Place,
    PlacePhoto,
    Review,
)
from reports.models import FareReport, PricePoint, Route


def short(value, width=60):
    text = "" if value is None else str(value)
    text = text.replace("\n", " ")
    return text if len(text) <= width else text[: width - 1] + "…"


def stamp(dt):
    return timezone.localtime(dt).strftime("%Y-%m-%d %H:%M") if dt else ""


def route_endpoint(route, side):
    place = getattr(route, f"{side}_place", None)
    area = getattr(route, f"{side}_area", None)

    if place:
        return place.name
    if area:
        return area.display_name
    return "-"


def route_name(route):
    return (
        f"{route_endpoint(route, 'origin')} → "
        f"{route_endpoint(route, 'destination')} "
        f"({route.get_transport_mode_display()})"
    )


TABLES = {
    "users": (
        "USERS",
        lambda: User.objects.order_by("id"),
        ["id", "name", "email", "role", "joined"],
        lambda u: [
            u.id, u.name, u.email, u.role, stamp(u.created_at)
        ],
    ),

    "areas": (
        "AREAS",
        lambda: Area.objects.select_related("parent").order_by("id"),
        ["id", "name", "inside", "city"],
        lambda a: [
            a.id, a.name, a.parent.name if a.parent_id else "-", a.city
        ],
    ),

    "categories": (
        "CATEGORIES",
        lambda: Category.objects.order_by("id"),
        ["id", "name", "icon"],
        lambda c: [c.id, c.name, c.icon],
    ),

    "places": (
        "PLACES",
        lambda: Place.objects.select_related(
            "area", "category", "submitted_by", "parent"
        ).order_by("-id"),
        [
            "id", "name", "parent", "area", "category",
            "status", "rating", "reviews", "added by", "added"
        ],
        lambda p: [
            p.id,
            p.name,
            p.parent.name if p.parent_id else "-",
            p.area.name,
            p.category.name,
            p.status,
            p.avg_rating,
            p.review_count,
            p.submitted_by.name if p.submitted_by else "-",
            stamp(p.created_at),
        ],
    ),

    "reviews": (
        "REVIEWS",
        lambda: Review.objects.select_related(
            "user", "place"
        ).order_by("-id"),
        ["id", "place", "by", "stars", "comment", "added"],
        lambda r: [
            r.id, r.place.name, r.user.name, r.rating,
            r.comment, stamp(r.created_at)
        ],
    ),

    "favourites": (
        "FAVOURITES",
        lambda: Favourite.objects.select_related(
            "user", "place"
        ).order_by("-id"),
        ["id", "user", "place", "saved"],
        lambda f: [
            f.id, f.user.name, f.place.name, stamp(f.created_at)
        ],
    ),

    "photos": (
        "PHOTOS",
        lambda: PlacePhoto.objects.select_related(
            "user", "place"
        ).order_by("-id"),
        ["id", "place", "by", "caption", "image link", "uploaded"],
        lambda p: [
            p.id, p.place.name, p.user.name, p.caption,
            p.image_url, stamp(p.uploaded_at)
        ],
    ),

    "prices": (
        "PLACE PRICE REPORTS",
        lambda: PricePoint.objects.select_related(
            "user", "place"
        ).order_by("-id"),
        ["id", "place", "item", "price (৳)", "by", "reported"],
        lambda p: [
            p.id, p.place.name, p.item_name, f"{p.amount:,.2f}",
            p.user.name, stamp(p.reported_at)
        ],
    ),

    "routes": (
        "ROUTES",
        lambda: Route.objects.select_related(
            "origin_area__parent",
            "destination_area__parent",
            "origin_place",
            "destination_place",
            "created_by",
        ).order_by("-id"),
        ["id", "from", "to", "transport", "created by"],
        lambda r: [
            r.id,
            route_endpoint(r, "origin"),
            route_endpoint(r, "destination"),
            r.get_transport_mode_display(),
            r.created_by.name if r.created_by else "-",
        ],
    ),

    "fares": (
        "FARE REPORTS",
        lambda: FareReport.objects.select_related(
            "user",
            "route__origin_area__parent",
            "route__destination_area__parent",
            "route__origin_place",
            "route__destination_place",
        ).order_by("-id"),
        ["id", "route", "fare (৳)", "by", "reported"],
        lambda f: [
            f.id,
            route_name(f.route),
            f"{f.amount:,.2f}",
            f.user.name,
            stamp(f.reported_at),
        ],
    ),

    "flags": (
        "FLAGS",
        lambda: ContentFlag.objects.select_related(
            "reporter"
        ).order_by("-id"),
        ["id", "content", "reason", "status", "reported by", "when"],
        lambda f: [
            f.id,
            f"{f.target_type} #{f.target_id}",
            f.reason,
            f.status,
            f.reporter.name,
            stamp(f.created_at),
        ],
    ),

    "notifications": (
        "NOTIFICATIONS",
        lambda: Notification.objects.select_related(
            "user"
        ).order_by("-id"),
        ["id", "for", "message", "read", "when"],
        lambda n: [
            n.id,
            n.user.name,
            n.message,
            "yes" if n.is_read else "no",
            stamp(n.created_at),
        ],
    ),
}


class Command(BaseCommand):
    help = "Show stored database data as human-readable tables."

    def add_arguments(self, parser):
        parser.add_argument(
            "tables",
            nargs="*",
            help=f"Tables: {', '.join(TABLES)} (default: all)",
        )
        parser.add_argument(
            "--limit",
            type=int,
            default=0,
            help="Max rows per table (default: 0 = show all rows)",
        )

    def handle(self, *args, **opts):
        chosen = opts["tables"] or list(TABLES)
        limit = opts["limit"]

        if limit < 0:
            self.stderr.write("Limit cannot be negative.")
            return

        unknown = [t for t in chosen if t not in TABLES]
        if unknown:
            self.stderr.write(
                f"Unknown table(s): {', '.join(unknown)}. "
                f"Choose from: {', '.join(TABLES)}"
            )
            return

        for key in chosen:
            title, make_qs, headers, build = TABLES[key]
            qs = make_qs()
            total = qs.count()
            rows = [
                [short(c) for c in build(obj)]
                for obj in (qs[:limit] if limit else qs)
            ]

            self.stdout.write(
                self.style.MIGRATE_HEADING(
                    f"\n{title} ({total} total, showing {len(rows)})"
                )
            )

            if not rows:
                self.stdout.write("  (empty)")
                continue

            widths = [
                max(len(h), *(len(r[i]) for r in rows))
                for i, h in enumerate(headers)
            ]

            line = "  ".join("-" * w for w in widths)

            self.stdout.write(
                "  ".join(
                    h.upper().ljust(w)
                    for h, w in zip(headers, widths)
                )
            )
            self.stdout.write(line)

            for row in rows:
                self.stdout.write(
                    "  ".join(
                        cell.ljust(width)
                        for cell, width in zip(row, widths)
                    )
                )