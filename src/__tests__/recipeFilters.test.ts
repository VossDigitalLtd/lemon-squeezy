import { describe, it, expect } from 'vitest';
import { parseFilters, filtersToQuery, applyFilters, hasActiveFilters, EMPTY_FILTERS, relocateCategoryFilters } from '@/lib/recipeFilters';
import { groupCategories } from '@/lib/categoryGroups';
import type { RecipeSummary, Category } from '@/types/recipe';

const cat = (type: Category['type'], uid: string): Category => ({ id: `${type}-${uid}`, type, uid, title: uid });

function recipe(partial: Partial<RecipeSummary> & { id: string }): RecipeSummary {
  return {
    uid: partial.id,
    title: partial.id,
    subtitle: '',
    short_description: '',
    feature_image_path: null,
    feature_image_alt: null,
    prep_time: null,
    cook_time: null,
    total_time: null,
    rest_time: null,
    status: 'published',
    course_categories: [],
    cuisine_categories: [],
    dietary_categories: [],
    style_categories: [],
    season_categories: [],
    ...partial,
  };
}

const houmous = recipe({ id: 'houmous', total_time: 10, course_categories: [cat('course', 'meze')], cuisine_categories: [cat('cuisine', 'cypriot')] });
const pie = recipe({ id: 'macaroni-pie', subtitle: 'Makaronia tou fournou', total_time: 90, course_categories: [cat('course', 'main')], cuisine_categories: [cat('cuisine', 'cypriot')] });
const soup = recipe({ id: 'tomato-soup', total_time: 30, course_categories: [cat('course', 'soup'), cat('course', 'main')] });
const all = [houmous, pie, soup];

describe('parseFilters', () => {
  it('reads every filter from search params', () => {
    expect(parseFilters({ q: ' lemon ', time: '30', course: 'main,side', cuisine: ['cypriot'], favourites: '1' })).toEqual({
      q: 'lemon',
      time: 30,
      favourites: true,
      course: ['main', 'side'],
      cuisine: ['cypriot'],
      dietary: [],
      style: [],
      season: [],
      ingredient: [],
    });
  });

  it('ignores times that are not offered', () => {
    expect(parseFilters({ time: '20' }).time).toBeNull();
  });
});

describe('filtersToQuery', () => {
  it('round-trips through parseFilters', () => {
    const filters = { ...EMPTY_FILTERS, q: 'pie', time: 45, course: ['main', 'side'], ingredient: ['halloumi'], favourites: true };
    const query = filtersToQuery(filters);
    expect(query).toBe('?q=pie&time=45&course=main,side&ingredient=halloumi&favourites=1');
    expect(parseFilters(Object.fromEntries(new URLSearchParams(query)))).toEqual(filters);
  });

  it('is empty with no filters', () => {
    expect(filtersToQuery(EMPTY_FILTERS)).toBe('');
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
  });
});

describe('applyFilters', () => {
  const ids = (list: RecipeSummary[]) => list.map((r) => r.id);

  it('ORs within a category type and ANDs across types', () => {
    expect(ids(applyFilters(all, { ...EMPTY_FILTERS, course: ['meze', 'soup'] }))).toEqual(['houmous', 'tomato-soup']);
    expect(ids(applyFilters(all, { ...EMPTY_FILTERS, course: ['main'], cuisine: ['cypriot'] }))).toEqual(['macaroni-pie']);
  });

  it('filters by total time and leaves out untimed recipes', () => {
    const untimed = recipe({ id: 'untimed' });
    expect(ids(applyFilters([...all, untimed], { ...EMPTY_FILTERS, time: 30 }))).toEqual(['houmous', 'tomato-soup']);
  });

  it('searches the subtitle too', () => {
    expect(ids(applyFilters(all, { ...EMPTY_FILTERS, q: 'makaronia' }))).toEqual(['macaroni-pie']);
  });

  it('limits to favourites', () => {
    expect(ids(applyFilters(all, { ...EMPTY_FILTERS, favourites: true }, new Set(['tomato-soup'])))).toEqual(['tomato-soup']);
  });
});

describe('ingredient filter', () => {
  const withIngredients = [
    { ...houmous, ingredient_ids: ['chickpea', 'lemon', 'tahini'] },
    { ...pie, ingredient_ids: ['mince', 'macaroni'] },
    { ...soup, ingredient_ids: ['tomato', 'lemon'] },
  ];
  const ids = new Map([['chickpeas', 'chickpea'], ['lemon', 'lemon'], ['tahini', 'tahini'], ['mince', 'mince']]);

  it('keeps recipes containing every chosen ingredient', () => {
    expect(applyFilters(withIngredients, { ...EMPTY_FILTERS, ingredient: ['lemon'] }, new Set(), ids).map((r) => r.id)).toEqual(['houmous', 'tomato-soup']);
    expect(applyFilters(withIngredients, { ...EMPTY_FILTERS, ingredient: ['lemon', 'tahini'] }, new Set(), ids).map((r) => r.id)).toEqual(['houmous']);
  });

  it('ignores ingredients it does not know', () => {
    expect(applyFilters(withIngredients, { ...EMPTY_FILTERS, ingredient: ['unicorn'] }, new Set(), ids)).toHaveLength(3);
  });
});

describe('seasonal collections', () => {
  const roasties = recipe({ id: 'crispy-roast-potatoes', season_categories: [cat('season', 'christmas')], course_categories: [cat('course', 'side')] });
  it('filters by season, alongside other categories', () => {
    const filters = parseFilters({ season: 'christmas' });
    expect(filters.season).toEqual(['christmas']);
    expect(hasActiveFilters(filters)).toBe(true);
    expect(filtersToQuery(filters)).toBe('?season=christmas');
    expect(applyFilters([...all, roasties], filters).map((r) => r.id)).toEqual(['crispy-roast-potatoes']);
    expect(applyFilters([...all, roasties], { ...filters, course: ['main'] })).toEqual([]);
  });
});

describe('cooking styles', () => {
  const traybake = recipe({
    id: 'greek-chicken-traybake',
    course_categories: [cat('course', 'main')],
    cuisine_categories: [cat('cuisine', 'greek')],
    style_categories: [cat('style', 'one-pot')],
  });
  it('filters by cooking style, and a recipe can be in several groups at once', () => {
    const filters = parseFilters({ style: 'one-pot', course: 'main' });
    expect(filtersToQuery(filters)).toBe('?course=main&style=one-pot');
    expect(applyFilters([...all, traybake], filters).map((r) => r.id)).toEqual(['greek-chicken-traybake']);
    expect(applyFilters([...all, traybake], { ...filters, cuisine: ['greek'] }).map((r) => r.id)).toEqual(['greek-chicken-traybake']);
  });
});

describe('links to a category that moved group', () => {
  const grouped = groupCategories([cat('style', 'one-pot'), cat('style', 'slow-cooker'), cat('cuisine', 'greek'), cat('season', 'christmas')]);
  it('points them at its new group, keeping the other filters', () => {
    const fixed = relocateCategoryFilters(parseFilters({ season: 'one-pot', cuisine: 'greek,slow-cooker', time: '60' }), grouped);
    expect(fixed && filtersToQuery(fixed)).toBe('?time=60&style=slow-cooker,one-pot&cuisine=greek');
  });
  it('leaves correct and unknown filters alone', () => {
    expect(relocateCategoryFilters(parseFilters({ season: 'christmas', style: 'one-pot' }), grouped)).toBeNull();
    expect(relocateCategoryFilters(parseFilters({ season: 'no-such' }), grouped)).toBeNull();
  });
});
