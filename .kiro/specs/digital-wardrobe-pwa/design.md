# Design Document

## Overview

Digital Wardrobe PWA is a Progressive Web Application built with React 18, Vite, and TypeScript. The application lets users build a virtual closet, compose visual Outfit Boards from item photographs, plan outfits on a calendar, and receive weather-aware outfit suggestions driven by a scoring engine and an optional AI autotagging service.

The architecture follows a layered approach: a React UI layer communicates exclusively with a Zustand state layer, which coordinates between a local IndexedDB store (Dexie.js) and a remote Supabase backend (Auth, PostgreSQL, Storage). A Workbox-managed Service Worker handles PWA install, caching, and background sync.

---

## Architecture

### High-Level Layers

```
┌─────────────────────────────────────────────────────────────┐
│                        React UI Layer                        │
│  Pages · Feature Components · Shared Components             │
├─────────────────────────────────────────────────────────────┤
│                     Zustand State Layer                      │
│  authStore · wardrobeStore · outfitStore · calendarStore    │
│  generatorStore · preferencesStore · uiStore                │
├────────────────────────┬────────────────────────────────────┤
│   Local Persistence    │       Remote Services              │
│   Dexie.js (IndexedDB) │  Supabase Auth / DB / Storage      │
│   Service Worker Cache │  OpenWeatherMap API                │
│                        │  Autotagging Service               │
└────────────────────────┴────────────────────────────────────┘
```

### Data Flow

1. **Online write**: UI action → Zustand store → Dexie write (immediate) → Supabase upsert (async, within 10 s).
2. **Offline write**: UI action → Zustand store → Dexie write with `syncStatus: 'pending'` flag.
3. **Reconnect**: SyncService detects connectivity → flushes all pending Dexie records to Supabase → marks them `synced`.
4. **Read on startup**: Supabase query → Dexie hydration → Zustand hydration → React render.
5. **Read offline**: Dexie query → Zustand hydration → React render (Supabase skipped).

---

## Components and Interfaces

### Directory Structure

```
src/
├── assets/
├── components/
│   ├── common/          # Button, Input, Modal, Spinner, Badge
│   ├── wardrobe/        # ItemCard, ItemGrid, ItemForm, FilterBar, SortBar
│   ├── outfit/          # OutfitCard, OutfitGrid, OutfitForm
│   ├── board/           # OutfitBoard, BoardThumbnail
│   ├── calendar/        # CalendarMonth, CalendarWeek, CalendarCell
│   └── generator/       # SuggestionCard, WeatherBanner, PreferencesForm
├── pages/
│   ├── AuthPage.tsx
│   ├── WardrobePage.tsx
│   ├── OutfitsPage.tsx
│   ├── OutfitDetailPage.tsx
│   ├── CalendarPage.tsx
│   ├── GeneratorPage.tsx
│   └── SettingsPage.tsx
├── stores/
│   ├── authStore.ts
│   ├── wardrobeStore.ts
│   ├── outfitStore.ts
│   ├── calendarStore.ts
│   ├── generatorStore.ts
│   └── preferencesStore.ts
├── services/
│   ├── supabase.ts       # Supabase client singleton
│   ├── syncService.ts    # Offline queue flush
│   ├── weatherService.ts # OpenWeatherMap adapter
│   └── autotagService.ts # Autotagging adapter
├── db/
│   └── dexie.ts          # IndexedDB schema + Dexie instance
├── lib/
│   ├── outfitBoard.ts    # Canvas API composition
│   ├── scoring.ts        # Outfit scoring engine
│   └── weatherFilter.ts  # Weather-based item exclusion
├── hooks/
│   ├── useOnlineStatus.ts
│   ├── useGeolocation.ts
│   └── useAutotagging.ts
├── types/
│   └── index.ts          # All shared TypeScript types
└── sw/
    └── service-worker.ts  # Workbox SW registration + strategies
```

### Key React Components

#### Shared UI Components (`src/components/common/`)

- `Button` forwards native button attributes and defaults `type` to `button`.
- `Input` forwards native input attributes and supports optional `label` and `error` text, associating both accessibly with the input.
- `Modal` accepts `isOpen`, `onClose`, `title`, and `children`; it uses a native modal dialog and supports Escape, backdrop, and close-button dismissal.
- `Spinner` accepts an accessible `label` and optional `className`.
- `Badge` renders children with native span attributes.

#### `OutfitBoard`

Renders a visual collage of item photographs onto an HTML5 Canvas element.

```typescript
interface OutfitBoardProps {
  items: Item[];
  width?: number;   // defaults to 600
  height?: number;  // defaults to 600
  onRender?: (dataUrl: string) => void;
}
```

Layout algorithm:
- 1 item: fills the full canvas.
- 2 items: side-by-side, equal width.
- 3 items: one item top-full-width + two items below.
- 4 items: CSS-grid-inspired 2×2 split.
- 5+ items: the first three items fill three quadrants; all remaining items are stacked vertically in the bottom-right quadrant so every item remains visible.
- Each image is drawn with `drawImage` with `object-fit: cover` semantics (center-crop to cell).

#### `BoardThumbnail`

Wraps `OutfitBoard` at a fixed 160×160 canvas for display in list and calendar cells.

#### `FilterBar`

```typescript
interface FilterState {
  categories: ItemCategory[];
  colors: ColorTag[];

  styleTags: StyleTag[];
  weatherWeights: WeatherWeight[];
}
```

#### `CalendarCell`

```typescript
interface CalendarCellProps {
  date: Date;
  outfitAssignment?: OutfitAssignment;
  isToday: boolean;
  onSelect: (date: Date) => void;
}
```

---

## Data Models

### TypeScript Types (`src/types/index.ts`)

```typescript
export type ItemCategory =
  | 'Top' | 'Bottom' | 'Dress'
  | 'Footwear' | 'Accessory' | 'Outerwear';

export type StyleTag =
  | 'Casual' | 'Formal' | 'Sport'
  | 'Streetwear' | 'Business' | 'Party';

export type WeatherWeight = 'Light' | 'Medium' | 'Heavy';

export type ColorTag =
  | 'Black' | 'White' | 'Gray' | 'Blue' | 'Red' | 'Green'
  | 'Brown' | 'Beige' | 'Pink' | 'Purple' | 'Yellow' | 'Orange';

export type SyncStatus = 'synced' | 'pending';

export interface Item {
  id: string;                    // UUID v4
  userId: string;
  imageUrl: string;              // Supabase Storage URL
  imageLocalKey?: string;        // Dexie blob key for offline
  category: ItemCategory;
  primaryColor: ColorTag;        // controlled color vocabulary
  name?: string;
  styleTags: StyleTag[];
  minTemp: number;               // °C
  maxTemp: number;               // °C
  rainSuitable: boolean;
  weatherWeight: WeatherWeight;
  createdAt: string;             // ISO 8601
  updatedAt: string;
  syncStatus: SyncStatus;
}

// Validation rule: minTemp must be ≤ maxTemp for every Item.
// The database enforces this with CONSTRAINT valid_temp_range CHECK (min_temp <= max_temp).
// The application layer must also validate this before writing to Dexie or Supabase.
export interface OutfitItem {
  outfitId: string;
  itemId: string;
}

export interface Outfit {
  id: string;
  userId: string;
  name: string;
  isFavorite: boolean;
  thumbnailDataUrl?: string;
  createdAt: string;
  updatedAt: string;
  syncStatus: SyncStatus;
}

export interface OutfitAssignment {
  id: string;
  userId: string;
  date: string;                  // ISO 8601 date (YYYY-MM-DD)
  outfitId: string;
  createdAt: string;
  syncStatus: SyncStatus;
}

export interface PreferenceProfile {
  userId: string;
  preferredColors: ColorTag[];
  preferredStyleTags: StyleTag[];
  updatedAt: string;
  syncStatus: SyncStatus;
}

export interface WeatherData {
  location: string;
  minTemp: number;
  maxTemp: number;
  currentTemp: number;

  isRaining: boolean;
  fetchedAt: string;
}

export interface AutotagResult {
  category?: ItemCategory;
  primaryColor?: ColorTag;
  styleTags?: StyleTag[];
  minTemp?: number;
  maxTemp?: number;
  rainSuitable?: boolean;
  weatherWeight?: WeatherWeight;
}

export interface OutfitScore {
  outfitId: string;
  total: number;
  breakdown: {
    favorite: number;
    colorMatches: number;
    styleTagMatches: number;
    recentUsagePenalty: number;
  };
}

export interface OutfitFeedback {
  id: string;
  userId: string;
  outfitId: string;
  feedback: boolean;    // true = positive, false = negative
  createdAt: string;
  syncStatus: SyncStatus;
}
```

### Supabase PostgreSQL Schema

```sql
-- Users are managed by Supabase Auth (auth.users table)

CREATE TABLE items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  image_url     TEXT NOT NULL,
  category      TEXT NOT NULL CHECK (category IN ('Top','Bottom','Dress','Footwear','Accessory','Outerwear')),
  primary_color TEXT NOT NULL CHECK (primary_color IN ('Black','White','Gray','Blue','Red','Green','Brown','Beige','Pink','Purple','Yellow','Orange')),
  name          TEXT,
  style_tags    TEXT[] NOT NULL DEFAULT '{}'
    CHECK (style_tags <@ ARRAY['Casual','Formal','Sport','Streetwear','Business','Party']::TEXT[]),
  min_temp      INTEGER NOT NULL,
  max_temp      INTEGER NOT NULL,
  CONSTRAINT valid_temp_range CHECK (min_temp <= max_temp),
  rain_suitable BOOLEAN NOT NULL DEFAULT TRUE,
  weather_weight TEXT NOT NULL CHECK (weather_weight IN ('Light','Medium','Heavy')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE outfits (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL CHECK (char_length(name) >= 1),
  is_favorite   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE outfit_items (
  outfit_id UUID NOT NULL REFERENCES outfits(id) ON DELETE CASCADE,
  item_id   UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  PRIMARY KEY (outfit_id, item_id)
);

CREATE TABLE outfit_assignments (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date       DATE NOT NULL,
  outfit_id  UUID NOT NULL REFERENCES outfits(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, date)
);

CREATE TABLE preference_profiles (
  user_id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  preferred_colors  TEXT[] NOT NULL DEFAULT '{}'
    CHECK (preferred_colors <@ ARRAY['Black','White','Gray','Blue','Red','Green','Brown','Beige','Pink','Purple','Yellow','Orange']::TEXT[]),
  preferred_tags    TEXT[] NOT NULL DEFAULT '{}'
    CHECK (preferred_tags <@ ARRAY['Casual','Formal','Sport','Streetwear','Business','Party']::TEXT[]),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prepared for future recommendation learning; not actively consumed in v1
CREATE TABLE outfit_feedback (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  outfit_id  UUID NOT NULL REFERENCES outfits(id) ON DELETE CASCADE,
  feedback   BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Row-Level Security on all tables
ALTER TABLE items ENABLE ROW LEVEL SECURITY;
ALTER TABLE outfits ENABLE ROW LEVEL SECURITY;
ALTER TABLE outfit_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE outfit_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE preference_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE outfit_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_owns_items" ON items
  USING (user_id = auth.uid());
CREATE POLICY "user_owns_outfits" ON outfits
  USING (user_id = auth.uid());
CREATE POLICY "user_owns_assignments" ON outfit_assignments
  USING (user_id = auth.uid());
CREATE POLICY "user_owns_preferences" ON preference_profiles
  USING (user_id = auth.uid());

CREATE POLICY "user_owns_outfit_items"
ON outfit_items
USING (
  outfit_id IN (
    SELECT id
    FROM outfits
    WHERE user_id = auth.uid()
  )
);
CREATE POLICY "user_owns_feedback" ON outfit_feedback
  USING (user_id = auth.uid());
```

> **Schema note — `<@` operator**: The `<@` operator is PostgreSQL's "is contained by" (subset) operator for arrays. `style_tags <@ ARRAY[...]` validates that every element of `style_tags` is a member of the allowed set. The same operator is used for `preferred_colors` in `preference_profiles`.

> **Ownership Design** (outfit_items): The system uses an outfit_items junction table. The table does not contain a user_id column. Ownership is inferred through the referenced outfit_id. A row belongs to the same user who owns the referenced Outfit. Row-Level Security is enforced through: outfit_id IN (SELECT id FROM outfits WHERE user_id = auth.uid() ) This avoids data duplication and keeps ownership rules centralized in the outfits table.

> **Feedback Type Rationale (`outfit_feedback`)**: If a future migration introduces an `outfit_feedback` table, the `feedback` column SHALL be defined as `BOOLEAN` (true = positive, false = negative) rather than a constrained enum. The binary signal is sufficient for the current scoring system (future +weight / -weight adjustments). An enum would add value only if intermediate signals (e.g., "neutral", "partially liked") were required; at this stage, forcing a binary choice keeps the UX simple and the data model unambiguous. If future recommendation algorithms require richer signals, the column can be migrated to a `SMALLINT` rating scale without breaking the boolean semantic (true → 1, false → 0).

### Dexie.js Schema (`src/db/dexie.ts`)

```typescript
import Dexie, { Table } from 'dexie';
import type { Item, Outfit, OutfitAssignment, PreferenceProfile } from '../types';

class WardrobeDB extends Dexie {
  items!: Table<Item>;
  outfits!: Table<Outfit>;
  outfitItems!: Table<OutfitItem>;
  assignments!: Table<OutfitAssignment>;
  preferences!: Table<PreferenceProfile>;
  imageBlobs!: Table<{ key: string; blob: Blob }>;
  outfitFeedback!: Table<OutfitFeedback>;

  constructor() {
    super('WardrobeDB');
    this.version(1).stores({
      items:          'id, userId, category, updatedAt, syncStatus',
      outfits:        'id, userId, updatedAt, syncStatus',
      outfitItems:    '[outfitId+itemId], outfitId, itemId',
      assignments:    'id, userId, date, outfitId, syncStatus',
      preferences:    'userId',
      imageBlobs:     'key',
      outfitFeedback: 'id, userId, outfitId, syncStatus',
    });
  }
}

export const db = new WardrobeDB();
```

---

## Service Interfaces

### SyncService (`src/services/syncService.ts`)

Coordinates write-through between Dexie and Supabase.

```typescript
interface SyncService {
  /** Flush all records with syncStatus='pending' to Supabase */
  flushPending(): Promise<void>;

  /** Subscribe to online/offline events and auto-flush on reconnect */
  startBackgroundSync(): void;

  /** Write an item locally and queue for remote sync */
  writeItem(item: Item): Promise<void>;

  /** Write an outfit locally and synchronize its OutfitItem junction rows */
  writeOutfit(outfit: Outfit): Promise<void>;

  /** Write a calendar assignment locally and queue for remote sync */
  writeAssignment(assignment: OutfitAssignment): Promise<void>;

  /** Delete an entity locally and queue the delete for remote sync */
  deleteEntity(table: 'items' | 'outfits' | 'assignments', id: string): Promise<void>;

  /** Write preferences locally and queue for remote sync */
  writePreferences(profile: PreferenceProfile): Promise<void>;

  /** Write an outfit feedback record locally and queue for remote sync */
  writeFeedback(feedback: OutfitFeedback): Promise<void>;
}
```

Conflict resolution: last-write-wins based on `updatedAt`. When flushing, compare remote `updated_at`; if remote is newer, retain remote and update local to `synced`.

### WeatherService (`src/services/weatherService.ts`)

```typescript
interface WeatherService {
  /**
   * Fetch current weather for the given coordinates.
   * Rejects with WeatherFetchError if the request fails or exceeds 5 s.
   */
  fetchWeather(lat: number, lon: number): Promise<WeatherData>;
}

class WeatherFetchError extends Error {
  constructor(public reason: 'timeout' | 'api_error' | 'network') {
    super(`Weather fetch failed: ${reason}`);
  }
}
```

OpenWeatherMap endpoint: `GET /data/2.5/weather?lat={lat}&lon={lon}&units=metric&appid={key}`

Mapping:
- `main.temp_min` → `minTemp`
- `main.temp_max` → `maxTemp`
- `main.temp` → `currentTemp`
- `weather[0].main === 'Rain'` → `isRaining`

### AutotagService (`src/services/autotagService.ts`)

```typescript
interface AutotagService {
  /**
   * Send an image file to the autotagging service.
   * Rejects with AutotagTimeoutError after 10 s.
   */
  analyze(imageFile: File): Promise<AutotagResult>;
}

class AutotagTimeoutError extends Error {}
```

The service wraps `fetch` with an `AbortController` on a 10 s timeout. If a response arrives after the AbortController fires, it is discarded by the caller (tracked via a `requestId` token in `useAutotagging` hook).

The service sends the image inline as base64 to Google's Gemini Flash Vision `generateContent` API. It reads `GEMINI_API_KEY` from the environment, requests JSON output constrained to the project's enums, and validates all returned fields. A detected color that cannot be normalized to a supported `ColorTag` is rejected as an invalid response. Since the browser client calls Gemini directly, Vite exposes this key in the generated client bundle; production deployments must use a key restricted to the deployed app's referrers and Gemini API.

> **Color Normalization**: The Autotagging Service SHALL map any detected color to the closest supported `ColorTag` value before returning results. Free-form color names are not acceptable in `AutotagResult`. Example mappings:
>
> | Detected color | Normalized `ColorTag` |
> |---|---|
> | "Navy Blue" | `Blue` |
> | "Sky Blue" | `Blue` |
> | "Burgundy" | `Red` |
> | "Cream" | `White` |
> | "Off White" | `White` |
> | "Dark Red" | `Red` |

---

## Scoring Engine (`src/lib/scoring.ts`)

```typescript
export function scoreOutfit(
  outfit: Outfit,
  outfitItemsMap: Map<string, string[]>,
  items: Item[],
  preferences: PreferenceProfile,
  yesterdayItemIds: Set<string>,
): OutfitScore {
  const itemIds    = outfitItemsMap.get(outfit.id) ?? [];
  const outfitItems = items.filter(i => itemIds.includes(i.id));

  const favorite        = outfit.isFavorite ? 20 : 0;
  const colorMatches    = outfitItems.filter(i =>
    preferences.preferredColors.includes(i.primaryColor)
  ).length * 10;
  const styleTagMatches = outfitItems.flatMap(i => i.styleTags).filter(t =>
    preferences.preferredStyleTags.includes(t)
  ).length * 15;
  const recentUsagePenalty = outfitItems.some(i =>
    yesterdayItemIds.has(i.id)
  ) ? -5 : 0;

  return {
    outfitId: outfit.id,
    total: favorite + colorMatches + styleTagMatches + recentUsagePenalty,
    breakdown: { favorite, colorMatches, styleTagMatches, recentUsagePenalty },
  };
}

export function rankOutfits(
  outfits: Outfit[],
  outfitItemsMap: Map<string, string[]>,
  items: Item[],
  preferences: PreferenceProfile,
  yesterdayItemIds: Set<string>,
): Outfit[] {
  return [...outfits]
    .map(o => ({
      outfit: o,
      score: scoreOutfit(o, outfitItemsMap, items, preferences, yesterdayItemIds),
    }))
    .sort((a, b) => {
      if (b.score.total !== a.score.total) return b.score.total - a.score.total;
      // Tie-break: most recently saved first
      return new Date(b.outfit.createdAt).getTime() - new Date(a.outfit.createdAt).getTime();
    })
    .map(x => x.outfit);
}
```

---

## Weather Filtering Engine (`src/lib/weatherFilter.ts`)

```typescript
export function filterItemsByWeather(items: Item[], weather: WeatherData): Item[] {
  return items.filter(item => {
    if (item.minTemp > weather.maxTemp) return false;
    if (item.maxTemp < weather.minTemp) return false;
    if (weather.isRaining && !item.rainSuitable) return false;
    return true;
  });
}

export function getPreferredWeatherWeight(weather: WeatherData): WeatherWeight {
  // Rule priority: Heavy overrides Medium when minTemp < 18
  if (weather.minTemp < 18) return 'Heavy';
  if (weather.maxTemp >= 28) return 'Light';
  return 'Medium'; // currentTemp between 18 and 27
}

export function prioritizeByWeatherWeight(
  items: Item[],
  preferred: WeatherWeight,
): Item[] {
  const primary   = items.filter(i => i.weatherWeight === preferred);
  const secondary = items.filter(i => i.weatherWeight !== preferred);
  return primary.length > 0 ? primary : secondary; // fall back if no preferred items
}
```

---

## Zustand Stores

### `wardrobeStore`

```typescript
interface WardrobeState {
  items: Item[];
  filters: FilterState;
  sortKey: 'createdAt' | 'updatedAt' | 'category';
  hydrated: boolean;

  loadItems(): Promise<void>;
  addItem(draft: Omit<Item, 'id' | 'userId' | 'createdAt' | 'updatedAt' | 'syncStatus'>): Promise<Item>;
  updateItem(id: string, patch: Partial<Item>): Promise<void>;
  deleteItem(id: string): Promise<void>;
  setFilters(filters: Partial<FilterState>): void;
  setSortKey(key: WardrobeState['sortKey']): void;
  get filteredSortedItems(): Item[];
}
```

### `outfitStore`

```typescript
// An Outfit with zero associated OutfitItems is invalid and SHALL be rejected at the store
// level before writing to Dexie or Supabase.
interface OutfitState {
  outfits: Outfit[];
  rejectedInSession: Set<string>; // outfit IDs rejected during current generation session

  loadOutfits(): Promise<void>;
  /** Rejects if associated OutfitItem records is empty. */
  createOutfit(draft: Omit<Outfit, 'id' | 'userId' | 'createdAt' | 'updatedAt' | 'syncStatus'>,  itemIds: string[]): Promise<Outfit>;
  /** Rejects if the update would result in zero associated OutfitItem records. */
  updateOutfit(id: string, patch: Partial<Outfit>,itemIds?: string[]): Promise<void>;
  deleteOutfit(id: string): Promise<void>;
  toggleFavorite(id: string): Promise<void>;
  clearRejectedSession(): void;
}
```

### `calendarStore`

```typescript
interface CalendarState {
  mode: 'monthly' | 'weekly';
  assignments: OutfitAssignment[];
  viewDate: Date;

  loadAssignments(): Promise<void>;
  assignOutfit(date: string, outfitId: string): Promise<void>;
  removeAssignment(date: string): Promise<void>;
  setMode(mode: CalendarState['mode']): void;
  setViewDate(date: Date): void;
}
```

### `generatorStore`

```typescript
interface GeneratorState {
  suggestions: Outfit[];
  weatherData: WeatherData | null;
  weatherError: 'timeout' | 'api_error' | 'network' | 'denied' | null;
  isGenerating: boolean;

  generateSuggestions(): Promise<void>;
  rejectSuggestion(outfitId: string): void;
  acceptSuggestion(outfitId: string, action: 'save' | 'assign', payload: { name?: string; date?: string }): Promise<void>;
}
```

---

## Outfit Board Canvas Rendering (`src/lib/outfitBoard.ts`)

```typescript
export async function renderOutfitBoard(
  items: Item[],
  canvas: HTMLCanvasElement,
  options: { width: number; height: number },
): Promise<void> {
  const ctx = canvas.getContext('2d')!;
  canvas.width  = options.width;
  canvas.height = options.height;

  const layout = computeLayout(items.length, options.width, options.height);
  const images = await Promise.all(items.map(loadImage));

  layout.forEach((cell, i) => {
    if (images[i]) {
      drawCropped(ctx, images[i], cell.x, cell.y, cell.w, cell.h);
    }
  });
}

export async function generateThumbnail(items: Item[]): Promise<string> {
  const canvas = document.createElement('canvas');
  await renderOutfitBoard(items, canvas, { width: 160, height: 160 });
  return canvas.toDataURL('image/png');
}

function computeLayout(
  count: number,
  W: number,
  H: number,
): Array<{ x: number; y: number; w: number; h: number }> {
  if (count === 1) return [{ x: 0, y: 0, w: W, h: H }];
  if (count === 2) return [
    { x: 0, y: 0, w: W / 2, h: H },
    { x: W / 2, y: 0, w: W / 2, h: H },
  ];
  if (count === 3) return [
    { x: 0,     y: 0,     w: W,     h: H / 2 },
    { x: 0,     y: H / 2, w: W / 2, h: H / 2 },
    { x: W / 2, y: H / 2, w: W / 2, h: H / 2 },
  ];
  // 4 items fill a 2×2 grid; for 5+, the remaining items share the fourth quadrant.
  const cells: Array<{ x: number; y: number; w: number; h: number }> = [
    { x: 0,     y: 0,     w: W / 2, h: H / 2 },
    { x: W / 2, y: 0,     w: W / 2, h: H / 2 },
    { x: 0,     y: H / 2, w: W / 2, h: H / 2 },
    { x: W / 2, y: H / 2, w: W / 2, h: H / 2 },
  ];
  if (count <= 4) return cells.slice(0, count);
  const stackedCount = count - 3;
  const stackedHeight = (H / 2) / stackedCount;
  return [
    ...cells.slice(0, 3),
    ...Array.from({ length: stackedCount }, (_, index) => ({
      x: W / 2,
      y: H / 2 + index * stackedHeight,
      w: W / 2,
      h: stackedHeight,
    })),
  ];
}
```

---

## PWA Configuration

### Vite PWA Plugin (`vite.config.ts`)

```typescript
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/storage\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'item-images',
              expiration: { maxEntries: 500, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: /^https:\/\/api\.openweathermap\.org\/.*/,
            handler: 'NetworkFirst',
            options: { cacheName: 'weather-api', networkTimeoutSeconds: 5 },
          },
        ],
      },
      manifest: {
        name: 'Digital Wardrobe',
        short_name: 'Wardrobe',
        theme_color: '#1a1a2e',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
});
```

---

## Error Handling

| Scenario | Behavior |
|---|---|
| Registration with duplicate email | Display "Email already in use" inline error; no crash |
| Login with invalid credentials | Display "Invalid email or password"; clear any cached data view |
| Session expiry | Redirect to `/auth`; clear Zustand state; Dexie data retained for next login |
| Supabase request timeout / 5xx | Retry once after 2 s; mark record as `pending` on second failure |
| Weather API timeout (>5 s) | Generate suggestions without weather filter; show banner "Weather data unavailable" |
| Location permission denied | Generate suggestions without weather filter; show banner "Enable location for weather-aware suggestions" |
| Autotagging timeout (>10 s) | Show all fields empty with notification "Autotag unavailable"; discard any late arrival |
| Late autotagging response | `requestId` mismatch detected in `useAutotagging`; response silently discarded |
| Outfit deletion while assigned to calendar | Atomically delete the outfit, its `outfitItems`, and assignments in Dexie; queue the remote deletion for SyncService retry when offline or remote sync fails |
| Offline item/outfit write | Write to Dexie with `syncStatus: 'pending'`; flush on reconnect |
| Camera/gallery permission denied | Display inline error; offer only manual image URL entry as fallback |

---

## Authentication Flow

```
User → AuthPage
  ├─ Register: email + password (≥8 chars)
  │    ├─ supabase.auth.signUp()
  │    ├─ Success → create preference_profiles row → navigate to /wardrobe
  │    └─ Duplicate email → inline error
  ├─ Login: email + password
  │    ├─ supabase.auth.signInWithPassword()
  │    ├─ Success → loadItems() + loadOutfits() + loadAssignments() → navigate to /wardrobe
  │    └─ Invalid → inline error, no data load
  └─ Password Reset: email
       └─ supabase.auth.resetPasswordForEmail()
```

Session is persisted by Supabase Auth's built-in `localStorage` token storage. On each app load, `supabase.auth.getSession()` is called; if expired, Supabase attempts a silent refresh; on failure, the user is redirected to `/auth`.

---

## Routing

```typescript
// React Router v6
<Routes>
  <Route path="/auth"            element={<AuthPage />} />
  <Route element={<ProtectedLayout />}>
    <Route path="/"              element={<Navigate to="/wardrobe" />} />
    <Route path="/wardrobe"      element={<WardrobePage />} />
    <Route path="/outfits"       element={<OutfitsPage />} />
    <Route path="/outfits/:id"   element={<OutfitDetailPage />} />
    <Route path="/calendar"      element={<CalendarPage />} />
    <Route path="/generator"     element={<GeneratorPage />} />
    <Route path="/settings"      element={<SettingsPage />} />
  </Route>
</Routes>
```

`ProtectedLayout` checks `authStore.session`; redirects to `/auth` if null.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Credential Validation Consistency

*For any* (email, password) pair, the registration form accepts the input if and only if the email matches a valid email format AND the password has at least 8 characters.

**Validates: Requirements 1.1**

---

### Property 2: Invalid Credentials Never Grant Access

*For any* (email, password) pair that does not match an existing account, the login flow SHALL NOT issue a session token and SHALL NOT load any wardrobe data into any store.

**Validates: Requirements 1.5**

---

### Property 3: Offline Mutations Survive Reconnect Without Loss

*For any* set of item/outfit/assignment writes made while the device is offline, once internet connectivity is restored, every pending mutation SHALL be present in Supabase with its full data intact and no record SHALL be silently dropped.

**Validates: Requirements 2.4**

---

### Property 4: Last-Write-Wins Conflict Resolution

*For any* sequence of updates applied to the same Item, the final state persisted in both Dexie and Supabase SHALL equal the update with the latest `updatedAt` timestamp, regardless of the order in which updates are flushed.

**Validates: Requirements 2.5**

---

### Property 5: Item Categories Are a Closed Set

*For any* value submitted as an Item category, the system SHALL accept it if and only if it is a member of `{Top, Bottom, Dress, Footwear, Accessory, Outerwear}`.

**Validates: Requirements 3.2**

---

### Property 6: Item Save Round-Trip Preserves All Metadata

*For any* valid Item, saving it and then retrieving it from the wardrobe store SHALL return an Item whose `category`, `primaryColor`, `name`, `styleTags`, `minTemp`, `maxTemp`, `rainSuitable`, `weatherWeight`, and `imageUrl` are identical to the values provided at save time.

**Validates: Requirements 3.6**

---

### Property 7: Item Deletion Removes All Outfit References

*For any* Item that is referenced in one or more Outfits, after the Item is deleted, no Outfit SHALL resolve that Item through any associated OutfitItem record

**Validates: Requirements 3.8**

---

### Property 8: Wardrobe Filter Returns Only Matching Items

*For any* wardrobe and *any* combination of active filters (category, color, style tag, weather weight), every item returned by `filteredSortedItems` SHALL satisfy all active filter predicates simultaneously, and no item satisfying all predicates SHALL be absent from the result.

**Validates: Requirements 3.9**

---

### Property 9: Wardrobe Sort Produces Correctly Ordered Output

*For any* wardrobe and *any* sort key (`createdAt`, `updatedAt`, `category`), the items returned by `filteredSortedItems` SHALL be in non-descending order according to that key's comparator.

**Validates: Requirements 3.10**

---

### Property 10: Outfit Board Renders All Items

*For any* set of Items passed to `renderOutfitBoard`, every Item's image SHALL be drawn onto the canvas and no Item image SHALL be fully occluded by another image.

**Validates: Requirements 4.1, 4.3**

---

### Property 11: Thumbnail Determinism

For any Outfit and fixed set of Item images, calling generateThumbnail multiple times with identical Item image inputs SHALL produce byte-identical PNG outputs each time.

This validates thumbnail consistency, thumbnail cache correctness, and regeneration correctness.

**Validates: Requirements 4.4, 4.5**

---

### Property 12: Outfit Name Validation

*For any* string of length zero (empty string), saving an Outfit SHALL be rejected. *For any* string of length ≥ 1, saving an Outfit with that name SHALL succeed.

**Validates: Requirements 5.2**

---

### Property 13: Favorite Bonus Is Exactly +20

*For any* Outfit, scoring it when `isFavorite` is `true` SHALL yield a score exactly 20 points higher than scoring the same Outfit with `isFavorite` set to `false`, holding all other inputs constant.

**Validates: Requirements 8.2**

---

### Property 14: Style Tag Match Bonus Is Exactly +15 Per Match

*For any* Outfit and Preference Profile, the `styleTagMatches` component of the score SHALL equal 15 multiplied by the count of style tags that appear in both the outfit's items and the user's preferred tags.

**Validates: Requirements 8.3**

---

### Property 15: Color Match Bonus Is Exactly +10 Per Match

*For any* Outfit and Preference Profile, the `colorMatches` component of the score SHALL equal 10 multiplied by the count of items whose `primaryColor` appears in `preferredColors`.

**Validates: Requirements 8.4**

---

### Property 16: Recent Usage Penalty Is Exactly −5

*For any* Outfit containing at least one Item that was worn on the previous day, the `recentUsagePenalty` component of the score SHALL be exactly −5. *For any* Outfit containing no such Items, the penalty SHALL be 0.

**Validates: Requirements 8.5**

---

### Property 17: Suggestions Are Sorted by Descending Score with Recency Tie-Break

*For any* list of scored Outfits, `rankOutfits` SHALL return them ordered so that no Outfit appears before another with a strictly higher score, and among Outfits with equal scores, the more recently created Outfit appears first.

**Validates: Requirements 8.6, 8.7**

---

### Property 18: Temperature-Incompatible Items Are Excluded

*For any* weather data and *any* item set, `filterItemsByWeather` SHALL exclude every Item whose `minTemp` exceeds `weather.maxTemp` and every Item whose `maxTemp` is below `weather.minTemp`. No compatible Item SHALL be excluded.

**Validates: Requirements 9.3, 9.4**

---

### Property 19: Rain-Unsuitable Items Are Excluded When Raining

*For any* weather data where `isRaining` is `true`, `filterItemsByWeather` SHALL exclude every Item whose `rainSuitable` is `false`.

**Validates: Requirements 9.5**

---

### Property 20: Weather Weight Prioritization Follows Correct Precedence

*For any* weather data, `getPreferredWeatherWeight` SHALL return `Heavy` when `minTemp < 18`, `Light` when `maxTemp >= 28` and `minTemp >= 18`, and `Medium` otherwise. The Heavy rule SHALL take precedence over the Medium rule whenever both conditions could apply.

**Validates: Requirements 9.7, 9.8, 9.9, 9.10**

---

### Property 21: Color and Style Preferences Are Satisfied by All Suggestions

*For any* Preference Profile with active preferred colors and/or Style Tags and *any* compatible wardrobe, every Outfit returned by the Outfit Generator SHALL contain only Items whose `styleTags` and `primaryColor` satisfy the active preference predicates.

**Validates: Requirements 7.2**

---

### Property 22: Rejected Outfits Are Not Repeated Within a Session

*For any* generator session, *for any* sequence of rejections, no Outfit whose ID appears in `rejectedInSession` SHALL be returned as a suggestion again during the same session.

**Validates: Requirements 7.4**

---

### Property 23: Outfit Deletion Atomically Removes Calendar Assignments

*For any* Outfit assigned to any number of calendar dates, after its local deletion completes, no Outfit, associated `OutfitItem`, or `OutfitAssignment` record with that `outfitId` SHALL remain in Dexie. If offline or remote synchronization fails, the deletion SHALL remain pending for retry; after successful synchronization, no corresponding Outfit or `OutfitAssignment` SHALL remain in Supabase. Dexie SHALL never contain a partial deletion.

**Validates: Requirements 5.5**

---

### Property 24: Calendar Assignment Round-Trip

*For any* calendar date and *any* Outfit, assigning the Outfit to that date and then querying the assignment for that date SHALL return the same `outfitId`.

**Validates: Requirements 6.2, 6.3**

---

### Property 25: Calendar Assignment Removal Leaves No Record

*For any* calendar date with an existing assignment, removing the assignment SHALL result in no `OutfitAssignment` record existing for that date, and SHALL permanently delete the previous assignment record.

**Validates: Requirements 6.4**

---

### Property 26: Autotag Response Populates All Returned Fields

*For any* response from the Autotagging Service, every field present in the response (`category`, `primaryColor`, `styleTags`, `minTemp`, `maxTemp`, `rainSuitable`, `weatherWeight`) SHALL be pre-populated in the corresponding form field, and the pre-populated value SHALL equal the value returned by the service.

**Validates: Requirements 11.3**

---

### Property 27: Late Autotagging Responses Are Silently Discarded

*For any* autotagging request that has already timed out and triggered the empty-fields fallback, if a late response arrives, the state of every form field SHALL remain exactly as the user last modified it (or empty if unmodified), with no field being overwritten by the late response.

**Validates: Requirements 11.7**

---

### Property 28: Item Images Are Cached at Save Time

*For any* Item saved while the app is online, the Item's image URL SHALL be present in the Service Worker's `item-images` cache immediately after the save operation completes, so that the image is available without network access.

**Validates: Requirements 10.3**

---

### Property 29: Style Tags Are a Closed Set

*For any* value submitted as a style tag for an Item, the database SHALL reject it if it is not a member of `{Casual, Formal, Sport, Streetwear, Business, Party}`, and the application SHALL only present these values as selectable options.

**Validates: Requirements 3.4**

---

### Property 30: Preferred Colors Are a Closed Set

*For any* color value submitted as a preferred color in a Preference Profile, the system SHALL accept it if and only if it is a member of the `ColorTag` set `{Black, White, Gray, Blue, Red, Green, Brown, Beige, Pink, Purple, Yellow, Orange}`.

**Validates: Requirements 7.1**

---

### Property 31: Temperature Range Validity

*For any* Item, the system SHALL reject saving or updating it if `minTemp` is greater than `maxTemp`. *For any* valid Item, `minTemp` SHALL always be less than or equal to `maxTemp`.

**Validates: Requirements 3.3**

---

### Property 32: Outfit Non-Emptiness

*For any* Outfit creation or update operation, the system SHALL reject the operation if the resulting Outfit would have zero associated `OutfitItem` records. No persisted Outfit SHALL exist in Dexie or Supabase without at least one associated OutfitItem record.

**Validates: Requirements 5.1**

---

### Property 33: Autotagging Color Is Always a Valid ColorTag

*For any* image analyzed by the Autotagging Service, if a `primaryColor` is returned in `AutotagResult`, its value SHALL be a member of the `ColorTag` set. No free-form color string SHALL appear in `AutotagResult`.

**Validates: Requirements 11.3**

---

### Property 34: Outfit Feedback Sync Round-Trip

*For any* `OutfitFeedback` record written locally while online or offline, once sync completes, a record with the same `outfitId`, `userId`, and `feedback` value SHALL exist in the Supabase `outfit_feedback` table, and the local record's `syncStatus` SHALL be `synced`.

**Validates: Requirements 12.1** *(future recommendation system integration)*

---

## Testing Strategy

**Dual testing approach**: unit/example-based tests for specific behaviors and integration points; property-based tests for universal invariants.

### Unit and Example Tests

- Authentication flows: registration with duplicate email, login with invalid credentials, session expiry redirect.
- UI structural checks: calendar cell count, today highlight, monthly/weekly mode toggle, preference profile screen fields.
- Outfit Board layout: verify correct cell count and positioning for 1, 2, 3, and 4-item sets.
- Offline status indicator visibility when navigator.onLine is false.
- Autotagging loading indicator display and 10-second timeout fallback.

### Property-Based Tests

Each property in the Correctness Properties section maps to one property-based test using a framework such as `fast-check`. Minimum 100 iterations per test.

Tag format: `Feature: digital-wardrobe-pwa, Property {N}: {property_title}`

Key property test groups:

| Group | Properties | Generator Strategy |
|---|---|---|
| Scoring engine | 13–17 | Arbitrary Outfit + PreferenceProfile structs |
| Weather filtering | 18–20 | Arbitrary WeatherData + Item arrays |
| Item/Outfit CRUD round-trips | 6–7, 24–25 | Arbitrary valid Items and Outfits |
| Wardrobe filtering and sorting | 8–9 | Arbitrary wardrobes with random filter combos |
| Outfit Board rendering | 10–11 | Arbitrary item arrays (1–8 items) |
| Generator session invariants | 21–22 | Arbitrary preference profiles and rejection sequences |
| Sync and conflict resolution | 3–4 | Arbitrary mutation sequences with timestamps |
| Autotagging field mapping | 26–27, 33 | Arbitrary AutotagResult structs and timing scenarios |
| Closed-set validation | 5, 29, 30 | Arbitrary strings including out-of-set values |
| Invariants and non-emptiness | 31, 32 | Arbitrary Item temperature pairs; Outfit item arrays |

### Integration Tests

- Supabase Auth: registration, login, session refresh, password reset (1–2 examples each).
- Supabase DB sync: add/edit/delete item with sync verification.
- OpenWeatherMap API: successful fetch, timeout fallback, permission-denied fallback.
- PWA installability: Web App Manifest validity check, Service Worker registration smoke test.
- Offline → reconnect flush: simulate offline writes, restore connection, verify Supabase state.
- Outfit feedback sync: write a feedback record offline and verify it appears in Supabase after reconnect.
