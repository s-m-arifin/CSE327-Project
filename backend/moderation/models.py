from django.conf import settings
from django.db import models


class ContentFlag(models.Model):
    class Target(models.TextChoices):
        PLACE = "place"
        REVIEW = "review"
        PRICE = "price"
        FARE = "fare"
        PHOTO = "photo"

    class Status(models.TextChoices):
        OPEN = "open"
        REMOVED = "removed"      # admin removed the content
        DISMISSED = "dismissed"  # admin kept the content

    target_type = models.CharField(max_length=10, choices=Target.choices)
    target_id = models.PositiveIntegerField()
    reason = models.CharField(max_length=300)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    created_at = models.DateTimeField(auto_now_add=True)
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="flags")
    resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                    related_name="resolved_flags")
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
