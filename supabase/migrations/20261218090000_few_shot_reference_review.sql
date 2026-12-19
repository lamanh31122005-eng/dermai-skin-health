CREATE TABLE public.few_shot_reviewers (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  granted_by UUID REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.few_shot_examples (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_path TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png')),
  label TEXT NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 160),
  source TEXT NOT NULL CHECK (char_length(btrim(source)) BETWEEN 2 AND 1000),
  license TEXT NOT NULL CHECK (char_length(btrim(license)) BETWEEN 2 AND 500),
  uploaded_by UUID NOT NULL REFERENCES public.profiles(user_id),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES public.profiles(user_id),
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL)
    OR
    (status = 'approved' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NULL)
    OR
    (status = 'rejected' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
      AND char_length(btrim(coalesce(rejection_reason, ''))) BETWEEN 2 AND 1000)
  )
);

CREATE INDEX few_shot_examples_status_created_idx
  ON public.few_shot_examples(status, created_at DESC);
CREATE INDEX few_shot_examples_uploader_created_idx
  ON public.few_shot_examples(uploaded_by, created_at DESC);

CREATE TRIGGER few_shot_examples_touch_updated_at
BEFORE UPDATE ON public.few_shot_examples
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.few_shot_reviewers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.few_shot_examples ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.few_shot_reviewers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.few_shot_examples FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.few_shot_reviewers TO service_role;
GRANT ALL ON public.few_shot_examples TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'few-shot-private',
  'few-shot-private',
  false,
  4000000,
  ARRAY['image/jpeg', 'image/png']::text[]
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.remove_few_shot_reviewer_without_doctor_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.role = 'doctor' AND NOT public.has_role(OLD.user_id, 'doctor') THEN
    DELETE FROM public.few_shot_reviewers WHERE user_id = OLD.user_id;
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER remove_few_shot_reviewer_on_doctor_role_removal
AFTER DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.remove_few_shot_reviewer_without_doctor_role();

REVOKE ALL ON FUNCTION public.remove_few_shot_reviewer_without_doctor_role()
  FROM PUBLIC, anon, authenticated;
