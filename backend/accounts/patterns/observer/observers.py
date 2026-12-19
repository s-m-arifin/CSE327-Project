from accounts.models import Notification, User
from core.patterns.observer.observers import Event, EventObserver


class AdminNotificationObserver(EventObserver):  # ConcreteObserver
    """Tells every admin when something needs moderation."""

    events = ("place.submitted", "flag.raised", "fare.submitted")

    def notify(self, event: Event):
        if event.name == "place.submitted":
            place = event.payload["place"]
            msg, link = f"New place awaiting approval: {place.name}", "/admin"
        elif event.name == "flag.raised":
            flag = event.payload["flag"]
            msg, link = f"New flag on a {flag.target_type}: {flag.reason[:80]}", "/admin"
        else:
            report = event.payload["fare_report"]
            msg = f"New fare report awaiting approval: {report.amount}"
            link = "/admin"
        admins = User.objects.filter(role=User.Role.ADMIN).exclude(pk=event.payload.get("actor_id"))
        Notification.objects.bulk_create([Notification(user=a, message=msg, link=link) for a in admins])


class ContributorNotificationObserver(EventObserver):  # ConcreteObserver
    """Tells a contributor when an admin acts on their content."""

    events = ("place.reviewed", "flag.resolved", "fare.reviewed")

    def notify(self, event: Event):
        if event.name == "place.reviewed":
            place = event.payload["place"]
            if place.submitted_by_id:
                Notification.objects.create(
                    user_id=place.submitted_by_id,
                    message=f'Your place "{place.name}" was {place.status}.',
                    link=f"/places/{place.pk}",
                )
        elif event.name == "flag.resolved":
            flag = event.payload["flag"]
            Notification.objects.create(
                user_id=flag.reporter_id,
                message=f"Your flag on a {flag.target_type} was {flag.status}. Thanks for helping!",
            )
        else:
            report = event.payload["fare_report"]
            Notification.objects.create(
                user_id=report.user_id,
                message=f"Your fare report of {report.amount} was {report.status}.",
                link="/fares",
            )
