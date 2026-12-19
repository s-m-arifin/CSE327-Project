from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.patterns.observer.subject import publish
from core.permissions import IsAdminRole

from .services.flag_service import FlagTargetService
from .models import ContentFlag
from .serializers import FlagAdminSerializer, FlagCreateSerializer


class FlagViewSet(mixins.CreateModelMixin, mixins.ListModelMixin, viewsets.GenericViewSet):
    """POST: any registered user flags content. GET/resolve: admins only."""

    def get_permissions(self):
        return [IsAuthenticated()] if self.action == "create" else [IsAdminRole()]

    def get_serializer_class(self):
        return FlagCreateSerializer if self.action == "create" else FlagAdminSerializer

    def get_queryset(self):
        qs = ContentFlag.objects.select_related("reporter")
        status = self.request.query_params.get("status", "open")
        return qs if status == "all" else qs.filter(status=status)

    def perform_create(self, serializer):
        flag = serializer.save(reporter=self.request.user)
        publish("flag.raised", flag=flag, actor_id=self.request.user.pk)

    @action(detail=True, methods=["post"])
    def resolve(self, request, pk=None):
        flag = get_object_or_404(ContentFlag, pk=pk)
        decision = request.data.get("action")
        if decision not in ("remove", "dismiss"):
            return Response({"detail": "action must be 'remove' or 'dismiss'."}, status=400)
        target = FlagTargetService.get_target(flag.target_type, flag.target_id)
        obj = target.get()
        if decision == "remove" and obj is not None:
            target.remove(obj)
        new_status = ContentFlag.Status.REMOVED if decision == "remove" else ContentFlag.Status.DISMISSED
        # Resolve every open flag on the same content at once.
        same = ContentFlag.objects.filter(target_type=flag.target_type, target_id=flag.target_id, status="open")
        resolved = list(same)
        same.update(status=new_status, resolved_by=request.user, resolved_at=timezone.now())
        for f in resolved:
            f.status = new_status
            publish("flag.resolved", flag=f)
        return Response({"ok": True, "status": new_status})
