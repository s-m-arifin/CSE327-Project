
from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models

from places.models import Area, Place


class Route(models.Model):
    class Mode(models.TextChoices):
        RICKSHAW = "rickshaw", "Rickshaw"
        CNG = "cng", "CNG"
        LEGUNA = "leguna", "Leguna"
        BUS = "bus", "Bus"
        RIDESHARE = "rideshare", "Ride-share (bike/car)"
        BOAT = "boat", "Boat"

    transport_mode = models.CharField(max_length=12, choices=Mode.choices)

    # Legacy Area references retained for existing routes.
    origin_area = models.ForeignKey(
        Area,
        on_delete=models.PROTECT,
        related_name="routes_from",
        null=True,
        blank=True,
    )
    destination_area = models.ForeignKey(
        Area,
        on_delete=models.PROTECT,
        related_name="routes_to",
        null=True,
        blank=True,
    )

    # New routes use Place references.
    origin_place = models.ForeignKey(
        Place,
        on_delete=models.PROTECT,
        related_name="fare_routes_from",
        null=True,
        blank=True,
    )
    destination_place = models.ForeignKey(
        Place,
        on_delete=models.PROTECT,
        related_name="fare_routes_to",
        null=True,
        blank=True,
    )

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["origin_area", "destination_area", "transport_mode"],
                name="unique_route",
            ),
            models.UniqueConstraint(
                fields=["origin_place", "destination_place", "transport_mode"],
                name="unique_place_route",
            ),
        ]

    def __str__(self):
        origin = self.origin_place or self.origin_area
        destination = self.destination_place or self.destination_area

        origin_name = origin.name if origin else "Unknown"
        destination_name = destination.name if destination else "Unknown"

        return (
            f"{origin_name} → {destination_name} "
            f"({self.get_transport_mode_display()})"
        )


class PricePoint(models.Model):
    item_name = models.CharField(max_length=120)
    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(0.01)],
    )
    reported_at = models.DateTimeField(auto_now_add=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="price_reports",
    )
    place = models.ForeignKey(
        Place,
        on_delete=models.CASCADE,
        related_name="price_points",
    )

    class Meta:
        ordering = ["-reported_at"]


class FareReport(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(0.01)],
    )
    reported_at = models.DateTimeField(auto_now_add=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="fare_reports",
    )
    route = models.ForeignKey(
        Route,
        on_delete=models.CASCADE,
        related_name="fare_reports",
    )
    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.APPROVED,
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="approved_fare_reports",
    )

    class Meta:
        ordering = ["-reported_at"]
