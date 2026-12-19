from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import Notification, User


@admin.register(User)
class SeekUserAdmin(UserAdmin):
    list_display = ("email", "name", "role", "is_active")
    ordering = ("email",)
    fieldsets = ((None, {"fields": ("email", "name", "role", "password", "is_active", "is_staff", "is_superuser")}),)
    add_fieldsets = ((None, {"fields": ("email", "name", "role", "password1", "password2")}),)


admin.site.register(Notification)
