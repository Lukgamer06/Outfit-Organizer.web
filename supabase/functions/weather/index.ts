import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const authorization = request.headers.get('Authorization')
  if (!supabaseUrl || !supabaseAnonKey || !authorization) {
    return new Response('Unauthorized', {
      status: 401,
      headers: corsHeaders,
    })
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authorization } },
  })
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return new Response('Unauthorized', {
      status: 401,
      headers: corsHeaders,
    })
  }

  const apiKey = Deno.env.get('OPENWEATHERMAP_KEY')
  if (!apiKey) {
    return new Response('Server API configuration missing', {
      status: 500,
      headers: corsHeaders,
    })
  }

  let body: { lat?: unknown; lon?: unknown }
  try {
    body = await request.json()
  } catch {
    return new Response('Invalid JSON', { status: 400, headers: corsHeaders })
  }
  if (
    typeof body.lat !== 'number' ||
    !Number.isFinite(body.lat) ||
    typeof body.lon !== 'number' ||
    !Number.isFinite(body.lon)
  ) {
    return new Response('Invalid coordinates', {
      status: 400,
      headers: corsHeaders,
    })
  }

  const url = new URL('https://api.openweathermap.org/data/2.5/weather')
  url.search = new URLSearchParams({
    lat: String(body.lat),
    lon: String(body.lon),
    units: 'metric',
    appid: apiKey,
  }).toString()

  const response = await fetch(url)
  if (!response.ok) {
    return new Response('Weather API error', {
      status: 502,
      headers: corsHeaders,
    })
  }

  const payload = await response.json()
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
})
