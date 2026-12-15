/*
# Notification delivery policies

1. Problem
The `notifications` table had only a SELECT policy. Every INSERT from the app
(admin approving a student/organizer, suspension notices) failed silently
because RLS blocked it, and the bell's "mark as seen" UPDATE also failed.

2. Changes
- INSERT policy: authenticated users may insert a notification only for
  themselves; super admins may insert for anyone (approval/suspension notices).
- UPDATE policy: users may update only their own notifications (mark as seen).
- SELECT policy already exists (own rows only).

3. Security
- No widening beyond what the features need: self-insert, admin-insert, own-update.
*/

DROP POLICY IF EXISTS "notifications insert" ON public.notifications;
CREATE POLICY "notifications insert" ON public.notifications
FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid() OR public.my_role() = 'super_admin');

DROP POLICY IF EXISTS "notifications update own" ON public.notifications;
CREATE POLICY "notifications update own" ON public.notifications
FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());
