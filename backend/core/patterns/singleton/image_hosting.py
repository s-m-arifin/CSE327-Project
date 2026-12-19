import base64
import threading

from django.conf import settings

from core.patterns.proxy.image_service import ImageService


class ExternalImageHostingService(ImageService):  # Singleton + RealSubject of the Proxy
    """One shared HTTP session + API key for imgbb.com for the whole process.

    Singleton recipe from the slides (Logger example, thread-safe version):
    private constructor, private static instance, public static getter
    ``get_instance()``, lazy loading and a mutex.
    """

    ENDPOINT = "https://api.imgbb.com/1/upload"

    _instance = None                  # private static instance
    _lock = threading.Lock()          # mutex (thread-safe version of the slides)

    def __new__(cls, *args, **kwargs):  # private constructor
        raise RuntimeError("ExternalImageHostingService is a Singleton - use .get_instance()")

    @classmethod
    def get_instance(cls):              # public static getter (slide: getLogger())
        with cls._lock:
            if cls._instance is None:   # lazy loading
                import requests  # imported lazily; heavy-ish dependency

                cls._instance = object.__new__(cls)
                cls._instance._session = requests.Session()
                cls._instance._api_key = settings.IMGBB_API_KEY
            return cls._instance

    def upload(self, file, user=None) -> str:
        data = base64.b64encode(file.read()).decode()
        resp = self._session.post(self.ENDPOINT, data={"key": self._api_key, "image": data}, timeout=20)
        resp.raise_for_status()
        return resp.json()["data"]["url"]

    def delete(self, url: str) -> None:
        # imgbb's free API has no delete endpoint; the link is simply dropped.
        return None
