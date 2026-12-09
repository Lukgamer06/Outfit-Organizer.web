# Implementation Plan: Digital Wardrobe PWA

## Overview

Implement the Digital Wardrobe PWA incrementally, starting with the project scaffold and shared types, then layering in the persistence tier (Dexie + Supabase), state stores (Zustand), pure engines (scoring, weather filtering, outfit board), UI pages and components, and finally the PWA and Service Worker configuration. Property-based tests with fast-check are added alongside each engine and store.

---

## Tasks

- [x] 1. Scaffold project and shared types
  - [x] 1.1 Initialize Vite + React 18 + TypeScript project with ESLint and Prettier
    - Run `npm create vite@latest` with the `react-ts` template; add `eslint`, `prettier`, and `@typescript-eslint` packages
    - Add path aliases (`@/` → `src/`) in `tsconfig.json` and `vite.config.ts`
    - _Requirements: 10.1_

  - [x] 1.2 Write all shared TypeScript types in `src/types/index.ts`
    - Declare `ItemCategory`, `StyleTag`, `WeatherWeight`, `ColorTag`, `SyncStatus` union types
    - Declare `Item`, `Outfit`, `OutfitItem`, `OutfitAssignment`, `PreferenceProfile`, `WeatherData`, `AutotagResult`, `OutfitScore`, `OutfitFeedback` interfaces exactly as specified in the design
    - Validation rule comment: `minTemp ≤ maxTemp` per design
    - _Requirements: 3.2, 3.3, 3.4, 3.5_

- [x] 2. Local persistence layer (Dexie)
  - [x] 2.1 Create Dexie database class in `src/db/dexie.ts`
    - Define `WardrobeDB extends Dexie` with version 1 schema: `items`, `outfits`, `outfitItems`, `assignments`, `preferences`, `imageBlobs`, `outfitFeedback` tables with the indexes specified in the design
    - Export the `db` singleton
    - _Requirements: 2.3, 10.2_

  - [x] 2.2 Write property test for Dexie round-trip (Property 6)
    - **Property 6: Item Save Round-Trip Preserves All Metadata**
    - **Validates: Requirements 3.6**
    - Use fast-check arbitraries to generate valid `Item` objects; write then read back and assert field equality

- [x] 3. Supabase client and schema
  - [x] 3.1 Create Supabase client singleton in `src/services/supabase.ts`
    - Initialize with env vars `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
    - Export typed `supabase` client
    - _Requirements: 1.2, 2.1_

  - [x] 3.2 Write SQL migration file `supabase/migrations/001_initial_schema.sql`
    - Implement the full PostgreSQL schema from the design: `items`, `outfits`, `outfit_items`, `outfit_assignments`, `preference_profiles`, `outfit_feedback` tables
    - Include all CHECK constraints, `valid_temp_range`, `<@` array subset constraints, `UNIQUE (user_id, date)` on `outfit_assignments`
    - Enable RLS and create all six ownership policies from the design
    - _Requirements: 1.5, 2.1, 3.3, 3.4, 5.5_

- [x] 4. SyncService
  - [x] 4.1 Implement `SyncService` in `src/services/syncService.ts`
    - Implement `writeItem`, `writeOutfit`, `writeAssignment`, `deleteEntity`, `writeFeedback` — each writes locally to Dexie with `syncStatus: 'pending'` then upserts to Supabase asynchronously
    - Implement `flushPending` — query all tables for `syncStatus === 'pending'`; upsert to Supabase; on success mark `synced`; on second failure after one retry leave as `pending`
    - Implement `startBackgroundSync` — listen to `window.addEventListener('online', ...)` and call `flushPending`
    - Conflict resolution: compare `updatedAt`; if remote is newer, retain remote and update local to `synced`
    - _Requirements: 2.1, 2.4, 2.5_

  - [x]* 4.2 Write property test for last-write-wins conflict resolution (Property 4)
    - **Property 4: Last-Write-Wins Conflict Resolution**
    - **Validates: Requirements 2.5**
    - Generate arbitrary sequences of Item updates with varying `updatedAt` timestamps; assert final persisted state equals the update with the latest timestamp

  - [x]* 4.3 Write property test for offline mutations sync round-trip (Property 3)
    - **Property 3: Offline Mutations Survive Reconnect Without Loss**
    - **Validates: Requirements 2.4**
    - Generate arbitrary sets of pending item/outfit/assignment writes; simulate flush and assert every record appears in the Supabase mock with no drops

- [x] 5. Pure engine — scoring
  - [x] 5.1 Implement `scoreOutfit` and `rankOutfits` in `src/lib/scoring.ts`
    - Implement exactly as specified: favorite +20, colorMatches ×10, styleTagMatches ×15, recentUsagePenalty −5
    - Tie-break by `createdAt` descending
    - Accept `outfitItemsMap: Map<string, string[]>` (no `itemIds` on `Outfit`)
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7_

  - [x]* 5.2 Write property test for favorite bonus (Property 13)
    - **Property 13: Favorite Bonus Is Exactly +20**
    - **Validates: Requirements 8.2**

  - [x]* 5.3 Write property test for style tag match bonus (Property 14)
    - **Property 14: Style Tag Match Bonus Is Exactly +15 Per Match**
    - **Validates: Requirements 8.3**

  - [x]* 5.4 Write property test for color match bonus (Property 15)
    - **Property 15: Color Match Bonus Is Exactly +10 Per Match**
    - **Validates: Requirements 8.4**

  - [x]* 5.5 Write property test for recent usage penalty (Property 16)
    - **Property 16: Recent Usage Penalty Is Exactly −5**
    - **Validates: Requirements 8.5**

  - [x]* 5.6 Write property test for ranking order (Property 17)
    - **Property 17: Suggestions Are Sorted by Descending Score with Recency Tie-Break**
    - **Validates: Requirements 8.6, 8.7**

- [x] 6. Pure engine — weather filtering
  - [x] 6.1 Implement `filterItemsByWeather`, `getPreferredWeatherWeight`, and `prioritizeByWeatherWeight` in `src/lib/weatherFilter.ts`
    - Implement exactly as specified: temperature range exclusion, rain exclusion, Heavy < 18°C / Light ≥ 28°C / Medium otherwise
    - Heavy rule takes precedence when minTemp < 18 and maxTemp is 18–27
    - _Requirements: 9.3, 9.4, 9.5, 9.7, 9.8, 9.9, 9.10_

  - [x]* 6.2 Write property test for temperature exclusion (Property 18)
    - **Property 18: Temperature-Incompatible Items Are Excluded**
    - **Validates: Requirements 9.3, 9.4**

  - [x]* 6.3 Write property test for rain exclusion (Property 19)
    - **Property 19: Rain-Unsuitable Items Are Excluded When Raining**
    - **Validates: Requirements 9.5**

  - [x]* 6.4 Write property test for weather weight precedence (Property 20)
    - **Property 20: Weather Weight Prioritization Follows Correct Precedence**
    - **Validates: Requirements 9.7, 9.8, 9.9, 9.10**

- [x] 7. Checkpoint — core engines verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Zustand stores — auth and preferences
  - [x] 8.1 Implement `authStore` in `src/stores/authStore.ts`
    - Expose `session`, `signUp`, `signIn`, `signOut`, `resetPassword`, `loadSession`
    - On `signUp` success: create `preference_profiles` row via Supabase; navigate to `/wardrobe`
    - On session expiry: redirect to `/auth`; clear Zustand state; retain Dexie data
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_

  - [x]* 8.2 Write property test for credential validation (Property 1)
    - **Property 1: Credential Validation Consistency**
    - **Validates: Requirements 1.1**
    - Generate arbitrary (email, password) pairs; assert acceptance iff email is valid format AND password length ≥ 8

  - [x]* 8.3 Write property test for invalid credentials (Property 2)
    - **Property 2: Invalid Credentials Never Grant Access**
    - **Validates: Requirements 1.5**

  - [x] 8.4 Implement `preferencesStore` in `src/stores/preferencesStore.ts`
    - Expose `profile`, `loadPreferences`, `savePreferences`; persist via SyncService
    - Validate that all submitted `preferredColors` are members of `ColorTag`
    - _Requirements: 7.1, 7.2_

  - [x]* 8.5 Write property test for preferred colors closed set (Property 30)
    - **Property 30: Preferred Colors Are a Closed Set**
    - **Validates: Requirements 7.1**

- [x] 9. Zustand stores — wardrobe
  - [x] 9.1 Implement `wardrobeStore` in `src/stores/wardrobeStore.ts`
    - Expose `items`, `filters`, `sortKey`, `hydrated`, `loadItems`, `addItem`, `updateItem`, `deleteItem`, `setFilters`, `setSortKey`
    - `addItem`: validate `minTemp ≤ maxTemp` and category/styleTag membership before writing
    - `filteredSortedItems` getter applies all active `FilterState` predicates; sort by `sortKey`
    - On `deleteItem`: cascade delete `outfitItems` rows in Dexie; call SyncService `deleteEntity`
    - _Requirements: 3.6, 3.7, 3.8, 3.9, 3.10_

  - [x]* 9.2 Write property test for wardrobe filter correctness (Property 8)
    - **Property 8: Wardrobe Filter Returns Only Matching Items**
    - **Validates: Requirements 3.9**

  - [x]* 9.3 Write property test for wardrobe sort order (Property 9)
    - **Property 9: Wardrobe Sort Produces Correctly Ordered Output**
    - **Validates: Requirements 3.10**

  - [x]* 9.4 Write property test for item category closed set (Property 5)
    - **Property 5: Item Categories Are a Closed Set**
    - **Validates: Requirements 3.2**

  - [x]* 9.5 Write property test for temperature range validity (Property 31)
    - **Property 31: Temperature Range Validity**
    - **Validates: Requirements 3.3**

  - [x]* 9.6 Write property test for item deletion removes outfit references (Property 7)
    - **Property 7: Item Deletion Removes All Outfit References**
    - **Validates: Requirements 3.8**

- [x] 10. Zustand stores — outfit and calendar
  - [x] 10.1 Implement `outfitStore` in `src/stores/outfitStore.ts`
    - Expose `outfits`, `rejectedInSession`, `loadOutfits`, `createOutfit`, `updateOutfit`, `deleteOutfit`, `toggleFavorite`, `clearRejectedSession`
    - `createOutfit` and `updateOutfit`: reject if the resulting `OutfitItem` count would be zero
    - Persist outfit membership through `outfitItems` in the same Dexie transaction and synchronize it via SyncService
    - `deleteOutfit`: atomically delete the outfit, related `outfitItems`, and assignments in Dexie; enqueue remote deletion through SyncService, retaining it for retry when offline or remote sync fails
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

  - [x]* 10.2 Write property test for outfit non-emptiness (Property 32)
    - **Property 32: Outfit Non-Emptiness**
    - **Validates: Requirements 5.1**

  - [x]* 10.3 Write property test for outfit name validation (Property 12)
    - **Property 12: Outfit Name Validation**
    - **Validates: Requirements 5.2**

  - [x]* 10.4 Write property test for outfit deletion atomicity (Property 23)
    - **Property 23: Outfit Deletion Atomically Removes Calendar Assignments**
    - **Validates: Requirements 5.5**

  - [x] 10.5 Implement `calendarStore` in `src/stores/calendarStore.ts`
    - Expose `mode`, `assignments`, `viewDate`, `loadAssignments`, `assignOutfit`, `removeAssignment`, `setMode`, `setViewDate`
    - `assignOutfit` upserts via SyncService (replaces any existing assignment for that date)
    - `removeAssignment` hard-deletes the record — no historical record retained
    - _Requirements: 6.2, 6.3, 6.4_

  - [x]* 10.6 Write property test for calendar round-trip (Property 24)
    - **Property 24: Calendar Assignment Round-Trip**
    - **Validates: Requirements 6.2, 6.3**

  - [x]* 10.7 Write property test for calendar removal leaves no record (Property 25)
    - **Property 25: Calendar Assignment Removal Leaves No Record**
    - **Validates: Requirements 6.4**

- [x] 11. Zustand store — generator
  - [x] 11.1 Implement `generatorStore` in `src/stores/generatorStore.ts`
    - Expose `suggestions`, `weatherData`, `weatherError`, `isGenerating`, `generateSuggestions`, `rejectSuggestion`, `acceptSuggestion`
    - `generateSuggestions`: request geolocation → fetch weather → `filterItemsByWeather` → `prioritizeByWeatherWeight` → `rankOutfits` with preference scoring → exclude `rejectedInSession` outfits
    - On weather timeout/error: generate without filter; set `weatherError`
    - On location denied: generate without filter; set `weatherError: 'denied'`
    - `rejectSuggestion`: add outfit ID to `rejectedInSession`; return next non-rejected suggestion
    - `acceptSuggestion`: require `save` or `assign` action; call appropriate store action
    - _Requirements: 7.2, 7.3, 7.4, 7.5, 9.1, 9.2, 9.11, 9.12, 9.13, 9.14_

  - [x]* 11.2 Write property test for preference filter satisfaction (Property 21)
    - **Property 21: Color and Style Preferences Are Satisfied by All Suggestions**
    - **Validates: Requirements 7.2**

  - [x]* 11.3 Write property test for rejected outfits not repeated (Property 22)
    - **Property 22: Rejected Outfits Are Not Repeated Within a Session**
    - **Validates: Requirements 7.4**

- [x] 12. Checkpoint — stores and engines verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. External services
  - [x] 13.1 Implement `WeatherService` in `src/services/weatherService.ts`
    - `fetchWeather(lat, lon)`: call OpenWeatherMap `/data/2.5/weather` with `units=metric`; map `main.temp_min`, `main.temp_max`, `main.temp`, `weather[0].main === 'Rain'`; reject with `WeatherFetchError` on timeout (5 s), API error, or network error
    - _Requirements: 9.2, 9.12, 9.13_

  - [x] 13.2 Implement AutotagService in src/services/autotagService.ts

    - Use Google Gemini Vision (Gemini Flash) as the autotagging provider.
    - Read API key from environment variables.
    - analyze(imageFile):
      - Convert image to base64.
      - Send image to Gemini Vision API.
      - Use a prompt that restricts outputs to the project's allowed enums.

    Allowed ItemCategory:
    - Top
    - Bottom
    - Dress
    - Footwear
    - Accessory
    - Outerwear

    Allowed ColorTag:
    - Black
    - White
    - Gray
    - Blue
    - Red
    - Green
    - Brown
    - Beige
    - Pink
    - Purple
    - Yellow
    - Orange

    Allowed StyleTag:
    - Casual
    - Formal
    - Sport
    - Streetwear
    - Business
    - Party

    Allowed WeatherWeight:
    - Light
    - Medium
    - Heavy

    - Gemini MUST return JSON only.

    Expected JSON:

    {
      "category": "Top",
      "primaryColor": "Blue",
      "styleTags": ["Casual"],
      "weatherWeight": "Light",
      "rainSuitable": true
    }

    - Validate the response.
    - Normalize colors to ColorTag values.
    - Reject invalid enum values.
    - Wrap the request with AbortController.
    - Throw AutotagTimeoutError after 10 seconds.
    - Return a valid AutotagResult.

    - _Requirements: 11.1, 11.2, 11.3, 11.6_

  - [x]* 13.3 Write property test for autotag color is valid ColorTag (Property 33)
    - **Property 33: Autotagging Color Is Always a Valid ColorTag**
    - **Validates: Requirements 11.3**

  - [x]* 13.4 Write property test for autotag response populates all fields (Property 26)
    - **Property 26: Autotag Response Populates All Returned Fields**
    - **Validates: Requirements 11.3**

- [x] 14. Hooks
  - [x] 14.1 Implement `useOnlineStatus` in `src/hooks/useOnlineStatus.ts`
    - Subscribe to `window` online/offline events; return `boolean`
    - _Requirements: 10.4_

  - [x] 14.2 Implement `useGeolocation` in `src/hooks/useGeolocation.ts`
    - Call `navigator.geolocation.getCurrentPosition`; return `{ lat, lon }` or `{ error: 'denied' | 'unavailable' }`
    - _Requirements: 9.1, 9.14_

  - [x] 14.3 Implement `useAutotagging` in `src/hooks/useAutotagging.ts`
    - Track `requestId` counter; discard any response whose `requestId` doesn't match the latest; expose `analyze`, `isLoading`, `result`, `error`
    - _Requirements: 11.2, 11.6, 11.7_

  - [x]* 14.4 Write property test for late autotag responses discarded (Property 27)
    - **Property 27: Late Autotagging Responses Are Silently Discarded**
    - **Validates: Requirements 11.7**

- [x] 15. Outfit Board canvas engine
  - [x] 15.1 Implement `renderOutfitBoard` and `generateThumbnail` in `src/lib/outfitBoard.ts`
    - Implement `computeLayout` for 1, 2, 3, and 4+ items as specified in the design; draw each image with center-crop semantics using `drawImage`
    - `generateThumbnail`: create off-screen `<canvas>` at 160×160 and return `toDataURL('image/png')`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_

  - [x]* 15.2 Write property test for outfit board renders all items (Property 10)
    - **Property 10: Outfit Board Renders All Items**
    - **Validates: Requirements 4.1, 4.3**
    - Generate arbitrary item arrays of length 1–8; assert every item image is drawn (spy on `drawImage` call count)

  - [x]* 15.3 Write property test for thumbnail determinism (Property 11)
    - **Property 11: Thumbnail Determinism**
    - **Validates: Requirements 4.4, 4.5**
    - Generate fixed item image inputs; call `generateThumbnail` twice and assert byte-identical PNG output

- [x] 16. Shared UI components
  - [x] 16.1 Implement common components in `src/components/common/`
    - Create `Button`, `Input`, `Modal`, `Spinner`, `Badge` components with TypeScript props
    - _Requirements: (supporting all features)_

  - [x] 16.2 Implement `OutfitBoard` and `BoardThumbnail` components in `src/components/board/`
    - `OutfitBoard`: renders onto an HTML5 `<canvas>` using `renderOutfitBoard`; fires `onRender(dataUrl)` callback after draw; defaults `width=600`, `height=600`
    - `BoardThumbnail`: wraps `OutfitBoard` at 160×160
    - _Requirements: 4.1, 4.2, 4.3, 4.4_

- [x] 17. Auth page
  - [x] 17.1 Implement `AuthPage` in `src/pages/AuthPage.tsx`
    - Render tabs for Register, Login, and Password Reset
    - Register: email + password (≥ 8 chars) with inline validation; display "Email already in use" on duplicate; call `authStore.signUp`
    - Login: call `authStore.signIn`; display "Invalid email or password" on failure
    - Password Reset: call `authStore.resetPassword`; display confirmation
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_

- [x] 18. Routing and protected layout
  - [x] 18.1 Set up React Router v6 routes in `src/App.tsx`
    - Implement all routes as specified in the design: `/auth`, `/wardrobe`, `/outfits`, `/outfits/:id`, `/calendar`, `/generator`, `/settings`
    - Implement `ProtectedLayout` that checks `authStore.session` and redirects to `/auth` if null
    - _Requirements: 1.6_

- [x] 19. Wardrobe page and components
  - [x] 19.1 Implement wardrobe components in `src/components/wardrobe/`
    - `ItemCard`: displays image thumbnail, category badge, name; delete button
    - `ItemGrid`: renders a responsive grid of `ItemCard`s
    - `FilterBar`: renders category, color, style tag, and weather weight multi-select filters; calls `wardrobeStore.setFilters`
    - `SortBar`: renders sort key selector; calls `wardrobeStore.setSortKey`
    - _Requirements: 3.9, 3.10_

  - [x] 19.2 Implement `ItemForm` component in `src/components/wardrobe/ItemForm.tsx`
    - Camera/gallery picker (falls back to URL input if permission denied)
    - All metadata fields: category select, primary color select, name text, style tags multi-check, minTemp/maxTemp number inputs, rain suitability toggle, weather weight select
    - "Autotag with AI" button: triggers `useAutotagging.analyze`; shows `Spinner` while loading; pre-populates fields on success; shows notification on timeout
    - Per-field accept/edit/clear controls for autotag suggestions
    - Validates `minTemp ≤ maxTemp` before submit
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7_

  - [x] 19.3 Implement `WardrobePage` in `src/pages/WardrobePage.tsx`
    - Load items on mount via `wardrobeStore.loadItems`
    - Render `FilterBar`, `SortBar`, and `ItemGrid` from `filteredSortedItems`
    - FAB to open `ItemForm` modal for adding a new item
    - Click on `ItemCard` opens `ItemForm` in edit mode
    - Offline indicator banner from `useOnlineStatus`
    - [x] Persist selected images in Dexie `imageBlobs` and synchronize them through the provisioned `wardrobe-item-images` Supabase Storage bucket
    - _Requirements: 3.6, 3.7, 3.8, 3.9, 3.10, 10.4_

- [x] 20. Outfits pages and components
  - [x] 20.1 Implement outfit components in `src/components/outfit/`
    - `OutfitCard`: shows `BoardThumbnail`, name, favorite star toggle; delete button
    - `OutfitGrid`: responsive grid of `OutfitCard`s
    - `OutfitForm`: item multi-selector from wardrobe, name input, `OutfitBoard` live preview; validates non-empty item selection; saves via `outfitStore.createOutfit` or `updateOutfit`
    - _Requirements: 5.1, 5.2, 5.3, 5.6_

  - [x] 20.2 Implement `OutfitsPage` in `src/pages/OutfitsPage.tsx`
    - Load outfits on mount; render `OutfitGrid`; FAB to open `OutfitForm` modal
    - _Requirements: 5.3_

  - [x] 20.3 Implement `OutfitDetailPage` in `src/pages/OutfitDetailPage.tsx`
    - Display full-size `OutfitBoard`; item list; edit/delete controls; favorite toggle
    - _Requirements: 5.4, 5.6_

- [X] 21. Calendar page and components
  - [x] 21.1 Implement calendar components in `src/components/calendar/`
    - `CalendarCell`: shows date number, today highlight, `BoardThumbnail` if assignment exists; `onSelect` callback; props as specified in design
    - `CalendarMonth`: 7-column grid of `CalendarCell`s for the view month
    - `CalendarWeek`: single-row week view of 7 `CalendarCell`s
    - _Requirements: 6.1, 6.3, 6.5, 6.6_

  - [x] 21.2 Implement `CalendarPage` in `src/pages/CalendarPage.tsx`
    - Load assignments on mount; render month/week toggle; render `CalendarMonth` or `CalendarWeek` based on `calendarStore.mode`
    - On cell select: open outfit picker modal; call `calendarStore.assignOutfit`; show remove assignment button for assigned dates
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

- [x] 22. Generator page and components
  - [x] 22.1 Implement generator components in `src/components/generator/`
    - `WeatherBanner`: displays location, minTemp, maxTemp, precipitation; or error message if weather unavailable / location denied
    - `SuggestionCard`: shows `OutfitBoard`, outfit name, accept/reject buttons; accept opens modal requiring save-as-name or assign-to-date
    - `PreferencesForm`: color multi-select and style tag multi-check; wired to `preferencesStore`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 9.12, 9.13, 9.14_

  - [x] 22.2 Implement `GeneratorPage` in `src/pages/GeneratorPage.tsx`
    - "Generate Suggestions" button triggers `generatorStore.generateSuggestions`
    - Show `Spinner` while `isGenerating`; render `WeatherBanner` with weather state; render `SuggestionCard` for top suggestion
    - On reject: call `rejectSuggestion` and advance to next
    - On accept: show save/assign modal; call `acceptSuggestion`
    - If no items match filters: display "No matching items" message with filter-broadening prompt
    - _Requirements: 7.2, 7.3, 7.4, 7.5, 9.1, 9.11, 9.12, 9.13, 9.14_

- [x] 23. Settings page
  - [x] 23.1 Implement `SettingsPage` in `src/pages/SettingsPage.tsx`
    - Embed `PreferencesForm` for editing the Preference Profile
    - Sign out button calling `authStore.signOut`
    - _Requirements: 7.1_

- [X] 24. PWA configuration
  - [x] 24.1 Configure `vite-plugin-pwa` in `vite.config.ts`
    - Set `registerType: 'autoUpdate'`; configure Workbox runtime caching: `CacheFirst` for Supabase Storage image URLs (500 entries, 30-day expiry); `NetworkFirst` for OpenWeatherMap with `networkTimeoutSeconds: 5`
    - Add Web App Manifest with `name`, `short_name`, `theme_color`, `background_color`, `display: 'standalone'`, `orientation: 'portrait'`, and icons as specified in the design
    - _Requirements: 10.1, 10.2, 10.3, 10.5_

  - [x] 24.2 Implement Service Worker bootstrap in `src/sw/service-worker.ts`
    - Register Workbox strategies matching the `vite.config.ts` runtime caching declarations
    - _Requirements: 10.1, 10.3, 10.5_

  - [x]* 24.3 Write property test for item images cached at save time (Property 28)
    - **Property 28: Item Images Are Cached at Save Time**
    - **Validates: Requirements 10.3**

- [x] 25. Outfit feedback scaffolding
  - [x] 25.1 Wire `OutfitFeedback` write path in `outfitStore.ts` and `SyncService`
    - Add `submitFeedback(outfitId, positive: boolean)` action to `outfitStore`; call `syncService.writeFeedback`; log to Dexie `outfitFeedback` table with `syncStatus: 'pending'`
    - _Requirements: (future recommendation system)_

  - [x] 25.2 Write property test for feedback sync round-trip (Property 34)
    - **Property 34: Outfit Feedback Sync Round-Trip**
    - **Validates: Requirements 12.1**

- [x] 26. Final checkpoint — full suite verified
  - Ensure all tests pass, ask the user if questions arise.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Property tests use `fast-check` with a minimum of 100 iterations per test.
- Each property task references its property number and the validating requirements clause.
- Checkpoint tasks are integration gates; all prior tests must pass before proceeding.
- The `OutfitFeedback` table is scaffolded but not consumed by the recommendation engine in v1.
- Supabase env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_OPENWEATHERMAP_KEY`) must be set in `.env.local` before the app starts.
- The `outfit_items` junction table is the source of truth for outfit membership; there is no `itemIds` array on the `Outfit` type.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "3.1", "3.2"] },
    { "id": 2, "tasks": ["2.2", "4.1", "5.1", "6.1"] },
    { "id": 3, "tasks": ["4.2", "4.3", "5.2", "5.3", "5.4", "5.5", "5.6", "6.2", "6.3", "6.4", "14.1", "14.2"] },
    { "id": 4, "tasks": ["8.1", "9.1", "13.1", "13.2", "15.1"] },
    { "id": 5, "tasks": ["8.2", "8.3", "8.4", "9.2", "9.3", "9.4", "9.5", "9.6", "10.1", "13.3", "13.4", "14.3", "15.2", "15.3"] },
    { "id": 6, "tasks": ["8.5", "10.2", "10.3", "10.4", "10.5", "14.4", "16.1"] },
    { "id": 7, "tasks": ["10.6", "10.7", "11.1", "16.2"] },
    { "id": 8, "tasks": ["11.2", "11.3", "17.1", "18.1"] },
    { "id": 9, "tasks": ["19.1", "19.2", "20.1", "21.1", "22.1", "23.1"] },
    { "id": 10, "tasks": ["19.3", "20.2", "20.3", "21.2", "22.2", "24.1"] },
    { "id": 11, "tasks": ["24.2", "25.1"] },
    { "id": 12, "tasks": ["24.3", "25.2"] }
  ]
}
```
