-- ============================================================
-- 039: Cooking style category group
--
-- categories.type gains 'style' (cooking style), alongside course,
-- cuisine, dietary and season. A recipe can be in any number of
-- categories in every group.
--
-- Moves two existing categories into it. They keep their ids, so every
-- recipe assigned to them stays assigned:
--   Slow cooker  (was a cuisine)
--   One-Pot      (was a seasonal collection) -> renamed "One-Pot Wonders"
-- Both are switched on for the homepage "What are you in the mood for?" rail.
--
-- Run this BEFORE deploying the code that knows the 'style' group.
-- Safe to run more than once.
-- ============================================================

ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_type_check;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_type_check CHECK (type IN ('course', 'cuisine', 'dietary', 'season', 'style'));

UPDATE public.categories
  SET type = 'style', show_on_home = TRUE
  WHERE type = 'cuisine' AND uid = 'slow-cooker';

UPDATE public.categories
  SET type = 'style', title = 'One-Pot Wonders', show_on_home = TRUE
  WHERE type = 'season' AND uid = 'one-pot';

NOTIFY pgrst, 'reload schema';
