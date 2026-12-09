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

  const geminiKey = Deno.env.get('GEMINI_API_KEY')
  if (!geminiKey) {
    return new Response('Server API configuration missing', {
      status: 500,
      headers: corsHeaders,
    })
  }

  let body: { mimeType?: unknown; data?: unknown }
  try {
    body = await request.json()
  } catch {
    return new Response('Invalid JSON', { status: 400, headers: corsHeaders })
  }
  if (
    typeof body.mimeType !== 'string' ||
    !body.mimeType.startsWith('image/') ||
    typeof body.data !== 'string' ||
    body.data.length === 0
  ) {
    return new Response('Invalid image payload', {
      status: 400,
      headers: corsHeaders,
    })
  }

  const prompt = `Analyze the clothing item in the image and return one JSON object only, with no markdown or extra text.
Use only these exact enum values:
category: Top, Bottom, Dress, Footwear, Accessory, Outerwear
primaryColor: Black, White, Gray, Blue, Red, Green, Brown, Beige, Pink, Purple, Yellow, Orange
styleTags: any array using only Casual, Formal, Sport, Streetwear, Business, Party
weatherWeight: Light, Medium, Heavy
Also return minTemp and maxTemp as numbers in Celsius, and rainSuitable as a boolean.
Return exactly these keys: category, primaryColor, styleTags, minTemp, maxTemp, rainSuitable, weatherWeight.
If a value cannot be determined, choose the closest suitable value from the allowed enums.`

  const response = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: body.mimeType,
                  data: body.data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              category: {
                type: 'STRING',
                enum: [
                  'Top',
                  'Bottom',
                  'Dress',
                  'Footwear',
                  'Accessory',
                  'Outerwear',
                ],
              },
              primaryColor: {
                type: 'STRING',
                enum: [
                  'Black',
                  'White',
                  'Gray',
                  'Blue',
                  'Red',
                  'Green',
                  'Brown',
                  'Beige',
                  'Pink',
                  'Purple',
                  'Yellow',
                  'Orange',
                ],
              },
              styleTags: {
                type: 'ARRAY',
                items: {
                  type: 'STRING',
                  enum: [
                    'Casual',
                    'Formal',
                    'Sport',
                    'Streetwear',
                    'Business',
                    'Party',
                  ],
                },
              },
              minTemp: { type: 'NUMBER' },
              maxTemp: { type: 'NUMBER' },
              rainSuitable: { type: 'BOOLEAN' },
              weatherWeight: {
                type: 'STRING',
                enum: ['Light', 'Medium', 'Heavy'],
              },
            },
            required: [
              'category',
              'primaryColor',
              'styleTags',
              'minTemp',
              'maxTemp',
              'rainSuitable',
              'weatherWeight',
            ],
          },
        },
      }),
    },
  )

  if (!response.ok) {
    return new Response('Gemini API error', {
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
