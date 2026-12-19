from abc import ABC, abstractmethod


class ImageUploadError(Exception):
    pass


class ImageService(ABC):  # SubjectInterface (shared by the real services and the proxy)

    @abstractmethod
    def upload(self, file, user=None) -> str:
        """Upload ``file`` and return its public URL."""

    @abstractmethod
    def delete(self, url: str) -> None:
        pass
