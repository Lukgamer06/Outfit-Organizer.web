# Digital Wardrobe PWA

React 18 + TypeScript + Vite PWA for a local-first wardrobe, outfit planning, weather suggestions and AI autotagging.

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Install dependencies with `npm install`.
4. Start the app with `npm run dev`.

External provider keys must not be placed in Vite environment variables:

- `GEMINI_API_KEY`: secret for the `gemini-autotag` Supabase Edge Function.
- `OPENWEATHERMAP_KEY`: secret for the `weather` Supabase Edge Function.

Deploy the Edge Functions and set their secrets:

```bash
supabase functions deploy gemini-autotag
supabase functions deploy weather
supabase secrets set GEMINI_API_KEY=<rotated-gemini-key>
supabase secrets set OPENWEATHERMAP_KEY=<rotated-openweather-key>
```

Apply database migrations before deploying:

```bash
supabase db push
```
