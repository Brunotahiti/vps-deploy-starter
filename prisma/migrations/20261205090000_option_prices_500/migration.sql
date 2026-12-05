-- Tarif des options : 500 F CFP par mois chacune. Un prix déjà réglé depuis la console n'est pas modifié.
INSERT INTO "option_prices" ("option", "monthly", "updated_at") VALUES
  ('stock', 500, NOW()),
  ('digital', 500, NOW()),
  ('team', 500, NOW()),
  ('stats', 500, NOW()),
  ('continuity', 500, NOW()),
  ('ai', 500, NOW()),
  ('hygiene', 500, NOW()),
  ('accounts', 500, NOW()),
  ('marketing', 500, NOW()),
  ('screens', 500, NOW()),
  ('catering', 500, NOW()),
  ('bar', 500, NOW()),
  ('wine', 500, NOW()),
  ('advanced', 500, NOW())
ON CONFLICT ("option") DO UPDATE SET "monthly" = 500, "updated_at" = NOW()
WHERE "option_prices"."monthly" IS NULL;
