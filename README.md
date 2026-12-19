# SeekDest: A Community-Driven Platform for Local Price Transparency and Place Discovery

**North South University** · Department of Electrical and Computer Engineering

## 📋 Project Information

| | |
|---|---|
| **Project title** | SeekDest: A Community-Driven Platform for Local Price Transparency and Place Discovery |
| **Course** | CSE327: Software Engineering |
| **Section** | 06 |
| **Group number** | 6 |
| **Faculty** | AKM Iqtidar Newaz (IqN) |
| **University** | North South University |
| **Department** | Electrical and Computer Engineering |
| **Semester / submission** | Final project, December 2026 |
| **GitHub repository** | https://github.com/s-m-arifin/CSE327-Project |

## 👥 Group Members (Group 6)

| # | Member name | Student ID |
|---|---|---|
| 1 | Md. Farhan Sadiq Fahim | 2322611042 |
| 2 | Sharif Mohmmed Arifin | 2322154042 |
| 3 | Alfi Amin | 2311189042 |

---

## 📖 About the Project

SeekDest helps people in an unfamiliar part of Bangladesh find out **what locals actually pay**:
prices at tong shops, restaurants and parks, and fares for rickshaw / CNG / Leguna / bus routes.
Registered users contribute places, price reports, fare reports, reviews and photos. The system turns
them into summaries (average, min, max, report count, latest date), and admins moderate content.

**Stack:** React (Vite) · Django · Django REST Framework · PostgreSQL (SQLite for zero-setup dev) · JWT auth

---

## 📱 Run it on a phone

| Option | How |
|---|---|
| **1. Demo link (fastest)** | Open the shared demo link on your phone. It runs fully in the browser (no server), data stays on that phone. Built from `frontend/dist-demo/index.html`. |
| **2. Same Wi-Fi as your laptop** | Run backend + frontend (below), then open `http://<your-laptop-IP>:5173` on the phone. Find the IP with `ipconfig` (Windows) or `ip addr` / `ifconfig` (Mac/Linux). |
| **3. Single file** | Copy `frontend/dist-demo/index.html` to the phone and open it in Chrome / Safari, or drop it on any static host (GitHub Pages, Netlify Drop). |

Demo accounts: `user@seekdest.app` / `user1234` · `admin@seekdest.app` / `admin123`

---

## Run locally (full stack)

```bash
# 1. Backend  (http://localhost:8000)
cd backend
python -m venv ../.venv && source ../.venv/bin/activate     # Windows: ..\.venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py seed            # demo data from /seed/seed.json
python manage.py runserver 0.0.0.0:8000

# 2. Frontend (http://localhost:5173) – new terminal
cd frontend
npm install
npm run dev                      # proxies /api to Django; reachable on your LAN too
```

**PostgreSQL:** set `DATABASE_URL=postgres://user:pass@localhost:5432/seekdest` before `migrate`.
**Photos:** set `IMGBB_API_KEY` to upload to imgbb.com; otherwise photos go to `backend/media/`.
**Tests:** `cd backend && python manage.py test` (23 tests: one group per pattern plus API-rule tests).
**Rebuild the phone demo:** `cd frontend && npm run build:demo` → `dist-demo/index.html`.

---

## Design patterns (all 6; full walkthrough in `HOW_EVERYTHING_WORKS.md`)

Each pattern follows the lecture slides and the ReturnIt project layout: `<app>/patterns/<pattern>/`,
plus a small service class where the app needs an entry point.

| Pattern | Where (backend) | What it does in SeekDest |
|---|---|---|
| **Singleton** | `core/patterns/observer/subject.py` → `EventSubject`; `core/patterns/singleton/image_hosting.py` → `ExternalImageHostingService`; `reports/patterns/factory/registry.py` and `moderation/patterns/factory/registry.py` → the two factory registries | The Logger recipe from the slides, written inside each class: private constructor (`Cls()` is refused), private static `_instance`, public static getter `Cls.get_instance()`, lazy creation and a mutex (thread safe). |
| **Factory** | `reports/patterns/factory/` (`products.py`, `creators.py`, `registry.py`) + `reports/services/report_service.py`; `moderation/patterns/factory/` + `moderation/services/flag_service.py` | Slide structure: Product (the object being made, here `PriceReportProduct` / `FareReportProduct`, which hold the data and `save()` themselves), Creator with an abstract `factory_method()` and `create_report()` that calls it (slide: `CreateShip()`), Concrete Creators, and a Singleton registry (`register_factory()`, `get_factory()` returns `None` if missing). Creators are registered in `AppConfig.ready()`. The service classes are the client, like `PizzaStore` in the slides. |
| **Observer** | `core/patterns/observer/` + `<app>/patterns/observer/observers.py` | Observers implement `notify(event)`; `EventSubject` has `register_observer` / `unregister_observer` / `notify_observers`. Observers: `RatingObserver`, `SummaryCacheObserver`, `AdminNotificationObserver`, `ContributorNotificationObserver`. |
| **Proxy** | `core/patterns/proxy/` (`image_service.py`, `local_image_service.py`, `image_proxy.py`); client in `core/images.py` | `ImageServiceProxy` has the same `ImageService` interface as the real services. It checks login, type and size, creates the real service lazily on the first upload, and falls back to local storage if imgbb is missing or fails. |
| **Decorator** | `reports/patterns/decorator/` (`components.py`, `decorators.py`); used by `reports/summary.py` | `BasicSummary` (avg/min/max/count/latest) wrapped by `FreshnessDecorator` (stale warning), `ConfidenceDecorator` (low/medium/high) and `CurrencyDecorator` (৳ strings). Each layer delegates, then adds data. |
| **Strategy** | `places/patterns/strategy/` (`strategies.py`, `registry.py`, `context.py`) + `places/services/search_service.py` | `SortStrategy` family (newest, top rated, cheapest, most expensive, most reports, A–Z). `PlaceSearch` (the context) holds one and can swap it; `?sort=` picks it through `SortStrategyRegistry`, no `if` chain. |

The React client uses the same ideas: `ApiClient` is a **Singleton**; its transport is a **Strategy**
(`HttpTransport` for Django, `LocalTransport` for the offline demo); `CachingTransportProxy` is a **Proxy**
that caches reference data; components subscribe to auth changes and toasts (**Observer**).
`LocalTransport` mirrors the backend's Factory, Decorator, Observer and Strategy code so the demo behaves the same.

---

## Features → requirements

- **Users:** register / login (JWT), logout, edit profile, hashed passwords (PBKDF2), roles enforced on the server.
- **Places:** add (pending until approved), edit / delete own, details with photos, rating, reviews and price summary.
- **Search:** by name, filter by category, area and average price range, sortable (newest, top rated, cheapest, most expensive, most reports, A–Z); "nothing found" message.
- **Prices & fares:** price reports per item; fare reports per origin/destination/mode; route auto-added; summaries with avg/min/max/count/latest date; every report shows its date.
- **Reviews:** 1–5 stars + comment, edit / delete own, one review per user per place, average rating.
- **Favourites:** add / remove / list, unique per user and place.
- **Photos:** upload / remove own, through the image proxy (type and size checked on the server).
- **Moderation:** flag a place, review, price, fare or photo with a reason; admin approves / rejects places, removes or dismisses flagged content, manages users, areas, categories and routes.
- **Privacy:** other users only ever see display names, never emails.
- **Non-functional:** pagination, server-side validation (positive amounts, rating 1–5), unique constraints, CSRF-safe token auth, ORM (no raw SQL), mobile-first UI.

## Project structure

```
backend/
  core/        patterns/ (singleton, observer, proxy), images.py, permissions, seed command, tests
  accounts/    User, Notification, auth views, notifier observers
  places/      Area, Category, Place, Review, Favourite, PlacePhoto, patterns/strategy (search sorting)
  reports/     Route, PricePoint, FareReport, patterns/factory, patterns/decorator, summary service
  moderation/  ContentFlag, patterns/factory (flag targets), flag views
frontend/
  src/api/     ApiClient (singleton), transports (strategy), caching proxy, LocalTransport (demo backend)
  src/pages/   Explore, PlaceDetail, Fares, PlaceForm, Saved, Me, Admin, Auth
seed/seed.json demo data shared by the backend seed command and the phone demo
```

---

## ⚠️ Before deploying to a real server

The defaults in `backend/seekdest/settings.py` are for development. For a public deployment, set these through environment variables and use HTTPS:

- `DJANGO_SECRET_KEY` (a long random value), `DJANGO_DEBUG=0`, and `DJANGO_ALLOWED_HOSTS` (your domain)
- In `settings.py`, restrict CORS to your front-end domain instead of `CORS_ALLOW_ALL_ORIGINS = True`
- Serve the site over HTTPS (normally provided by the hosting platform)

## 📚 More documentation

- `HOW_EVERYTHING_WORKS.md`: step-by-step walkthrough of the code and the six design patterns
- The CSE327 project report and proposal (system design: use case, ER, class and sequence diagrams) are submitted separately

## 🎓 Course Information

Developed by Group 6 (Section 06) for **CSE327 Software Engineering**, Department of Electrical and Computer Engineering, North South University, under the supervision of **AKM Iqtidar Newaz (IqN)**.
