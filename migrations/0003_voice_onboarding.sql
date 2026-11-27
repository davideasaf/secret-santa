-- Voice-first bilingual onboarding state per member

CREATE TABLE IF NOT EXISTS member_onboarding (
  member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  preferred_lang TEXT NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'es')),
  is_kid INTEGER NOT NULL DEFAULT 0,
  answers_json TEXT NOT NULL DEFAULT '{}',
  completed_at TEXT,
  updated_at TEXT NOT NULL
);
