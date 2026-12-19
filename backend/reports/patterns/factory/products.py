
from abc import ABC, abstractmethod
from decimal import Decimal, InvalidOperation

from django.db import transaction
from rest_framework.exceptions import ValidationError

from core.patterns.observer.subject import publish
from places.models import Area, Place
from reports.models import FareReport, PricePoint, Route


def _positive_amount(value) -> Decimal:
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, TypeError):
        raise ValidationError({"amount": "Enter a valid number."})

    if amount <= 0:
        raise ValidationError({"amount": "Amount must be positive."})

    if amount > Decimal("1000000"):
        raise ValidationError({"amount": "Amount is unrealistically large."})

    return amount


class ReportProduct(ABC):  # Product 
    """What the creator makes: it holds the data and knows how to validate and save itself."""

    def __init__(self, user, data):
        self.user = user
        self.data = data

    @abstractmethod
    def save(self):
        """Validate the data, save the report and return the saved model."""


class PriceReportProduct(ReportProduct):  # ConcreteProduct
    def save(self):
        user, data = self.user, self.data
        item = (data.get("item_name") or "").strip()

        if not item:
            raise ValidationError({"item_name": "Item name is required."})

        try:
            place = Place.objects.get(
                pk=data.get("place"),
                status=Place.Status.APPROVED,
            )
        except (Place.DoesNotExist, ValueError, TypeError):
            raise ValidationError({"place": "Place not found."})

        report = PricePoint.objects.create(
            item_name=item[:120],
            amount=_positive_amount(data.get("amount")),
            user=user,
            place=place,
        )

        publish(
            "report.created",
            kind="price",
            report=report,
            place_id=place.pk,
        )

        return report


class FareReportProduct(ReportProduct):  # ConcreteProduct 
    """Finds or creates an Area-based or Place-based route."""

    def _resolve_endpoint(self, endpoint_type, endpoint_id, field):
        # Explicit Area endpoint.
        if endpoint_type == "area":
            try:
                area = Area.objects.get(pk=endpoint_id)
            except (Area.DoesNotExist, ValueError, TypeError):
                raise ValidationError({
                    field: "Choose a valid area."
                })

            return {
                "area": area,
                "place": None,
                "type": "area",
                "id": area.pk,
            }

        # Explicit approved Place endpoint.
        if endpoint_type == "place":
            try:
                place = Place.objects.get(
                    pk=endpoint_id,
                    status=Place.Status.APPROVED,
                )
            except (Place.DoesNotExist, ValueError, TypeError):
                raise ValidationError({
                    field: "Choose a valid approved place."
                })

            return {
                "area": None,
                "place": place,
                "type": "place",
                "id": place.pk,
            }

        # Legacy requests without endpoint types.
        if endpoint_type is None:
            try:
                area = Area.objects.get(pk=endpoint_id)
                return {
                    "area": area,
                    "place": None,
                    "type": "area",
                    "id": area.pk,
                }
            except (Area.DoesNotExist, ValueError, TypeError):
                pass

            try:
                place = Place.objects.get(
                    pk=endpoint_id,
                    status=Place.Status.APPROVED,
                )
                return {
                    "area": None,
                    "place": place,
                    "type": "place",
                    "id": place.pk,
                }
            except (Place.DoesNotExist, ValueError, TypeError):
                pass

        raise ValidationError({
            f"{field}_type": "Choose either area or place."
        })

    def save(self):
        user, data = self.user, self.data
        mode = data.get("transport_mode")

        if mode not in Route.Mode.values:
            raise ValidationError({
                "transport_mode": "Choose a valid transport mode."
            })

        origin = self._resolve_endpoint(
            data.get("origin_type"),
            data.get("origin"),
            "origin",
        )

        destination = self._resolve_endpoint(
            data.get("destination_type"),
            data.get("destination"),
            "destination",
        )

        if (
            origin["type"] == destination["type"]
            and origin["id"] == destination["id"]
        ):
            raise ValidationError({
                "destination": "Origin and destination must be different."
            })

        amount = _positive_amount(data.get("amount"))

        route_fields = {
            "origin_area": origin["area"],
            "origin_place": origin["place"],
            "destination_area": destination["area"],
            "destination_place": destination["place"],
            "transport_mode": mode,
        }

        with transaction.atomic():
            route, created = Route.objects.get_or_create(
                **route_fields,
                defaults={"created_by": user},
            )

            is_admin = user.is_admin

            report = FareReport.objects.create(
                amount=amount,
                user=user,
                route=route,
                status=(
                    FareReport.Status.APPROVED
                    if is_admin
                    else FareReport.Status.PENDING
                ),
                approved_by=user if is_admin else None,
            )

        publish(
            "report.created",
            kind="fare",
            report=report,
            route_id=route.pk,
            route_created=created,
        )

        if not is_admin:
            publish(
                "fare.submitted",
                fare_report=report,
                actor_id=user.pk,
            )

        return report
