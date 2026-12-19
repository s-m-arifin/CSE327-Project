from rest_framework import serializers

from accounts.serializers import PublicUserSerializer
from reports.summary import PriceSummaryService

from .models import Area, Category, Favourite, Place, PlacePhoto, Review


class AreaSerializer(serializers.ModelSerializer):
    parent_name = serializers.SerializerMethodField()
    display_name = serializers.CharField(read_only=True)

    class Meta:
        model = Area
        fields = ["id", "name", "city", "parent", "parent_name", "display_name"]

    def get_parent_name(self, obj):
        return obj.parent.name if obj.parent_id else None

    def validate_parent(self, parent):
        if parent is None:
            return parent
        if self.instance is not None:
            if parent.pk == self.instance.pk:
                raise serializers.ValidationError("An area cannot be its own parent.")
            if self.instance.children.exists():
                raise serializers.ValidationError("This area has child places, so it cannot become a child.")
        if parent.parent_id is not None:
            raise serializers.ValidationError("Choose a main area as the parent (one level only).")
        return parent


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "icon"]


class PhotoSerializer(serializers.ModelSerializer):
    user = PublicUserSerializer(read_only=True)

    class Meta:
        model = PlacePhoto
        fields = ["id", "image_url", "caption", "uploaded_at", "user", "place"]
        read_only_fields = ["image_url", "uploaded_at", "user"]


class ReviewSerializer(serializers.ModelSerializer):
    user = PublicUserSerializer(read_only=True)

    class Meta:
        model = Review
        fields = ["id", "rating", "comment", "created_at", "user", "place"]
        read_only_fields = ["created_at", "user"]

    def validate_rating(self, v):
        if not 1 <= v <= 5:
            raise serializers.ValidationError("Rating must be between 1 and 5.")
        return v

    def validate_place(self, place):
        if place.status != Place.Status.APPROVED:
            raise serializers.ValidationError("You can only review approved places.")
        if self.instance and self.instance.place_id != place.pk:
            raise serializers.ValidationError("Cannot move a review to another place.")
        return place

    def validate(self, data):
        req = self.context["request"]
        if self.instance is None and Review.objects.filter(user=req.user, place=data["place"]).exists():
            raise serializers.ValidationError("You already reviewed this place - edit your review instead.")
        return data


class PlaceListSerializer(serializers.ModelSerializer):
    area = AreaSerializer(read_only=True)
    category = CategorySerializer(read_only=True)
    cover_photo = serializers.SerializerMethodField()
    price = serializers.SerializerMethodField()
    parent_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = Place
        fields = ["id", "name", "address", "area", "category", "status", "avg_rating", "review_count",
                  "cover_photo", "price", "created_at", "parent_id"]

    def get_cover_photo(self, obj):
        p = obj.photos.first()
        return p.image_url if p else None

    def get_price(self, obj):
        o = PriceSummaryService.summarize_place(obj)["overall"]
        return {"average": o["average"], "count": o["count"]}


class PlaceDetailSerializer(PlaceListSerializer):
    submitted_by = PublicUserSerializer(read_only=True)
    photos = PhotoSerializer(many=True, read_only=True)
    price_summary = serializers.SerializerMethodField()
    is_favourite = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    area_id = serializers.PrimaryKeyRelatedField(queryset=Area.objects.all(), source="area", write_only=True)
    category_id = serializers.PrimaryKeyRelatedField(queryset=Category.objects.all(), source="category",
                                                     write_only=True)
    parent_id = serializers.PrimaryKeyRelatedField(
        queryset=Place.objects.filter(parent__isnull=True, status="approved"), source="parent",
        write_only=True, required=False, allow_null=True
    )
    parent = serializers.SerializerMethodField()
    child_places = serializers.SerializerMethodField()

    class Meta(PlaceListSerializer.Meta):
        fields = PlaceListSerializer.Meta.fields + [
            "description", "submitted_by", "photos", "price_summary", "is_favourite", "can_edit",
            "area_id", "category_id", "parent_id", "parent", "child_places"]
        read_only_fields = ["status", "avg_rating", "review_count"]

    def validate(self, attrs):
        parent = attrs.get("parent", self.instance.parent if self.instance else None)
        if self.instance and parent and parent.pk == self.instance.pk:
            raise serializers.ValidationError({"parent_id": "A place cannot be its own parent."})
        if self.instance and parent and self.instance.child_places.exists():
            raise serializers.ValidationError({
                "parent_id": "This place already has child places. Move or remove them before making it a child."
            })
        return attrs

    def get_parent(self, obj):
        if not obj.parent_id:
            return None
        return {"id": obj.parent_id, "name": obj.parent.name}

    def get_child_places(self, obj):
        children = obj.child_places.filter(status=Place.Status.APPROVED).select_related("area", "category")
        return PlaceListSerializer(children, many=True, context=self.context).data

    def validate_name(self, v):
        v = v.strip()
        if len(v) < 2:
            raise serializers.ValidationError("Name is too short.")
        return v

    def get_price_summary(self, obj):
        return PriceSummaryService.summarize_place(obj)

    def _user(self):
        u = self.context["request"].user
        return u if u.is_authenticated else None

    def get_is_favourite(self, obj):
        u = self._user()
        return bool(u) and Favourite.objects.filter(user=u, place=obj).exists()

    def get_can_edit(self, obj):
        u = self._user()
        return bool(u) and (obj.submitted_by_id == u.pk or u.is_admin)


class FavouriteSerializer(serializers.ModelSerializer):
    place = PlaceListSerializer(read_only=True)

    class Meta:
        model = Favourite
        fields = ["id", "created_at", "place"]
