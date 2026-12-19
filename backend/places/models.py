from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class Area(models.Model):
    name = models.CharField(max_length=100)
    city = models.CharField(max_length=100, default="Dhaka")
    # Optional parent: a child place such as NSU sits under a main area such as Bashundhara.
    parent = models.ForeignKey("self", null=True, blank=True, on_delete=models.PROTECT, related_name="children")

    class Meta:
        ordering = ["name"]
        unique_together = ("name", "city")

    def __str__(self):
        return f"{self.name}, {self.city}"

    @property
    def display_name(self) -> str:
        """``Bashundhara › NSU`` for a child, plain ``Bashundhara`` for a main area."""
        return f"{self.parent.name} › {self.name}" if self.parent_id else self.name

    @staticmethod
    def in_tree_order(queryset):
        """Main areas A-Z, each followed by its children A-Z."""
        areas = list(queryset.select_related("parent"))
        return sorted(areas, key=lambda a: ((a.parent.name if a.parent_id else a.name), a.parent_id is not None, a.name))


class Category(models.Model):
    name = models.CharField(max_length=60, unique=True)
    icon = models.CharField(max_length=8, blank=True, default="📍")

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "categories"

    def __str__(self):
        return self.name


class Place(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending"
        APPROVED = "approved"
        REJECTED = "rejected"

    name = models.CharField(max_length=150)
    address = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    area = models.ForeignKey(Area, on_delete=models.PROTECT, related_name="places")
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="places")
    # A place may belong to one top-level parent place. Child places cannot have children.
    parent = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL,
                               related_name="child_places")
    submitted_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL,
                                     related_name="submitted_places")
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                    related_name="approved_places")
    # Denormalised values kept fresh by the RatingUpdater observer.
    avg_rating = models.FloatField(default=0)
    review_count = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.name


class Review(models.Model):
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    comment = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reviews")
    place = models.ForeignKey(Place, on_delete=models.CASCADE, related_name="reviews")

    class Meta:
        ordering = ["-created_at"]


class Favourite(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="favourites")
    place = models.ForeignKey(Place, on_delete=models.CASCADE, related_name="favourited_by")

    class Meta:
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=["user", "place"], name="unique_favourite")]


class PlacePhoto(models.Model):
    image_url = models.CharField(max_length=500)  # only the link is stored
    caption = models.CharField(max_length=200, blank=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="photos")
    place = models.ForeignKey(Place, on_delete=models.CASCADE, related_name="photos")

    class Meta:
        ordering = ["-uploaded_at"]
