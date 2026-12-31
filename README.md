# 📍 Pins

[![ja](https://img.shields.io/badge/lang-ja-red.svg)](README.ja.md)

Pins is a lightweight web app that pins delivery destinations on a map and visualizes delivery status in real-time.

## Features

- 🗺️ **Map-based Delivery Management**: Visualize delivery destinations using Google Maps
- 📍 **Geocoding Support**: Automatically get coordinates from address input (Google Maps Geocoding API)
- 📱 **Mobile-friendly**: Delivery staff can easily update status from smartphones
- 🚚 **Real-time Updates**: Track delivery status in real-time
- 📊 **Status Management**: 4-stage status flow: Pending → Delivering → Delivered → Completed
- 🗺️ **Navigation Integration**: Launch Google Maps navigation with one tap
- 📍 **Current Location**: Display current location on map using GPS

## Tech Stack

- **Frontend**: TypeScript, HTML, CSS, Google Maps JavaScript API
- **Backend**: Node.js, Express, TypeScript
- **Database**: PostgreSQL
- **Infrastructure**: Docker, nginx (Docker Compose for development)

## Quick Start (Development)

### Prerequisites

- Docker
- Docker Compose 2.24 or later

### Setup

```bash
# Clone repository
git clone https://github.com/tanabe-yudai/pins.git
cd pins

# Start development environment (the first start takes a few minutes for npm install)
docker compose up -d

# Seed sample data (optional)
docker compose exec api npm run seed
```

Access the application:

- Web UI: <http://localhost:3000>
- API: <http://localhost:3001>

Log in with a test account of the login server that comes with the development environment. The password of both is `password`.

| Email | Role |
| ----- | ---- |
| `owner@example.com` | Administrator |
| `staff@example.com` | Can log in after the administrator invites them on the members page (メンバー) |

The first login as `owner@example.com` shows the store key, only once. Write it down: another browser needs it.

To change settings, create `.env` with `cp .env.example .env`, and apply it with `docker compose up -d`.

- **Map**: While `VITE_GOOGLE_MAPS_API_KEY` is empty, the development server shows OpenStreetMap instead.
- **Login**: Set `OIDC_*` and `ADMIN_EMAILS` to use a real IdP such as Google. If an older `.env` still has them and you want the test accounts, remove those lines.
- **Test accounts**: Add more in [`dev/dex.yaml`](dev/dex.yaml), and apply them with `docker compose restart idp`.

To start over, or if containers of an older version are left, run the following. **It deletes the local database.**

```bash
docker compose down -v --remove-orphans
docker compose up -d
```

On Linux, Docker creates `api/node_modules` and `web/node_modules` as root. Change their owner with `sudo chown` before you run `npm install` without Docker.

## Running on Your Own Server

Use the prebuilt images with your own HTTPS reverse proxy and PostgreSQL. See [Prebuilt Images](#prebuilt-images).

## Usage

### Store Side (Register Deliveries)

1. Access the app in your browser
2. Go to "Map/Register" page and enter delivery information
3. Set address using one of three methods:
   - **Manual Entry**: Type address directly
   - **Map Click**: Click on map to auto-fill address
   - **Current Location**: Click "📍 Current Location" button
4. Enter amount, estimated delivery time, and notes
5. Click "Register" button

### Delivery Staff (Update Status)

1. Access `/delivery.html` on smartphone
2. View list of delivery orders
3. Use buttons for each order:
   - 🚚 Start Delivery: Change status to "Delivering"
   - ✅ Delivered: Change status to "Delivered"
   - 🍽️ Completed: Change status to "Completed"
   - 🗺️ Navigate: Open Google Maps navigation

### Recording Visits

The app can also keep a record of visits instead of deliveries. An administrator chooses the use case of the store (訪問記録) during the first setup or on the members page (メンバー). Each place can have any number of visits with a date, a person in charge and a note. Single visits can be corrected or deleted on the detail page. The list and the map show the number of visits and the date of the last one.

### Status Colors

- 🟠 Orange: Pending
- 🔵 Blue: Delivering
- 🟢 Green: Delivered
- ⚪ Gray: Completed

## API Endpoints

| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| GET | /api/health | Health check |
| POST | /api/geocode | Address to coordinates |
| GET | /api/orders | Get all orders |
| GET | /api/orders/:id | Get order details |
| POST | /api/orders | Create order |
| PUT | /api/orders/:id | Update order |
| PATCH | /api/orders/:id/status | Update status |
| DELETE | /api/orders/:id | Delete order |

## Environment Variables

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `VITE_GOOGLE_MAPS_API_KEY` | (empty) | Google Maps API Key. Without one, the development server shows OpenStreetMap |
| `VITE_SITE_TITLE` | Pins | Site title |
| `VITE_SITE_TITLE_ICON` | 📍 | Site icon |
| `DB_USER` | postgres | Database user |
| `DB_PASSWORD` | postgres | Database password |
| `DB_NAME` | pins | Database name |
| `TRUST_PROXY_HOPS` | 0 | Reverse proxies in front of the API. Needed to tell IP addresses apart for the rate limits |

### Prebuilt Images

Publishing a release makes GitHub Actions build `ghcr.io/tanabe-yudai/pins-api` and `ghcr.io/tanabe-yudai/pins-web`, tagged with the release tag. `pins-web` reads these variables at startup:

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `GOOGLE_MAPS_API_KEY` | (empty) | Google Maps API Key. `VITE_GOOGLE_MAPS_API_KEY` wins if it was given at build time |
| `API_UPSTREAM` | api:3001 | `host:port` of the API |
| `PLUGIN_SCRIPT` | (empty) | URL paths of web plugins, separated by commas |

`pins-api` reads these variables:

| Variable | Example | Description |
| -------- | ------- | ----------- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | db, 5432, pins, (secret), pins | The PostgreSQL database |
| `OIDC_ENABLED` | true | Must be `true`. Nobody can log in without it |
| `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | https://accounts.google.com | The IdP. See `.env.example` |
| `OIDC_CALLBACK_URL` | https://pins.example.com/api/auth/oidc/callback | Also register it at the IdP as a redirect URI |
| `FRONTEND_URL` | https://pins.example.com | The URL that users open |
| `ADMIN_EMAILS` | owner@example.com | Administrators, separated by commas |
| `TRUST_PROXY_HOPS` | 2 | Proxies in front of the API: your reverse proxy and `pins-web` |
| `PLUGIN_PATH` | (empty) | Modules with API plugins, separated by commas |

You also need:

- **PostgreSQL 15**: Create the tables in an empty database with [`api/db/accounts.sql`](api/db/accounts.sql), then [`api/db/store.sql`](api/db/store.sql). When you update, apply the files that were added to [`api/db/migrations/`](api/db/migrations/) since your version, in order.
- **An HTTPS reverse proxy**: It sends every request to port 80 of `pins-web`, which sends `/api/` on to `pins-api`. `pins-api` runs with `NODE_ENV=production`, so its session and CSRF cookies have the `Secure` attribute. Browsers do not send them over plain HTTP, so login fails unless the app is served over HTTPS. The encryption of orders in the browser needs HTTPS too.

### Plugins

Features outside this app can be added without changing its code. A plugin for the API is a module named in `PLUGIN_PATH`, and a plugin for the pages is an ES module named in `PLUGIN_SCRIPT`. Both accept several plugins, separated by commas. The extension points are documented in [`api/src/plugin.ts`](api/src/plugin.ts) and [`web/src/lib/plugin.ts`](web/src/lib/plugin.ts).

The map is a plugin too: [`googleMaps.ts`](web/src/plugins/googleMaps.ts) comes with the app, and a plugin with a `map` replaces it. Another map service must also be allowed in the Content Security Policy of [`nginx.conf`](web/nginx.conf).

All UI text can be customized via environment variables. See `.env.example` for details.

## Development

### Local Development (Without Docker)

```bash
# API
cd api && npm install && npm run dev

# Web
cd web && npm install && npm start
```

### Database Operations

```bash
# Connect to PostgreSQL
docker compose exec db psql -U postgres -d pins

# List tables
\dt

# Query data
SELECT * FROM orders;
```

## License

AGPL-3.0 - See [LICENSE](LICENSE) for details.

### Third-party Services

- **Google Maps Platform**: Used according to [Terms of Service](https://cloud.google.com/maps-platform/terms)
  - Maps JavaScript API
  - Geocoding API
  - $200/month free tier available

## Author

Yudai Tanabe (tanabe-yudai)
