/*
# Fix role/status transitions + realtime seat updates

1. New Functions (SECURITY DEFINER)
- `register_organizer(p_society_name, p_contact_person, p_university_id)`:
  Lets a freshly signed-up user turn their own pending profile into a pending
  organizer application. The strict self-update policy (role/status locked)
  blocked the client-side update, so this trusted path replaces it.
- `admin_set_profile_status(p_profile_id, p_status)`:
  Lets a super admin approve/reject/suspend any account. The self-update
  policy blocked admins editing other users; this enforces role server-side.

2. Realtime
- Adds `public.events` to the supabase_realtime publication so the event page
  receives live seat-count updates.
*/

CREATE OR REPLACE FUNCTION public.register_organizer(
  p_society_name text, p_contact_person text, p_university_id uuid
)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;

  UPDATE public.profiles
  SET role = 'organizer',
      status = 'pending',
      society_name = p_society_name,
      contact_person = p_contact_person,
      full_name = p_contact_person,
      university_id = p_university_id
  WHERE id = v_uid;

  RETURN json_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_profile_status(p_profile_id uuid, p_status text)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(public.my_role(), 'student'::public.user_role) <> 'super_admin' THEN
    RETURN json_build_object('error','not_authorized');
  END IF;
  IF p_status NOT IN ('pending','active','rejected','suspended') THEN
    RETURN json_build_object('error','invalid_status');
  END IF;

  UPDATE public.profiles SET status = p_status::public.profile_status WHERE id = p_profile_id;
  RETURN json_build_object('success', true);
END $$;

REVOKE EXECUTE ON FUNCTION public.register_organizer(text, text, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_set_profile_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_organizer(text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_profile_status(uuid, text) TO authenticated, service_role;

-- realtime for live seat counts
ALTER PUBLICATION supabase_realtime ADD TABLE public.events;