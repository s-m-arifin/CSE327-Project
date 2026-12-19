from django.contrib.auth import authenticate
from rest_framework import generics, mixins, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from core.permissions import IsAdminRole

from .models import Notification, User
from .serializers import (AdminUserSerializer, MeSerializer, NotificationSerializer,
                          RegisterSerializer, tokens_for)


@api_view(["POST"])
@permission_classes([AllowAny])
def register(request):
    s = RegisterSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    return Response(tokens_for(s.save()), status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([AllowAny])
def login(request):
    email = (request.data.get("email") or "").lower()
    user = authenticate(request, username=email, password=request.data.get("password") or "")
    if user is None:
        return Response({"detail": "Invalid email or password."}, status=400)
    return Response(tokens_for(user))


class MeView(generics.RetrieveUpdateAPIView):
    serializer_class = MeSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        return self.request.user


class NotificationViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        return Notification.objects.filter(user=self.request.user)[:50]

    @action(detail=False, methods=["post"])
    def read_all(self, request):
        Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({"ok": True})


class AdminUserViewSet(mixins.ListModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Admin: manage users (change role, activate / deactivate)."""

    queryset = User.objects.order_by("-created_at")
    serializer_class = AdminUserSerializer
    permission_classes = [IsAdminRole]
