/*
# UniPass seed data — universities, categories

1. Seed rows
- Universities: SZABIST, IBA, IoBM with approved email domains, descriptions.
- Event categories: Cultural, Sports, Technical, Music, Business, Food, Society, Workshop.

2. Security
- No policy changes.
*/

INSERT INTO public.universities (name, email_domains, description) VALUES
  ('SZABIST', ARRAY['szabist.pk','szabist-isb.edu.pk'], 'Shaheed Zulfikar Ali Bhutto Institute of Science and Technology'),
  ('IBA', ARRAY['iba.edu.pk'], 'Institute of Business Administration, Karachi'),
  ('IoBM', ARRAY['iobm.edu.pk'], 'Institute of Business Management')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.event_categories (name, slug) VALUES
  ('Cultural', 'cultural'),
  ('Sports', 'sports'),
  ('Technical', 'technical'),
  ('Music', 'music'),
  ('Business', 'business'),
  ('Food', 'food'),
  ('Society', 'society'),
  ('Workshop', 'workshop')
ON CONFLICT (name) DO NOTHING;