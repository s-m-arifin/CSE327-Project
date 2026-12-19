from rest_framework.permissions import SAFE_METHODS, BasePermission


class IsAdminRole(BasePermission):
    message = "Only admins can do this."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_admin)


class IsOwnerOrAdminOrReadOnly(BasePermission):
    """Objects expose their owner as ``.user`` or ``.submitted_by``."""

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        owner = getattr(obj, "user", None) or getattr(obj, "submitted_by", None)
        return request.user.is_authenticated and (owner == request.user or request.user.is_admin)
