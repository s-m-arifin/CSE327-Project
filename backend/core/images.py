"""
Client side of the **Proxy** pattern.

The photo views and the moderation code only call these two functions; they
never touch the real image services. Everything goes through
``ImageServiceProxy`` (see ``core/patterns/proxy/image_proxy.py``).
The database only keeps the returned link (``image_url``).
"""
from core.patterns.proxy.image_proxy import ImageServiceProxy
from core.patterns.proxy.image_service import ImageUploadError  # noqa: F401  (re-exported)

image_service = ImageServiceProxy()


def upload_image(file, user=None) -> str:
    """Validate ``file`` (through the proxy) and return its public URL."""
    return image_service.upload(file, user)


def delete_image(url: str) -> None:
    image_service.delete(url)
