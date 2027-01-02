# 📍 Pins

[![日本語](https://img.shields.io/badge/lang-ja-red.svg)](README.md)

[![CI](https://github.com/tanabe-yudai/pins/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/tanabe-yudai/pins/actions/workflows/ci.yml)
[![License: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/tanabe-yudai/pins?include_prereleases)](https://github.com/tanabe-yudai/pins/releases)
![Node.js 26](https://img.shields.io/badge/Node.js-26-5FA04E?logo=nodedotjs&logoColor=white)
![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Express 4](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![PostgreSQL 15](https://img.shields.io/badge/PostgreSQL-15-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)
![Google Maps](https://img.shields.io/badge/Google%20Maps-4285F4?logo=googlemaps&logoColor=white)
[![GitHub Sponsors](https://img.shields.io/badge/Sponsor-GitHub%20Sponsors-EA4AAA?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/tanabe-yudai)

Pins is a lightweight web app that pins delivery destinations and places to visit on a map, so that a team can share their status. What you register is encrypted in the browser before it is stored. You can run it on your own server.

## Features

- 🗺️ **Pins on a map**: Click the map to choose a place, and the address is filled in (Google Maps)
- 🔒 **Encrypted in the browser**: Customer names, addresses, positions, amounts, notes and so on are encrypted in the browser with a store key before they are sent. The operator cannot read them (see [Encryption of Orders](#encryption-of-orders) for the range)
- 👥 **Invitation-only login**: Log in with OIDC (such as Google). Only the people an administrator invited can use the app
- 🚚 **Deliveries and visit records**: Each store picks a use case. Deliveries have a 4-stage status; visit records keep any number of visits with a date, a person in charge and a note
- 📱 **Mobile-friendly**: Delivery staff update the status from a smartphone and start navigation with one tap. Lists refresh every 30 seconds
- 🧩 **Plugins**: Replace or add maps, address search and use cases without changing the code of the app

## Tech Stack

- **Frontend**: TypeScript, Vite, HTML, CSS, Google Maps JavaScript API
- **Backend**: Node.js, Express, TypeScript
- **Database**: PostgreSQL
- **Authentication**: OIDC (authorization code flow with PKCE)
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

On Linux, Docker creates `api/node_modules` and `web/node_modules` as root. Change their owner with `sudo chown` before you run `npm install` without Docker.

### Updating

```bash
git pull
docker compose up -d
```

Your data stays. If [`api/db/migrations/`](api/db/migrations/) has new SQL files, apply the ones added since your version, in order (see the PostgreSQL item under [Prebuilt Images](#prebuilt-images)).

### Deleting the Data and Starting Over

The following **deletes the local database**. Do not use it for a normal update. Use it only when you want to start from scratch, or when you move from an environment that used Keycloak.

```bash
docker compose down -v --remove-orphans
docker compose up -d
```

## Running on Your Own Server

Use the prebuilt images with your own HTTPS reverse proxy and PostgreSQL. See [Prebuilt Images](#prebuilt-images).

## Usage

### Store Side (Register Deliveries)

1. Open the app in your browser and log in
2. Go to the "Map/Register" page (地図・登録)
3. Click the map to set the position of the destination. The address is filled in, and you can correct it by hand. The "📍 Current Location" button moves the map to where you are. When the current location is unavailable, the map shows the registered orders and tells you so
4. Enter the customer name, amount, estimated delivery time, notes and so on
5. Click the "Register" button

### Delivery Staff (Update Status)

1. Access `/delivery.html` on smartphone
2. View list of delivery orders
3. Use buttons for each order:
   - 🚚 Start Delivery: Change status to "Delivering"
   - ✅ Delivered: Change status to "Delivered"
   - 🍽️ Completed: Change status to "Completed"
   - 🗺️ Navigate: Open Google Maps navigation to the pin (an address corrected by hand does not change the destination)

### Recording Visits

The app can also keep a record of visits, such as greeting rounds, instead of deliveries. An administrator chooses the use case of the store (訪問記録) during the first setup or on the members page (メンバー). Each place can have any number of visits with a date, a person in charge and a note, and each visit can be corrected or deleted. The list and the map show the number of visits and the date of the last one.

### Inviting Members

An administrator registers email addresses on the members page (メンバー). No invitation email is sent, so tell the person yourself. Only registered people can log in. To use the app on another device, they need the store key. On the first screen, which shows the store key, you can copy a member link that contains it.

### Status Colors

Delivery:

- 🟠 Orange: Pending
- 🔵 Blue: Delivering
- 🟢 Green: Delivered
- ⚪ Gray: Completed

Visit records:

- 🟠 Orange: Not visited (未訪問)
- 🟢 Green: Visited (訪問済)

## Encryption of Orders

So that even the operator cannot read the orders, the browser encrypts them before sending.

- **Encrypted**: The contents of an order (customer name, address, position, amount, estimated delivery time, notes and so on), the notes and received amounts in the history, and the records of visits
- **Visible to the server**: Status, dates and times, the number of orders, and the use case
- **Sent to Google Maps**: To show the map and to look up the address of a clicked place, coordinates and addresses are sent to Google
- **Store key**: A 24-character code that is generated for each store. The key itself never reaches the server; only an ID to tell keys apart is registered. If you lose every device and every copy of it, the contents cannot be recovered
- **Not protected**: An attack in which the operator changes the JavaScript that is served

## API Endpoints

You must be logged in (except for `/api/health` and the start and callback of the login).

| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| GET | /api/health | Health check |
| POST | /api/geocode | Address to coordinates (OpenStreetMap Nominatim, once per second) |
| GET | /api/store | Your role in the store, the ID of the store key, and the use case |
| PUT | /api/store/key | Register the ID of the store key (administrators only, once) |
| PUT | /api/store/use-case | Change the use case of the store (administrators only) |
| GET | /api/orders | Get all orders (`?history=true` includes the history) |
| GET | /api/orders/:id | Get order details (with the history) |
| POST | /api/orders | Create order |
| PUT | /api/orders/:id | Update order |
| PUT | /api/orders/:id/encryption | Encrypt an order made before encryption |
| PATCH | /api/orders/:id/status | Update status (recorded in the history) |
| PUT | /api/orders/:id/history/:entryId | Correct one history entry (visit records only) |
| DELETE | /api/orders/:id/history/:entryId | Delete one history entry (visit records only) |
| DELETE | /api/orders/:id | Delete order |
| GET | /api/members | List members (administrators only) |
| POST | /api/members | Invite a member (administrators only) |
| DELETE | /api/members/:id | Remove a member (administrators only) |
| GET | /api/auth/me | The logged-in user |
| GET | /api/auth/oidc | Start login (OIDC) |
| POST | /api/auth/logout | Log out |

## Environment Variables

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `VITE_GOOGLE_MAPS_API_KEY` | (empty) | Google Maps API Key. Without one, the development server shows OpenStreetMap |
| `VITE_SITE_TITLE` | Pins | Site title |
| `VITE_SITE_TITLE_ICON` | 📍 | Site icon |
| `DB_USER` | postgres | Database user |
| `DB_PASSWORD` | postgres | Database password |
| `DB_NAME` | pins | Database name |
| `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_CALLBACK_URL` | (empty) | Settings to log in with a real IdP. Not needed in development (Dex is used). See `.env.example` |
| `ADMIN_EMAILS` | (empty) | People who become administrators without an invitation, separated by commas |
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

### Changing the Text

The site title and icon can be changed with `VITE_SITE_TITLE` and `VITE_SITE_TITLE_ICON`. In development, the page names of deliveries can be changed with `VITE_PAGE_*` in `.env.example`. The other text is written in the code of the pages.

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
  - Geocoding API (address lookup of a clicked place)
  - The former $200 monthly credit has ended and was replaced with free usage thresholds for each service. See the [official pricing page](https://developers.google.com/maps/billing-and-pricing/pricing)
- **OpenStreetMap Nominatim**: Used for the address search of `/api/geocode` ([usage policy](https://operations.osmfoundation.org/policies/nominatim/))

## Author

Yudai Tanabe (tanabe-yudai)
