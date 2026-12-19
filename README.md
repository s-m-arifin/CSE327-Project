# SeekDest

**A Community-Driven Platform for Local Price Transparency and Place Discovery**

North South University · Department of Electrical and Computer Engineering

| | |
|---|---|
| **Course** | CSE327 Software Engineering |
| **Section** | 06 |
| **Group** | 6 |
| **Faculty** | AKM Iqtidar Newaz (IqN) |
| **Repository** | https://github.com/s-m-arifin/CSE327-Project |

## Group Members

| Name | Student ID |
|---|---|
| Md. Farhan Sadiq Fahim | 2322611042 |
| Sharif Mohmmed Arifin | 2322154042 |
| Alfi Amin | 2311189042 |

## About

SeekDest helps people in Bangladesh see what locals typically pay (meals, entry fees, rickshaw/CNG/Leguna/bus fares) and discover everyday places. Registered users add places, price and fare reports, reviews and photos. The system shows summaries (average, minimum, maximum, report count, latest date), and admins moderate content.

**Stack:** React (Vite), Django, Django REST Framework, PostgreSQL (SQLite for quick local setup), JWT authentication.

**Design patterns used:** Singleton, Factory Method, Observer, Proxy, Decorator, Strategy.

## Run Locally

```bash
# Backend (http://localhost:8000)
cd backend
python -m venv ../.venv
../.venv/Scripts/activate        # Windows (Mac/Linux: source ../.venv/bin/activate)
pip install -r requirements.txt
python manage.py migrate
python manage.py seed            # demo data
python manage.py runserver

# Frontend (http://localhost:5173), in a second terminal
cd frontend
npm install
npm run dev
```

**Demo accounts:** `user@seekdest.app` / `user1234` · `admin@seekdest.app` / `admin123`

**Tests:** `cd backend && python manage.py test` (23 tests)
