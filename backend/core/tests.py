"""Unit tests: one group per design pattern (Singleton, Observer, Factory, Proxy, Decorator, Strategy) plus API rules."""
from datetime import timedelta

from django.utils import timezone
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from accounts.models import Notification, User
from core.images import ImageUploadError, delete_image, upload_image
from core.patterns.proxy.image_proxy import ImageServiceProxy
from core.patterns.observer.observers import Event, EventObserver
from core.patterns.observer.subject import EventSubject
from core.patterns.singleton.image_hosting import ExternalImageHostingService
from moderation.patterns.factory.products import ReviewTarget
from moderation.patterns.factory.registry import FlaggableTargetRegistry
from moderation.services.flag_service import FlagTargetService
from places.models import Area, Category, Place, Review
from reports.patterns.factory.registry import ReportFactoryRegistry
from reports.services.report_service import ReportService
from reports.models import FareReport, PricePoint, Route
from places.patterns.strategy.context import PlaceSearch
from places.services.search_service import PlaceSearchService
from places.patterns.strategy.strategies import CheapestFirst, TopRated
from reports.patterns.decorator.components import BasicSummary
from reports.patterns.decorator.decorators import (
    ConfidenceDecorator,
    CurrencyDecorator,
    FreshnessDecorator,
)
from reports.summary import PriceSummaryService


class Base(TestCase):
    def setUp(self):
        cache.clear()  # summaries are cached; keep tests independent of each other
        self.admin = User.objects.create_superuser("admin@t.io", "pw123456", name="Admin")
        self.u = User.objects.create_user("u@t.io", "pw123456", name="U")
        self.a1, self.a2 = Area.objects.create(name="Mirpur"), Area.objects.create(name="Farmgate")
        self.cat = Category.objects.create(name="Tong shop")
        self.place = Place.objects.create(name="Tea", address="x", area=self.a1, category=self.cat,
                                          submitted_by=self.u, status="approved")


class SingletonTests(TestCase):
    def test_event_subject_is_single_instance(self):
        self.assertIs(EventSubject.get_instance(), EventSubject.get_instance())

    def test_image_host_client_is_single_instance(self):
        self.assertIs(ExternalImageHostingService.get_instance(), ExternalImageHostingService.get_instance())

    def test_constructor_is_private(self):
        with self.assertRaises(RuntimeError):
            EventSubject()
        with self.assertRaises(RuntimeError):
            ExternalImageHostingService()

    def test_factory_registries_are_singletons(self):
        self.assertIs(ReportFactoryRegistry.get_instance(), ReportFactoryRegistry.get_instance())
        self.assertIs(FlaggableTargetRegistry.get_instance(), FlaggableTargetRegistry.get_instance())


class ObserverTests(Base):
    def test_custom_observer_receives_events(self):
        seen = []

        class Spy(EventObserver):
            events = ("demo.event",)

            def notify(self, event: Event):
                seen.append(event.payload["x"])

        spy = Spy()
        EventSubject.get_instance().register_observer(spy)
        EventSubject.get_instance().publish("demo.event", x=42)
        EventSubject.get_instance().unregister_observer(spy)
        self.assertEqual(seen, [42])

    def test_rating_updater_and_admin_notifier(self):
        c = APIClient()
        c.force_authenticate(self.u)
        c.post("/api/reviews/", {"place": self.place.pk, "rating": 4}, format="json")
        self.place.refresh_from_db()
        self.assertEqual((self.place.avg_rating, self.place.review_count), (4.0, 1))
        c.post("/api/places/", {"name": "New", "address": "a", "area_id": self.a1.pk, "category_id": self.cat.pk},
               format="json")
        self.assertTrue(Notification.objects.filter(user=self.admin, message__contains="New").exists())


    def test_summary_cache_invalidated_by_observer(self):
        self.assertEqual(PriceSummaryService.summarize_place(self.place)["overall"]["count"], 0)
        ReportService.create_report(self.u, "price", {"place": self.place.pk, "item_name": "Cha", "amount": 10})
        self.assertEqual(PriceSummaryService.summarize_place(self.place)["overall"]["count"], 1)


class FactoryTests(Base):
    def test_price_report(self):
        r = ReportService.create_report(self.u, "price", {"place": self.place.pk, "item_name": "Cha", "amount": "12"})
        self.assertIsInstance(r, PricePoint)

    def test_fare_report_creates_missing_route(self):
        r = ReportService.create_report(self.u, "fare", {"origin": self.a1.pk, "destination": self.a2.pk,
                                                  "transport_mode": "bus", "amount": 30})
        self.assertIsInstance(r, FareReport)
        self.assertEqual(Route.objects.count(), 1)
        ReportService.create_report(self.u, "fare", {"origin": self.a1.pk, "destination": self.a2.pk,
                                              "transport_mode": "bus", "amount": 25})
        self.assertEqual(Route.objects.count(), 1)  # reused, not duplicated

    def test_rejects_bad_input(self):
        with self.assertRaises(ValidationError):
            ReportService.create_report(self.u, "price", {"place": self.place.pk, "item_name": "Cha", "amount": "-1"})
        with self.assertRaises(ValidationError):
            ReportService.create_report(self.u, "rent", {})

    def test_flag_target_factory(self):
        review = Review.objects.create(place=self.place, user=self.u, rating=2)
        t = FlagTargetService.get_target("review", review.pk)
        self.assertIsInstance(t, ReviewTarget)
        t.remove(t.get())
        self.assertFalse(Review.objects.exists())


class FactoryRegistryTests(Base):
    def test_registry_returns_creator_or_none(self):
        registry = ReportFactoryRegistry.get_instance()
        self.assertIsNotNone(registry.get_factory("price"))
        self.assertIsNotNone(registry.get_factory("fare"))
        self.assertIsNone(registry.get_factory("rent"))  # like nullptr in the slides
        self.assertIsNotNone(FlaggableTargetRegistry.get_instance().get_factory("review"))
        self.assertIsNone(FlaggableTargetRegistry.get_instance().get_factory("nope"))

    def test_creator_uses_factory_method(self):
        creator = ReportFactoryRegistry.get_instance().get_factory("price")
        product = creator.factory_method(self.u, {})
        self.assertEqual(type(product).__name__, "PriceReportProduct")
        self.assertIs(product.user, self.u)


class DecoratorTests(Base):
    def test_layers_add_fields(self):
        for amt in (10, 20, 30):
            PricePoint.objects.create(place=self.place, user=self.u, item_name="Cha", amount=amt)
        qs = PricePoint.objects.all()
        base = BasicSummary(qs).get_summary()
        self.assertEqual((base["average"], base["minimum"], base["maximum"], base["count"]), (20.0, 10.0, 30.0, 3))
        self.assertIsNotNone(base["latest_report"])
        self.assertNotIn("confidence", base)
        full = CurrencyDecorator(ConfidenceDecorator(FreshnessDecorator(BasicSummary(qs)))).get_summary()
        self.assertEqual(full["confidence"], "medium")
        self.assertFalse(full["is_stale"])
        self.assertEqual(full["display"]["average"], "৳20")

    def test_summary_service_returns_decorated_data(self):
        PricePoint.objects.create(place=self.place, user=self.u, item_name="Cha", amount=10)
        overall = PriceSummaryService.summarize_place(self.place)["overall"]
        self.assertEqual(overall["confidence"], "low")
        self.assertEqual(overall["display"]["average"], "৳10")


class StrategyTests(Base):
    def test_registry_and_ordering(self):
        cheap = Place.objects.create(name="Cheap", address="x", area=self.a1, category=self.cat, status="approved",
                                     avg_rating=2)
        PricePoint.objects.create(place=cheap, user=self.u, item_name="a", amount=5)
        PricePoint.objects.create(place=self.place, user=self.u, item_name="a", amount=50)
        self.place.avg_rating = 5
        self.place.save()
        qs = Place.objects.all()
        context = PlaceSearch(CheapestFirst())
        self.assertEqual(context.search(qs).first(), cheap)
        context.set_strategy(TopRated())  # swapped at run time
        self.assertEqual(context.search(qs).first(), self.place)
        # the service picks the strategy from ?sort=; unknown keys fall back to newest
        self.assertEqual(PlaceSearchService.search(qs, {"sort": "price_low"}).first(), cheap)
        newest = Place.objects.create(name="Newest", address="x", area=self.a1, category=self.cat, status="approved")
        # make the timestamp clearly the latest, so the test does not depend on the clock's resolution
        Place.objects.filter(pk=newest.pk).update(created_at=timezone.now() + timedelta(days=1))
        self.assertEqual(PlaceSearchService.search(qs, {"sort": "unknown"}).first(), newest)

    def test_choices_listed_for_the_ui(self):
        keys = [c["key"] for c in PlaceSearchService.sort_options()]
        self.assertEqual(keys, ["newest", "rating", "price_low", "price_high", "popular", "name"])


class ProxyTests(Base):
    def test_rejects_anonymous_and_bad_type(self):
        proxy = ImageServiceProxy()
        img = SimpleUploadedFile("a.png", b"\x89PNG....", content_type="image/png")
        with self.assertRaises(ImageUploadError):
            proxy.upload(img, None)
        txt = SimpleUploadedFile("a.txt", b"hello", content_type="text/plain")
        with self.assertRaises(ImageUploadError):
            proxy.upload(txt, self.u)

    def test_lazy_and_falls_back_to_local(self):
        proxy = ImageServiceProxy()
        self.assertIsNone(proxy._real)  # nothing created yet
        url = proxy.upload(SimpleUploadedFile("a.png", b"\x89PNG....", content_type="image/png"), self.u)
        self.assertTrue(url.startswith("/media/place_photos/"))
        proxy.delete(url)

    def test_client_helpers_go_through_the_proxy(self):
        url = upload_image(SimpleUploadedFile("a.png", b"\x89PNG....", content_type="image/png"), self.u)
        self.assertTrue(url.startswith("/media/place_photos/"))
        delete_image(url)


class ApiRulesTests(Base):
    def test_pending_place_hidden_and_admin_only_approve(self):
        c = APIClient()
        c.force_authenticate(self.u)
        pid = c.post("/api/places/", {"name": "Hidden", "address": "a", "area_id": self.a1.pk,
                                      "category_id": self.cat.pk}, format="json").data["id"]
        self.assertEqual(APIClient().get(f"/api/places/{pid}/").status_code, 404)
        self.assertEqual(c.post(f"/api/places/{pid}/approve/").status_code, 403)
        c.force_authenticate(self.admin)
        self.assertEqual(c.post(f"/api/places/{pid}/approve/").status_code, 200)
        self.assertEqual(APIClient().get(f"/api/places/{pid}/").status_code, 200)

    def test_favourite_not_saved_twice(self):
        c = APIClient()
        c.force_authenticate(self.u)
        c.post(f"/api/places/{self.place.pk}/favourite/")
        c.post(f"/api/places/{self.place.pk}/favourite/")
        self.assertEqual(self.u.favourites.count(), 1)

    def test_sort_endpoint_uses_strategy(self):
        cheap = Place.objects.create(name="Cheap", address="x", area=self.a1, category=self.cat, status="approved",
                                     avg_rating=2)
        PricePoint.objects.create(place=cheap, user=self.u, item_name="a", amount=5)
        PricePoint.objects.create(place=self.place, user=self.u, item_name="a", amount=50)
        self.place.avg_rating = 5
        self.place.save()
        c = APIClient()
        first = lambda sort: c.get(f"/api/places/?sort={sort}").data["results"][0]["id"]
        self.assertEqual(first("price_low"), cheap.pk)
        self.assertEqual(first("rating"), self.place.pk)
