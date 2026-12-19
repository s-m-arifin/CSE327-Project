from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from accounts import views as acc
from moderation.views import FlagViewSet
from places import views as pl
from reports import views as rp

router = DefaultRouter()
router.register("areas", pl.AreaViewSet)
router.register("categories", pl.CategoryViewSet)
router.register("places", pl.PlaceViewSet, basename="place")
router.register("reviews", pl.ReviewViewSet)
router.register("favourites", pl.FavouriteViewSet, basename="favourite")
router.register("photos", pl.PhotoViewSet)
router.register("price-reports", rp.PriceReportViewSet, basename="price-report")
router.register("fare-reports", rp.FareReportViewSet, basename="fare-report")
router.register("routes", rp.RouteViewSet, basename="route")
router.register("flags", FlagViewSet, basename="flag")
router.register("notifications", acc.NotificationViewSet, basename="notification")
router.register("admin/users", acc.AdminUserViewSet, basename="admin-user")

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/auth/register/", acc.register),
    path("api/auth/login/", acc.login),
    path("api/auth/refresh/", TokenRefreshView.as_view()),
    path("api/auth/me/", acc.MeView.as_view()),
    path("api/meta/", pl.meta),
    path("api/", include(router.urls)),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
