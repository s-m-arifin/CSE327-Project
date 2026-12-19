
from rest_framework import serializers

from accounts.serializers import PublicUserSerializer
from places.models import Area, Place
from places.serializers import AreaSerializer, PlaceListSerializer

from .models import FareReport, PricePoint, Route
from .summary import PriceSummaryService


class PricePointSerializer(serializers.ModelSerializer):
    user = PublicUserSerializer(read_only=True)

    class Meta:
        model = PricePoint
        fields = ["id", "item_name", "amount", "reported_at", "user", "place"]


class RouteSerializer(serializers.ModelSerializer):
    # Read-only endpoint details.
    origin_area = AreaSerializer(read_only=True)
    destination_area = AreaSerializer(read_only=True)
    origin_place = PlaceListSerializer(read_only=True)
    destination_place = PlaceListSerializer(read_only=True)

    # Write-only endpoint selectors.
    origin_type = serializers.ChoiceField(
        choices=["area", "place"],
        write_only=True,
        required=False,
    )
    destination_type = serializers.ChoiceField(
        choices=["area", "place"],
        write_only=True,
        required=False,
    )
    origin_id = serializers.IntegerField(write_only=True, required=False)
    destination_id = serializers.IntegerField(write_only=True, required=False)

    transport_label = serializers.CharField(
        source="get_transport_mode_display",
        read_only=True,
    )
    summary = serializers.SerializerMethodField()

    class Meta:
        model = Route
        fields = [
            "id",
            "transport_mode",
            "transport_label",
            "origin_area",
            "destination_area",
            "origin_place",
            "destination_place",
            "origin_type",
            "destination_type",
            "origin_id",
            "destination_id",
            "summary",
        ]

    def get_summary(self, obj):
        return PriceSummaryService.summarize_route(obj)

    def _current_endpoint(self, instance, side):
        area = getattr(instance, f"{side}_area", None)
        place = getattr(instance, f"{side}_place", None)

        if area:
            return "area", area.pk

        if place:
            return "place", place.pk

        return None, None

    def _resolve_endpoint(self, endpoint_type, endpoint_id, field):
        if endpoint_type == "area":
            try:
                area = Area.objects.get(pk=endpoint_id)
            except Area.DoesNotExist:
                raise serializers.ValidationError({
                    field: "Area not found."
                })

            return area, None

        if endpoint_type == "place":
            try:
                place = Place.objects.get(
                    pk=endpoint_id,
                    status=Place.Status.APPROVED,
                )
            except Place.DoesNotExist:
                raise serializers.ValidationError({
                    field: "Choose a valid approved place."
                })

            return None, place

        raise serializers.ValidationError({
            f"{field}_type": "Choose either area or place."
        })

    def validate(self, data):
        endpoints = {}

        for side in ("origin", "destination"):
            endpoint_type = data.get(f"{side}_type")
            endpoint_id = data.get(f"{side}_id")

            if self.instance:
                current_type, current_id = self._current_endpoint(
                    self.instance,
                    side,
                )

                if endpoint_type is None:
                    endpoint_type = current_type

                if endpoint_id is None:
                    endpoint_id = current_id

            if endpoint_type is None or endpoint_id is None:
                raise serializers.ValidationError({
                    side: "Both endpoint type and ID are required."
                })

            endpoints[side] = self._resolve_endpoint(
                endpoint_type,
                endpoint_id,
                side,
            )

        origin_type = data.get(
            "origin_type",
            self._current_endpoint(self.instance, "origin")[0]
            if self.instance else None,
        )
        destination_type = data.get(
            "destination_type",
            self._current_endpoint(self.instance, "destination")[0]
            if self.instance else None,
        )

        origin_id = data.get(
            "origin_id",
            self._current_endpoint(self.instance, "origin")[1]
            if self.instance else None,
        )
        destination_id = data.get(
            "destination_id",
            self._current_endpoint(self.instance, "destination")[1]
            if self.instance else None,
        )

        if (
            origin_type == destination_type
            and origin_id == destination_id
        ):
            raise serializers.ValidationError(
                "Origin and destination must be different."
            )

        origin_area, origin_place = endpoints["origin"]
        destination_area, destination_place = endpoints["destination"]

        transport_mode = data.get(
            "transport_mode",
            self.instance.transport_mode if self.instance else None,
        )

        duplicate = Route.objects.filter(
            origin_area=origin_area,
            origin_place=origin_place,
            destination_area=destination_area,
            destination_place=destination_place,
            transport_mode=transport_mode,
        )

        if self.instance:
            duplicate = duplicate.exclude(pk=self.instance.pk)

        if duplicate.exists():
            raise serializers.ValidationError(
                "This route already exists."
            )

        data["_origin_area"] = origin_area
        data["_origin_place"] = origin_place
        data["_destination_area"] = destination_area
        data["_destination_place"] = destination_place

        return data

    def create(self, validated_data):
        origin_area = validated_data.pop("_origin_area")
        origin_place = validated_data.pop("_origin_place")
        destination_area = validated_data.pop("_destination_area")
        destination_place = validated_data.pop("_destination_place")

        validated_data.pop("origin_type", None)
        validated_data.pop("destination_type", None)
        validated_data.pop("origin_id", None)
        validated_data.pop("destination_id", None)

        return Route.objects.create(
            origin_area=origin_area,
            origin_place=origin_place,
            destination_area=destination_area,
            destination_place=destination_place,
            transport_mode=validated_data["transport_mode"],
            created_by=self.context["request"].user,
        )

    def update(self, instance, validated_data):
        instance.origin_area = validated_data.pop("_origin_area")
        instance.origin_place = validated_data.pop("_origin_place")
        instance.destination_area = validated_data.pop(
            "_destination_area"
        )
        instance.destination_place = validated_data.pop(
            "_destination_place"
        )

        validated_data.pop("origin_type", None)
        validated_data.pop("destination_type", None)
        validated_data.pop("origin_id", None)
        validated_data.pop("destination_id", None)

        if "transport_mode" in validated_data:
            instance.transport_mode = validated_data["transport_mode"]

        instance.save()
        return instance


class FareReportSerializer(serializers.ModelSerializer):
    user = PublicUserSerializer(read_only=True)
    route = RouteSerializer(read_only=True)

    class Meta:
        model = FareReport
        fields = ["id", "amount", "reported_at", "user", "route", "status"]
