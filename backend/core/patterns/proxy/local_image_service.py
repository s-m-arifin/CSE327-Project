import uuid

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage

from core.patterns.proxy.image_service import ImageService


class LocalImageStorageService(ImageService):  # RealSubject (fallback)
    """Saves photos in Django's default file storage (``MEDIA_ROOT``)."""

    def upload(self, file, user=None) -> str:
        ext = (getattr(file, "name", "") or "img.jpg").rsplit(".", 1)[-1].lower()
        name = default_storage.save(f"place_photos/{uuid.uuid4().hex}.{ext}", ContentFile(file.read()))
        return settings.MEDIA_URL + name

    def delete(self, url: str) -> None:
        if url.startswith(settings.MEDIA_URL):
            name = url[len(settings.MEDIA_URL):]
            if default_storage.exists(name):
                default_storage.delete(name)
