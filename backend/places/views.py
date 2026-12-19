
from django.db.models import ProtectedError, Q
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response

from core.images import ImageUploadError, delete_image, upload_image
from core.patterns.observer.subject import publish
from core.permissions import IsAdminRole, IsOwnerOrAdminOrReadOnly
from reports.models import Route

from .models import Area, Category, Favourite, Place, PlacePhoto, Review
from .services.search_service import PlaceSearchService
from .serializers import (
    AreaSerializer,
    CategorySerializer,
    FavouriteSerializer,
    PhotoSerializer,
    PlaceDetailSerializer,
    PlaceListSerializer,
    ReviewSerializer,
)


class ReadAnyWriteAdmin:
    def get_permissions(self):
        return [AllowAny()] if self.request.method == "GET" else [IsAdminRole()]

    def destroy(self, request, *args, **kwargs):
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response(
                {"detail": "It is still used by places or routes."},
                status=400,
            )


class AreaViewSet(ReadAnyWriteAdmin, viewsets.ModelViewSet):
    queryset = Area.objects.select_related("parent")
    serializer_class = AreaSerializer
    pagination_class = None


class CategoryViewSet(ReadAnyWriteAdmin, viewsets.ModelViewSet):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    pagination_class = None


@api_view(["GET"])
@permission_classes([AllowAny])
def meta(request):
    return Response({
        "areas": AreaSerializer(
            Area.in_tree_order(Area.objects.all()),
            many=True,
        ).data,

        "approved_places": list(
            Place.objects.filter(
                status=Place.Status.APPROVED
            )
            .order_by("name")
            .values("id", "name")
        ),

        "categories": CategorySerializer(
            Category.objects.all(),
            many=True,
        ).data,

        "transport_modes": [
            {"key": k, "label": l}
            for k, l in Route.Mode.choices
        ],

        "sort_options": PlaceSearchService.sort_options(),
    })


class PlaceViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticatedOrReadOnly, IsOwnerOrAdminOrReadOnly]

    def get_serializer_class(self):
        return (
            PlaceListSerializer
            if self.action == "list"
            else PlaceDetailSerializer
        )

    def get_queryset(self):
        u = self.request.user

        qs = (
            Place.objects
            .select_related("area", "category", "submitted_by")
            .prefetch_related("photos")
        )

        params = self.request.query_params

        if self.action == "list":
            if params.get("mine") and u.is_authenticated:
                return qs.filter(submitted_by=u).order_by("-created_at")

            if params.get("status") and u.is_authenticated and u.is_admin:
                return qs.filter(
                    status=params["status"]
                ).order_by("created_at")

            qs = qs.filter(status=Place.Status.APPROVED)
            return PlaceSearchService.search(qs, params)

        # Detail: approved for everyone, otherwise only owner/admin.
        if u.is_authenticated and u.is_admin:
            return qs

        visible = Q(status=Place.Status.APPROVED)

        if u.is_authenticated:
            visible |= Q(submitted_by=u)

        return qs.filter(visible)

    def perform_create(self, serializer):
        u = self.request.user

        if u.is_admin:
            serializer.save(
                submitted_by=u,
                status=Place.Status.APPROVED,
                approved_by=u,
            )
            return

        place = serializer.save(
            submitted_by=u,
            status=Place.Status.PENDING,
        )

        publish(
            "place.submitted",
            place=place,
            actor_id=u.pk,
        )

    def perform_update(self, serializer):
        place = serializer.save()

        if (
            not self.request.user.is_admin
            and place.status == Place.Status.REJECTED
        ):
            place.status = Place.Status.PENDING
            place.save(update_fields=["status"])

            publish(
                "place.submitted",
                place=place,
                actor_id=self.request.user.pk,
            )

    def perform_destroy(self, place):
        if self.request.user.is_admin:
            routes = Route.objects.filter(
                Q(origin_place=place) | Q(destination_place=place)
            )

            route_ids = list(
                routes.values_list("id", flat=True)
            )

            routes.delete()

            for route_id in route_ids:
                publish("report.removed", route_id=route_id)

        publish("report.removed", place_id=place.pk)
        place.delete()

    def _review(self, request, status_value):
        place = self.get_object()

        place.status = status_value
        place.approved_by = (
            request.user
            if status_value == Place.Status.APPROVED
            else None
        )

        place.save(update_fields=["status", "approved_by"])

        publish("place.reviewed", place=place)

        return Response(
            PlaceDetailSerializer(
                place,
                context={"request": request},
            ).data
        )

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[IsAdminRole],
    )
    def approve(self, request, pk=None):
        return self._review(request, Place.Status.APPROVED)

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[IsAdminRole],
    )
    def reject(self, request, pk=None):
        return self._review(request, Place.Status.REJECTED)

    @action(
        detail=True,
        methods=["post", "delete"],
        permission_classes=[IsAuthenticated],
    )
    def favourite(self, request, pk=None):
        place = self.get_object()

        if request.method == "DELETE":
            Favourite.objects.filter(
                user=request.user,
                place=place,
            ).delete()

            return Response({"is_favourite": False})

        Favourite.objects.get_or_create(
            user=request.user,
            place=place,
        )

        return Response(
            {"is_favourite": True},
            status=status.HTTP_201_CREATED,
        )

    @action(
        detail=True,
        methods=["get"],
        permission_classes=[AllowAny],
    )
    def reviews(self, request, pk=None):
        place = self.get_object()

        page = self.paginate_queryset(
            place.reviews.select_related("user")
        )

        return self.get_paginated_response(
            ReviewSerializer(page, many=True).data
        )


class ReviewViewSet(
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    queryset = Review.objects.select_related("user")
    serializer_class = ReviewSerializer
    permission_classes = [IsAuthenticated, IsOwnerOrAdminOrReadOnly]

    def perform_create(self, s):
        r = s.save(user=self.request.user)
        publish("review.changed", place_id=r.place_id)

    def perform_update(self, s):
        r = s.save()
        publish("review.changed", place_id=r.place_id)

    def perform_destroy(self, r):
        pid = r.place_id
        r.delete()
        publish("review.changed", place_id=pid)


class FavouriteViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = FavouriteSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return (
            Favourite.objects
            .filter(
                user=self.request.user,
                place__status=Place.Status.APPROVED,
            )
            .select_related("place__area", "place__category")
        )


class PhotoViewSet(
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    queryset = PlacePhoto.objects.all()
    serializer_class = PhotoSerializer
    permission_classes = [IsAuthenticated, IsOwnerOrAdminOrReadOnly]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def perform_create(self, serializer):
        file = self.request.FILES.get("image")

        if not file:
            raise ValidationError({
                "image": "Choose an image to upload."
            })

        place = serializer.validated_data["place"]

        if (
            place.status != Place.Status.APPROVED
            and place.submitted_by_id != self.request.user.pk
        ):
            raise PermissionDenied("Place is not approved yet.")

        try:
            url = upload_image(file, self.request.user)
        except ImageUploadError as e:
            raise ValidationError({"image": str(e)})

        serializer.save(
            user=self.request.user,
            image_url=url,
        )

    def perform_destroy(self, photo):
        delete_image(photo.image_url)
        photo.delete()

