import { describe, it, expect } from 'vitest';
import { CATEGORY_GROUPS, CATEGORY_TYPES, allCategoriesOf, categoryIdsOf, emptyCategoryIds, groupCategories } from '@/lib/categoryGroups';
import { recipeToFormData } from '@/lib/recipeFormData';
import type { Category, CategoryType, Recipe } from '@/types/recipe';

const cat = (type: CategoryType, uid: string): Category => ({ id: `${type}-${uid}`, type, uid, title: uid });

describe('category groups', () => {
  it('lists every group once, with Cooking style among them', () => {
    expect(CATEGORY_TYPES).toEqual(['course', 'style', 'cuisine', 'dietary', 'season']);
    expect(CATEGORY_GROUPS.find((g) => g.type === 'style')?.label).toBe('Cooking style');
  });

  it('sorts categories into their groups', () => {
    const grouped = groupCategories([cat('course', 'main'), cat('style', 'one-pot'), cat('cuisine', 'greek'), cat('style', 'slow-cooker')]);
    expect(grouped.style.map((c) => c.uid)).toEqual(['one-pot', 'slow-cooker']);
    expect(grouped.season).toEqual([]);
  });

  it('gives a blank form an empty list for every group', () => {
    expect(emptyCategoryIds()).toEqual({
      course_category_ids: [],
      style_category_ids: [],
      cuisine_category_ids: [],
      dietary_category_ids: [],
      season_category_ids: [],
    });
  });

  it("carries a recipe's categories in every group into the form, in group order on the page", () => {
    const lists = {
      course_categories: [cat('course', 'main')],
      cuisine_categories: [cat('cuisine', 'greek')],
      dietary_categories: [],
      style_categories: [cat('style', 'one-pot')],
      season_categories: [],
    };
    expect(categoryIdsOf(lists).style_category_ids).toEqual(['style-one-pot']);
    expect(allCategoriesOf(lists).map((c) => c.uid)).toEqual(['main', 'one-pot', 'greek']);
    expect(recipeToFormData({ ...lists, accompanying_recipes: [] } as unknown as Recipe).style_category_ids).toEqual(['style-one-pot']);
  });
});
