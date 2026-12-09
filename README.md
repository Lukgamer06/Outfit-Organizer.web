# Digital Wardrobe

Digital Wardrobe is a mobile-first, local-first Progressive Web App (PWA) for managing clothing, composing outfits, planning outfit assignments on a calendar, and receiving weather-aware outfit suggestions.

The application combines a React interface with IndexedDB through Dexie, Supabase authentication and persistence, optional AI clothing autotagging, and a weather provider exposed through authenticated Supabase Edge Functions.

## Table of contents

- [Features](#features)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Application routes](#application-routes)
- [Data model](#data-model)
- [Offline and synchronization behavior](#offline-and-synchronization-behavior)
- [AI and weather integrations](#ai-and-weather-integrations)
- [Repository structure](#repository-structure)
- [Local setup](#local-setup)
- [Supabase setup](#supabase-setup)
- [Environment variables](#environment-variables)
- [Available scripts](#available-scripts)
- [Testing](#testing)
- [PWA behavior](#pwa-behavior)
- [Deployment](#deployment)
- [Security notes](#security-notes)
- [Known implementation details](#known-implementation-details)

## Features

### Wardrobe

- Add, edit, inspect, filter, sort, and delete clothing items.
- Store item metadata:
  - category;
  - primary color;
  - name;
  - style tags;
  - supported minimum and maximum temperatures;
  - rain suitability;
  - weather weight.
- Upload item images or attach an external image URL.
- Analyze uploaded images with Gemini to prefill item metadata.
- Filter items by category, color, style, and weather weight.

### Outfits

- Create outfits by combining owned wardrobe items.
- Name, edit, favorite, and delete outfits.
- Generate a 160x160 canvas thumbnail from the outfit items.
- Use the generated thumbnail for outfit cards and previews.
- Submit positive or negative feedback for generated outfits.

### Outfit generator

- Request browser geolocation.
- Fetch the user's current weather through a Supabase Edge Function.
- Filter wardrobe items by temperature range and rain suitability.
- Prefer clothing weight:
  - `Heavy` below 18 degrees Celsius;
  - `Light` at 28 degrees Celsius or higher;
  - `Medium` otherwise.
- Filter outfits against the user's preference profile.
- Rank eligible outfits using:
  - favorites;
  - preferred primary colors;
  - preferred style tags;
  - recent usage on the previous day.
- Save a generated outfit or assign it directly to a calendar date.

### Calendar

- Use a monthly or weekly calendar view.
- Assign one outfit to a date.
- Replace an existing assignment for the same date.
- Remove assignments.
- Display the item images associated with each assigned outfit.

### Account and preferences

- Sign up with email and password.
- Sign in and sign out.
- Request password reset emails.
- Restore the session on application bootstrap.
- Save preferred colors and style tags.
- Clear all in-memory account-specific Zustand state when the authenticated user changes.

## Technology stack

| Area | Technology |
| --- | --- |
| UI | React 18 |
| Language | TypeScript 5.9 |
| Build tool | Vite 7 |
| Routing | React Router 7 |
| State management | Zustand 5 |
| Local database | Dexie 4 / IndexedDB |
| Authentication and remote data | Supabase |
| PWA | `vite-plugin-pwa` and Workbox |
| Tests | Vitest 4 |
| React test utilities | React DOM test utilities and local test setup |
| Property tests | fast-check |
| Formatting | Prettier |
| Linting | ESLint |

## Architecture

```text
Browser
  |
  +-- React routes and pages
  |     |
  |     +-- Zustand stores
  |           |
  |           +-- Dexie / IndexedDB
  |           |
  |           +-- Sync service
  |                 |
  |                 +-- Supabase Auth
  |                 +-- Supabase Database
  |                 +-- Supabase Storage
  |                 +-- Supabase Edge Functions
  |
  +-- Service Worker
        |
        +-- Precache and runtime image/API caches
```

The application follows these main patterns:

1. UI components call Zustand stores.
2. Stores validate data and read or update Dexie.
3. The sync service attempts to replicate local writes to Supabase.
4. If the network is unavailable or a request fails, local state remains usable and the entity is retained with `syncStatus: "pending"`.
5. Supabase RLS policies restrict records to their authenticated owner.
6. The service worker keeps the application usable as a PWA and caches item images.

The `src/services/syncService.ts` module is the central synchronization boundary. Stores do not directly implement synchronization retries for ordinary writes.

## Application routes

| Route | Purpose |
| --- | --- |
| `/auth` | Registration, login, and password reset |
| `/wardrobe` | Wardrobe grid, filters, sorting, and item creation |
| `/outfits` | Outfit list and creation |
| `/outfits/:id` | Outfit detail and editing |
| `/generator` | Weather-aware outfit suggestions |
| `/calendar` | Monthly or weekly outfit planning |
| `/settings` | Preference profile and sign out |
| `/` | Redirect to `/wardrobe` for an authenticated session |

Protected routes are gated by the session stored in `useAuthStore`. A session bootstrap screen is shown until Supabase restores or rejects the local session.

## Data model

### TypeScript domain types

The canonical frontend types are in [src/types/index.ts](/mnt/Extra/Programacion/x/src/types/index.ts).

Important enum values:

- item categories: `Top`, `Bottom`, `Dress`, `Footwear`, `Accessory`, `Outerwear`;
- primary colors: `Black`, `White`, `Gray`, `Blue`, `Red`, `Green`, `Brown`, `Beige`, `Pink`, `Purple`, `Yellow`, `Orange`;
- style tags: `Casual`, `Formal`, `Sport`, `Streetwear`, `Business`, `Party`;
- weather weights: `Light`, `Medium`, `Heavy`;
- sync status: `synced`, `pending`.

Additional invariants include:

- `minTemp <= maxTemp`;
- an item must have at least one supported style tag;
- an outfit must contain at least one item;
- outfit items must belong to the authenticated user;
- a date can have at most one local and remote assignment for a user;
- an outfit assignment and feedback must reference an outfit owned by the same user.

### IndexedDB tables

Dexie database name: `WardrobeDB`.

| Table | Purpose | Main keys/indexes |
| --- | --- | --- |
| `items` | Wardrobe metadata | `id`, `userId`, `category`, `updatedAt`, `syncStatus` |
| `outfits` | Outfit metadata | `id`, `userId`, `updatedAt`, `syncStatus` |
| `outfitItems` | Outfit-to-item relationship | `[outfitId+itemId]`, `outfitId`, `itemId` |
| `assignments` | Date-to-outfit assignments | `id`, `userId`, `date`, `outfitId`, `syncStatus` |
| `preferences` | Preferred colors and styles | `userId` |
| `imageBlobs` | Local item image blobs | `key` |
| `outfitFeedback` | Local feedback records | `id`, `userId`, `outfitId`, `syncStatus` |
| `pendingDeletes` | Deletes waiting for successful synchronization | `[table+id]` |

### Supabase tables

The database migrations are stored under [supabase/migrations/](/mnt/Extra/Programacion/x/supabase/migrations).

| Table | Primary relationship |
| --- | --- |
| `items` | belongs to `auth.users` through `user_id` |
| `outfits` | belongs to `auth.users` through `user_id` |
| `outfit_items` | connects outfits and items |
| `outfit_assignments` | connects an owned outfit to a date |
| `preference_profiles` | one profile per authenticated user |
| `outfit_feedback` | connects feedback to an owned outfit |

Database migrations enforce enum-like values with `CHECK` constraints and temperature range validity. Foreign keys use cascade deletion. The migrations in `003_harden_rls_policies.sql` additionally ensure assignments, feedback, and outfit items satisfy ownership relationships.

RLS is enabled for all application tables. A record or relationship is usable only when the authenticated user is the owner of the relevant user or outfit.

## Offline and synchronization behavior

Digital Wardrobe is designed for local-first operation:

- Reads come from IndexedDB.
- Writes are applied to Dexie first.
- Supabase is then updated if the browser reports that it is online.
- Failed writes remain in IndexedDB with `syncStatus: "pending"`.
- Pending records are retried when `flushPending()` is called or when the browser emits `online`.
- Write synchronization retries each operation once after a two-second delay.

For items, outfits, assignments, feedback, and preferences, the remote row is compared using `updated_at` for last-write-wins behavior. An older remote row is replaced by local data; a newer remote row can replace local state.

Deleted entities are added to `pendingDeletes` before the remote deletion is attempted. Item deletion also queues the local image key so remote storage cleanup can be retried.

Important limitations:

- Synchronization is not a full real-time CRDT system.
- It does not merge independent edits field by field.
- Feedback has no remote conflict handling beyond upsert behavior.
- Pending work is in local browser storage and can be lost if that storage is cleared or the browser profile is removed.
- No service-worker background sync API is used by the current implementation; retry is triggered by app action, `flushPending()`, or the browser `online` event.

## AI and weather integrations

### Supabase Edge Functions

The Edge Functions are written in TypeScript and run on Deno.

#### `gemini-autotag`

Location: [supabase/functions/gemini-autotag/index.ts](/mnt/Extra/Programacion/x/supabase/functions/gemini-autotag/index.ts)

The browser sends a Base64-encoded image and MIME type. The function:

1. validates the Bearer session;
2. calls Gemini using the server-side `GEMINI_API_KEY`;
3. requests a structured JSON response;
4. returns Gemini's original response payload to the browser.

The browser validates the payload, normalizes detected colors, and rejects invalid categories, tags, weights, temperature ranges, and enum values.

The frontend autotag request has a 10-second timeout.

#### `weather`

Location: [supabase/functions/weather/index.ts](/mnt/Extra/Programacion/x/supabase/functions/weather/index.ts)

The browser sends latitude and longitude. The function:

1. validates the Bearer session;
2. validates coordinates;
3. calls OpenWeatherMap using `OPENWEATHERMAP_KEY`;
4. asks for metric units;
5. returns the provider payload.

The frontend weather request has a five-second timeout.

Both functions support CORS preflight requests and return `401`, `400`, `500`, or `502` responses for authentication, validation, configuration, and provider failures.

### Storage

Uploaded wardrobe images use the public Supabase Storage bucket `wardrobe-item-images`.

Images are stored using keys in the form:

```text
<authenticated-user-id>/<item-id>
```

The browser stores the uploaded Blob locally under the same key while synchronization is pending.

## Repository structure

```text
.
├── public/                 # PWA icons and static assets
├── src/
│   ├── components/         # Reusable UI and feature components
│   ├── db/                 # Dexie database definition
│   ├── hooks/              # Geolocation, network, and autotag hooks
│   ├── lib/                # Scoring, weather filtering, and thumbnail logic
│   ├── pages/              # Routed application pages
│   ├── services/           # Supabase, sync, weather, and autotag services
│   ├── stores/             # Zustand stores
│   ├── sw/                 # PWA service-worker registration
│   ├── types/              # Shared domain types
│   ├── App.tsx             # Routes and session bootstrap
│   └── main.tsx            # React entry point
├── supabase/
│   ├── functions/          # Gemini and weather Edge Functions
│   └── migrations/         # PostgreSQL schema and RLS migrations
├── index.html
├── vite.config.ts
├── vercel.json
└── package.json
```

The source tree contains a colocated test file for most stores, services, pages, components, and core utility modules.

## Local setup

### Requirements

- Node.js 20 or later is recommended for the current Vite toolchain.
- npm.
- A Supabase project.
- Optional: Supabase CLI for migrations and Edge Function deployment.

### Install and run

```bash
npm install
cp .env.example .env.local
npm run dev
```

Configure the two public Vite variables in `.env.local`, then open the URL printed by Vite.

The `.env.local` file is ignored by Git. Do not place Gemini or OpenWeatherMap secrets in Vite variables.

## Supabase setup

### 1. Link or start a project

For a hosted project:

```bash
supabase login
supabase link --project-ref <project-ref>
```

Apply migrations:

```bash
supabase db push
```

Alternatively, execute the SQL migration files in the Supabase SQL editor in numeric order:

```text
001_initial_schema.sql
002_remove_occasion_filters.sql
003_harden_rls_policies.sql
```

### 2. Create the item image bucket

Create a public bucket named:

```text
wardrobe-item-images
```

Configure storage access for:

- public read access to images;
- authenticated insert/update access for the user's own path;
- authenticated delete access for the user's own path.

The current application computes paths beginning with the authenticated user's ID. Storage policies should validate that folder ownership or otherwise restrict access to the same ownership rule.

### 3. Deploy Edge Functions

```bash
supabase functions deploy gemini-autotag
supabase functions deploy weather
```

Set provider secrets:

```bash
supabase secrets set GEMINI_API_KEY=<gemini-api-key>
supabase secrets set OPENWEATHERMAP_KEY=<openweathermap-api-key>
```

The Supabase URL and anonymous key are supplied automatically to Edge Functions. The functions also receive the caller Authorization header and use `auth.getUser()` before provider access.

## Environment variables

### Frontend variables

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Yes | Supabase anonymous/publishable browser key |

Example `.env.example`:

```dotenv
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

The Supabase anonymous key is intended to be public. RLS remains the authorization boundary.

### Edge Function secrets

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | For autotagging | Gemini API key |
| `OPENWEATHERMAP_KEY` | For weather | OpenWeatherMap API key |

Never expose `GEMINI_API_KEY` or `OPENWEATHERMAP_KEY` as `VITE_*` variables.

## Available scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Run TypeScript project builds and create the production bundle |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run the Vitest suite once |
| `npm run lint` | Run ESLint across the repository |
| `npm run format` | Format files with Prettier |
| `npm run format:check` | Check formatting without changing files |

## Testing

Run the complete suite:

```bash
npm test
```

Run a production build:

```bash
npm run build
```

Run lint and formatting checks:

```bash
npm run lint
npm run format:check
```

Tests cover, among other areas:

- authentication and credential validation;
- wardrobe filtering and item updates;
- outfit validation and relationships;
- calendar assignments;
- preferences;
- account reset behavior;
- synchronization and image cache behavior;
- weather filtering;
- outfit scoring;
- outfit thumbnail generation;
- Gemini response parsing and normalization;
- geolocation and online/offline hooks.

Fast-check is used for property-based tests in areas that benefit from generated inputs.

## PWA behavior

`vite.config.ts` enables `vite-plugin-pwa` with automatic service-worker registration and updates.

Configured behavior includes:

- standalone display mode;
- portrait orientation preference;
- 192px and 512px icons;
- theme and background colors;
- a CacheFirst cache for Supabase item images;
- a NetworkFirst cache for OpenWeatherMap API requests;
- a five-second network timeout for weather cache attempts.

The service worker registration is initiated in [src/main.tsx](/mnt/Extra/Programacion/x/src/main.tsx) and [src/sw/service-worker.ts](/mnt/Extra/Programacion/x/src/sw/service-worker.ts).

PWA installation behavior depends on the hosting domain, HTTPS, browser support, and manifest validity.

## Deployment

### Frontend on Vercel

[vercel.json](/mnt/Extra/Programacion/x/vercel.json) rewrites application routes to `index.html`, allowing client-side routing to work under a single-page application deployment.

Set these Vercel environment variables:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
```

Build configuration:

```text
Build command: npm run build
Output directory: dist
Install command: npm install
```

The application can also be deployed to any static host that:

- serves HTTPS;
- serves `dist/`;
- rewrites SPA routes to `index.html`;
- preserves PWA asset paths.

### Supabase

Before deploying the frontend:

1. apply database migrations;
2. create and secure `wardrobe-item-images`;
3. deploy both Edge Functions;
4. set provider secrets;
5. verify authentication settings and redirect behavior.

## Security notes

- Supabase RLS is required for database isolation.
- Edge Functions authenticate users before calling external providers.
- Provider secrets remain server-side.
- The Vite anonymous key is not a secret.
- Storage policies must prevent cross-user object access.
- The current Edge Functions allow `*` CORS origins. Tighten this if the project only needs specific frontend origins.
- Item and outfit writes validate enum values and ownership relationships in the frontend and database constraints/policies.
- Password and email reset flows rely on Supabase Auth configuration.
- Any change to the database, storage bucket, or Edge Functions must be reviewed for RLS and ownership correctness.

## Known implementation details

- Outfit thumbnails are stored as Data URLs locally but are not synchronized by the current sync service.
- The outfit scoring function gives 20 points for favorites, 10 points per matching primary-color item, 15 points per matching style tag, and -5 points when an outfit contains an item used on the previous day.
- Suggestions first partition outfits into those made only from the preferred weather weight and all remaining candidates, then rank each partition.
- A preference with an empty colors or styles array acts as "no preference" for that dimension.
- Rejected generated outfits are excluded for the remainder of the current session.
- Assignments use a unique constraint on `(user_id, date)`, and assigning a different outfit replaces the existing local assignment.
- Signing in or out triggers account-specific store resets through `accountDataReset.ts`.
- The repository does not currently include Supabase local configuration or Docker tooling.
