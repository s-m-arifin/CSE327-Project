from django.contrib import admin

from .models import FareReport, PricePoint, Route

admin.site.register([FareReport, PricePoint, Route])
