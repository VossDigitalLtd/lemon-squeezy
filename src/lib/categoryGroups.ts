import type { Category, CategoryIdsKey, CategoryListKey, CategoryType, GroupedCategories } from '@/types/recipe';

/**
 * The category groups, in the order they're shown: recipe filters, the
 * admin's Categories tabs, the recipe editor and the connector all use this
 * list. A recipe can be in any number of categories in every group.
 *
 * To add a group: add its type to CategoryType (types/recipe.ts), add it
 * here, add `<type>_categories` / `<type>_category_ids` to the Recipe types,
 * and allow the type in the categories table's check constraint.
 */
export const CATEGORY_GROUPS: readonly { type: CategoryType; label: string; plural: string; example: string }[] = [
  { type: 'course', label: 'Course', plural: 'Courses', example: 'Main, Side, Dessert' },
  { type: 'style', label: 'Cooking style', plural: 'Cooking styles', example: 'One-Pot Wonders, Slow cooker' },
  { type: 'cuisine', label: 'Cuisine', plural: 'Cuisines', example: 'Cypriot, Italian' },
  { type: 'dietary', label: 'Dietary', plural: 'Dietary', example: 'Vegan, Gluten free' },
  { type: 'season', label: 'Seasonal', plural: 'Seasonal', example: 'Christmas' },
];

export const CATEGORY_TYPES: CategoryType[] = CATEGORY_GROUPS.map((g) => g.type);

export const groupLabel = (type: CategoryType): string => CATEGORY_GROUPS.find((g) => g.type === type)?.label ?? type;

export const listKey = (type: CategoryType): CategoryListKey => `${type}_categories`;
export const idsKey = (type: CategoryType): CategoryIdsKey => `${type}_category_ids`;

/** Empty lists for every group */
export function emptyGrouped(): GroupedCategories {
  return Object.fromEntries(CATEGORY_TYPES.map((t) => [t, []])) as unknown as GroupedCategories;
}

/** Sort categories into their groups */
export function groupCategories(categories: Category[]): GroupedCategories {
  const grouped = emptyGrouped();
  for (const c of categories) grouped[c.type]?.push(c);
  return grouped;
}

/** All of a recipe's categories, in group order */
export function allCategoriesOf(recipe: Record<CategoryListKey, Category[]>): Category[] {
  return CATEGORY_TYPES.flatMap((t) => recipe[listKey(t)] ?? []);
}

/** No categories in any group, for a new recipe's form */
export function emptyCategoryIds(): Record<CategoryIdsKey, string[]> {
  return Object.fromEntries(CATEGORY_TYPES.map((t) => [idsKey(t), []])) as unknown as Record<CategoryIdsKey, string[]>;
}

/** A recipe's category ids in every group, as the form holds them */
export function categoryIdsOf(recipe: Record<CategoryListKey, Category[]>): Record<CategoryIdsKey, string[]> {
  return Object.fromEntries(CATEGORY_TYPES.map((t) => [idsKey(t), (recipe[listKey(t)] ?? []).map((c) => c.id)])) as unknown as Record<
    CategoryIdsKey,
    string[]
  >;
}
