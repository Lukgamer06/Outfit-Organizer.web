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
  occasion_filters  TEXT[] NOT NULL DEFAULT '{}',
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE outfit_feedback (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  outfit_id  UUID NOT NULL REFERENCES outfits(id) ON DELETE CASCADE,
  feedback   BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
