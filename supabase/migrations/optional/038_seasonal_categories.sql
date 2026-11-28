-- ============================================================
-- 038: Seasonal categories, and category introductions
--
-- categories.type     gains 'season': seasonal collections such as
--                     Christmas, alongside course / cuisine / dietary.
--                     A recipe can be in any number of them.
-- categories.intro    optional introduction shown at the top of the
--                     category's recipe list (/recipes?season=christmas).
--
-- Adds the Christmas collection with its first four recipes.
--
-- Run this BEFORE deploying the code that reads them.
-- Safe to run more than once.
-- ============================================================

ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_type_check;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_type_check CHECK (type IN ('course', 'cuisine', 'dietary', 'season'));

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS intro TEXT NOT NULL DEFAULT '';

INSERT INTO public.categories (type, uid, title, intro)
VALUES (
  'season', 'christmas', 'Christmas',
  'From golden roast potatoes and Yorkshire puddings to festive bakes and party favourites, these are the recipes worth making room for at Christmas.'
)
ON CONFLICT (type, uid) DO NOTHING;

INSERT INTO public.recipe_categories (recipe_id, category_id)
SELECT r.id, c.id
FROM public.recipes r
JOIN public.categories c ON c.type = 'season' AND c.uid = 'christmas'
WHERE r.uid IN ('crispy-roast-potatoes', 'best-yorkshire-puddings', 'christmas-stuffing-sausage-rolls', 'mince-pie-flapjacks')
  AND NOT EXISTS (
    SELECT 1 FROM public.recipe_categories rc WHERE rc.recipe_id = r.id AND rc.category_id = c.id
  );

NOTIFY pgrst, 'reload schema';
