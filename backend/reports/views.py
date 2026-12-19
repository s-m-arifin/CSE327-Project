
from django.db.models import Q
from django.db.models.functions import Coalesce
from rest_framework import mixins, viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.decorators import action

from core.permissions import IsAdminRole, IsOwnerOrAdminOrReadOnly
from core.patterns.observer.subject import publish

from .services.report_service import ReportService
from .models import FareReport, PricePoint, Route
from .serializers import FareReportSerializer, PricePointSerializer, RouteSerializer


class ReportViewMixin:
    """Creation is delegated to ReportService, which uses the Factory pattern."""

    kind = ""

    def create(self, request, *args, **kwargs):
        report = ReportService.create_report(
            request.user,
            self.kind,
            request.data,
        )
        return Response(self.get_serializer(report).data, status=201)

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]

        return [IsAuthenticated(), IsOwnerOrAdminOrReadOnly()]


class PriceReportViewSet(
    ReportViewMixin,
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    kind = "price"
    serializer_class = PricePointSerializer

    def get_queryset(self):
        qs = PricePoint.objects.select_related("user")
        place = self.request.query_params.get("place")

        return (
            qs.filter(place_id=place)
            if place
            else qs.filter(place__status="approved")
        )

    def perform_destroy(self, r):
        pid = r.place_id
        r.delete()
        publish("report.removed", place_id=pid)


class FareReportViewSet(
    ReportViewMixin,
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    kind = "fare"
    serializer_class = FareReportSerializer

    def get_permissions(self):
        if self.action in ("approve", "reject"):
            return [IsAuthenticated(), IsAdminRole()]

        return super().get_permissions()

    def get_queryset(self):
        qs = FareReport.objects.select_related(
            "user",
            "route__origin_area",
            "route__destination_area",
            "route__origin_place",
            "route__destination_place",
            "approved_by",
        )

        if getattr(self.request.user, "is_admin", False):
            status = self.request.query_params.get("status")
            if status:
                qs = qs.filter(status=status)
        else:
            qs = qs.filter(status=FareReport.Status.APPROVED)

        route = self.request.query_params.get("route")
        return qs.filter(route_id=route) if route else qs

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        report = self.get_object()
        report.status = FareReport.Status.APPROVED
        report.approved_by = request.user
        report.save(update_fields=["status", "approved_by"])

        publish("fare.reviewed", fare_report=report)

        return Response(self.get_serializer(report).data)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        report = self.get_object()
        report.status = FareReport.Status.REJECTED
        report.approved_by = None
        report.save(update_fields=["status", "approved_by"])

        publish("fare.reviewed", fare_report=report)

        return Response(self.get_serializer(report).data)

    def perform_destroy(self, r):
        rid = r.route_id
        r.delete()
        publish("report.removed", route_id=rid)


class RouteViewSet(viewsets.ModelViewSet):
    serializer_class = RouteSerializer

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]

        if self.action == "create":
            return [IsAuthenticated()]

        return [IsAdminRole()]

    def get_queryset(self):
        qs = Route.objects.select_related(
            "origin_area",
            "destination_area",
            "origin_place",
            "destination_place",
        )

        params = self.request.query_params

        origin_type = params.get("origin_type")
        if params.get("origin"):
            if origin_type == "area":
                qs = qs.filter(origin_area_id=params["origin"])
            elif origin_type == "place":
                qs = qs.filter(origin_place_id=params["origin"])
            else:
                qs = qs.filter(
                    Q(origin_area_id=params["origin"])
                    | Q(origin_place_id=params["origin"])
                )

        destination_type = params.get("destination_type")
        if params.get("destination"):
            if destination_type == "area":
                qs = qs.filter(destination_area_id=params["destination"])
            elif destination_type == "place":
                qs = qs.filter(destination_place_id=params["destination"])
            else:
                qs = qs.filter(
                    Q(destination_area_id=params["destination"])
                    | Q(destination_place_id=params["destination"])
                )

        if params.get("mode"):
            qs = qs.filter(transport_mode=params["mode"])

        # Place-based routes first use Place names.
        # Legacy routes fall back to their Area names.
        return qs.order_by(
            Coalesce("origin_place__name", "origin_area__name"),
            Coalesce("destination_place__name", "destination_area__name"),
            "transport_mode",
        )
