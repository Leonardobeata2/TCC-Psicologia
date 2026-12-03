ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.availability_blocks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.users, public.appointments, public.password_resets, public.availability_blocks FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.users_id_seq, public.appointments_id_seq, public.password_resets_id_seq, public.availability_blocks_id_seq FROM anon, authenticated;
