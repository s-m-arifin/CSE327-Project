from rest_framework import serializers

from accounts.serializers import PublicUserSerializer

from .services.flag_service import FlagTargetService
from .models import ContentFlag


class FlagCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContentFlag
        fields = ["id", "target_type", "target_id", "reason"]

    def validate_reason(self, v):
        v = v.strip()
        if len(v) < 3:
            raise serializers.ValidationError("Please give a short reason.")
        return v

    def validate(self, data):
        target = FlagTargetService.get_target(data["target_type"], data["target_id"])
        if not target.exists():
            raise serializers.ValidationError("That content no longer exists.")
        user = self.context["request"].user
        if ContentFlag.objects.filter(reporter=user, status="open", target_type=data["target_type"],
                                      target_id=data["target_id"]).exists():
            raise serializers.ValidationError("You already flagged this content.")
        return data


class FlagAdminSerializer(serializers.ModelSerializer):
    reporter = PublicUserSerializer(read_only=True)
    target_description = serializers.SerializerMethodField()
    target_link = serializers.SerializerMethodField()

    class Meta:
        model = ContentFlag
        fields = ["id", "target_type", "target_id", "reason", "status", "created_at", "reporter",
                  "resolved_at", "target_description", "target_link"]

    def _target(self, flag):
        t = FlagTargetService.get_target(flag.target_type, flag.target_id)
        return t, t.get()

    def get_target_description(self, flag):
        t, obj = self._target(flag)
        return t.describe(obj) if obj else "(content already removed)"

    def get_target_link(self, flag):
        t, obj = self._target(flag)
        return t.link(obj) if obj else None
