import type { RecipeSummary, CategoryType, GroupedCategories } from '@/types/recipe';
import { CATEGORY_TYPES, listKey } from '@/lib/categoryGroups';

export { CATEGORY_TYPES };

// ─── Recipe list filters, kept in the URL ───────────────────────────────────
//   /recipes?q=lemon&time=30&course=main,side&style=one-pot&cuisine=cypriot&season=christmas&favourites=1
// Within a category type filters are OR'd; everything else is AND'd.

export const FILTER_TIMES = [15, 30, 45, 60] as const;

/** Category uids chosen in each group, e.g. { course: ['main'], style: ['one-pot'] } */
type CategoryFilters = Record<CategoryType, string[]>;

export type RecipeFilters = CategoryFilters & {
  q: string;
  time: number | null;
  favourites: boolean;
  /** Ingredient slugs; recipes must contain all of them */
  ingredient: string[];
};

export const EMPTY_FILTERS: RecipeFilters = {
  q: '',
  time: null,
  favourites: false,
  ...(Object.fromEntries(CATEGORY_TYPES.map((t) => [t, []])) as unknown as CategoryFilters),
  ingredient: [],
};

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

function list(value: string | string[] | undefined): string[] {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return [...new Set(values.flatMap((v) => v.split(',')).map((v) => v.trim()).filter(Boolean))];
}

/** Read filters from Next.js searchParams (unknown values are ignored) */
export function parseFilters(params: Params): RecipeFilters {
  const time = parseInt(first(params.time), 10);
  return {
    q: first(params.q).trim(),
    time: (FILTER_TIMES as readonly number[]).includes(time) ? time : null,
    favourites: first(params.favourites) === '1',
    ...(Object.fromEntries(CATEGORY_TYPES.map((t) => [t, list(params[t])])) as unknown as CategoryFilters),
    ingredient: list(params.ingredient),
  };
}

/** Turn filters back into a query string ('' when nothing is set) */
export function filtersToQuery(filters: RecipeFilters): string {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (filters.time) params.set('time', String(filters.time));
  for (const type of CATEGORY_TYPES) {
    if (filters[type].length) params.set(type, filters[type].join(','));
  }
  if (filters.ingredient.length) params.set('ingredient', filters.ingredient.join(','));
  if (filters.favourites) params.set('favourites', '1');
  const query = params.toString().replace(/%2C/g, ',');
  return query ? `?${query}` : '';
}

export function hasActiveFilters(filters: RecipeFilters): boolean {
  return !!(
    filters.q.trim() ||
    filters.time ||
    filters.favourites ||
    CATEGORY_TYPES.some((t) => filters[t].length) ||
    filters.ingredient.length
  );
}

export function applyFilters(
  recipes: RecipeSummary[],
  filters: RecipeFilters,
  favouriteIds: Set<string> = new Set(),
  /** ingredient slug → id, for the ingredient filter */
  ingredientIds: Map<string, string> = new Map()
): RecipeSummary[] {
  const wantedIngredients = filters.ingredient.map((slug) => ingredientIds.get(slug)).filter((id): id is string => !!id);
  const q = filters.q.trim().toLowerCase();

  return recipes.filter((recipe) => {
    if (filters.favourites && !favouriteIds.has(recipe.id)) return false;
    for (const type of CATEGORY_TYPES) {
      const wanted = filters[type];
      if (wanted.length && !recipe[listKey(type)].some((c) => wanted.includes(c.uid))) return false;
    }
    if (filters.time && (!recipe.total_time || recipe.total_time > filters.time)) return false;
    if (wantedIngredients.length && !wantedIngredients.every((id) => recipe.ingredient_ids?.includes(id))) return false;
    if (q) {
      const haystack = `${recipe.title} ${recipe.subtitle} ${recipe.short_description}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Category filters pointing at the wrong group, after a category moved
 * (e.g. ?season=one-pot once One-Pot became a cooking style), put right.
 * Returns the corrected filters, or null when nothing needed moving.
 */
export function relocateCategoryFilters(filters: RecipeFilters, grouped: GroupedCategories): RecipeFilters | null {
  const inGroup = (type: CategoryType, uid: string) => grouped[type]?.some((c) => c.uid === uid) ?? false;
  const lists = Object.fromEntries(CATEGORY_TYPES.map((t) => [t, [] as string[]])) as unknown as Record<CategoryType, string[]>;
  let moved = false;
  for (const type of CATEGORY_TYPES) {
    for (const uid of filters[type]) {
      const home = inGroup(type, uid) ? type : (CATEGORY_TYPES.find((t) => inGroup(t, uid)) ?? type);
      if (home !== type) moved = true;
      if (!lists[home].includes(uid)) lists[home].push(uid);
    }
  }
  return moved ? { ...filters, ...lists } : null;
}
