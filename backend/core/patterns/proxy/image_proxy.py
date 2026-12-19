"""
PROXY PATTERN  (Lecture 13 - Internet connection and Image downloader)
======================================================================
=====================  ======================================================
Subject interface      ``ImageService``                (slide: ``Internet`` / ``Image``)
Real Subjects          ``ExternalImageHostingService`` (imgbb.com, a Singleton)
                       ``LocalImageStorageService``    (local ``media/`` folder)
Proxy                  ``ImageServiceProxy``           (slide: ``ProxyInternet`` / ``ProxyImage``)
Client                 ``core/images.py`` -> used by the photo views
=====================  ======================================================

The proxy has the same interface as the real services and sits in front of
them. Before a request reaches the real subject it:

* **checks access** (like ``ProxyInternet`` blocking banned sites): the user
  must be logged in, the file must be JPEG / PNG / WEBP / GIF and at most 5 MB;
* **creates the real service lazily** (like ``ProxyImage``): nothing is built
  until the first upload;
* **falls back** to local storage when no API key is set or imgbb fails.
"""
from django.conf import settings

from core.patterns.proxy.image_service import ImageService, ImageUploadError
from core.patterns.proxy.local_image_service import LocalImageStorageService
from core.patterns.singleton.image_hosting import ExternalImageHostingService

ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}


class ImageServiceProxy(ImageService):  # Proxy

    def __init__(self):
        self._real = None  # not created yet (lazy initialization)
        self._fallback = LocalImageStorageService()

    def _get_real(self) -> ImageService:
        if self._real is None:
            self._real = ExternalImageHostingService.get_instance() if settings.IMGBB_API_KEY else self._fallback
        return self._real

    def _check_access(self, file, user):
        if user is None or not user.is_authenticated:
            raise ImageUploadError("You must be logged in to upload photos.")
        if getattr(file, "content_type", None) not in ALLOWED_TYPES:
            raise ImageUploadError("Only JPEG, PNG, WEBP or GIF images are allowed.")
        if file.size > settings.MAX_IMAGE_BYTES:
            raise ImageUploadError("Image is larger than 5 MB.")

    def upload(self, file, user=None) -> str:
        self._check_access(file, user)
        real = self._get_real()
        try:
            return real.upload(file, user)
        except Exception:
            if real is self._fallback:
                raise
            file.seek(0)  # host failed -> keep the photo locally instead
            return self._fallback.upload(file, user)

    def delete(self, url: str) -> None:
        if url.startswith(settings.MEDIA_URL):
            self._fallback.delete(url)
        else:
            self._get_real().delete(url)
