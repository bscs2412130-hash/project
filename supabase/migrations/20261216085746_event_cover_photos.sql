/*
# Event cover photos

1. Purpose
Events currently show plain gradient placeholders. Set real cover photos on the
five seeded events so Discover cards and event pages look complete.

2. Data
- Spring Fusion Concert 2027 → concert stage photo
- Inter-Uni Football Final → football match photo
- Future Leaders Startup Bootcamp → startup workshop photo
- Autumn Food Carnival 2026 → food carnival photo
- Women in Tech — Leadership Summit 2027 → woman speaker photo
Idempotent: sets cover_url only for these exact names.

3. Security
No schema or policy changes.
*/

UPDATE public.events SET cover_url = 'https://images.pexels.com/photos/4218027/pexels-photo-4218027.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'
WHERE name = 'Spring Fusion Concert 2027';

UPDATE public.events SET cover_url = 'https://images.pexels.com/photos/32285250/pexels-photo-32285250.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'
WHERE name = 'Inter-Uni Football Final';

UPDATE public.events SET cover_url = 'https://images.pexels.com/photos/7413910/pexels-photo-7413910.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'
WHERE name = 'Future Leaders Startup Bootcamp';

UPDATE public.events SET cover_url = 'https://images.pexels.com/photos/2909661/pexels-photo-2909661.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'
WHERE name = 'Autumn Food Carnival 2026';

UPDATE public.events SET cover_url = 'https://images.pexels.com/photos/8730787/pexels-photo-8730787.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'
WHERE name = 'Women in Tech — Leadership Summit 2027';
