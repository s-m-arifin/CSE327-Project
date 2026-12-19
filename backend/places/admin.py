from django.contrib import admin

from .models import Area, Category, Favourite, Place, PlacePhoto, Review

admin.site.register([Area, Category, Favourite, PlacePhoto, Review])


@admin.register(Place)
class PlaceAdmin(admin.ModelAdmin):
    list_display = ("name", "area", "category", "status", "avg_rating")
    list_filter = ("status", "category", "area")
    search_fields = ("name",)
