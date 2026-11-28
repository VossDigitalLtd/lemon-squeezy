'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Plus, Trash2, GripVertical, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useToast } from '@/lib/toast/context';
import { UNITS_BY_TYPE, type UnitKey } from '@/lib/units';
import { getImageUrl, linkedTextToHtml } from '@/lib/recipes';
import { RestPeriodsEditor } from './RestPeriodsEditor';
import { totalRest } from '@/lib/rest';
import { formatMinutesLong } from '@/lib/time';
import type {
  Recipe,
  RecipeFormData,
  Category,
  CategoryType,
  Ingredient,
  IngredientGroup,
  LibraryIngredient,
  MethodGroup,
  RecipeStatus,
  RecipeSummary,
} from '@/types/recipe';
import { IngredientPicker } from './IngredientPicker';
import { MethodCheckPanel } from '@/components/admin/MethodCheckPanel';
import { FocalPointPicker } from '@/components/admin/FocalPointPicker';
import { EMPTY_METHOD_LINKS } from '@/lib/methodLinks';
import { recipeToFormData } from '@/lib/recipeFormData';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function generateUid(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const EMPTY_INGREDIENT: Ingredient = { quantity: null, unit: null, name: '' };

// Stable ids for ingredient and method rows while editing, so drag-and-drop
// can track them (kept beside the form data, never saved)
let rowKeySeq = 0;
const newRowKey = () => `row-${++rowKeySeq}`;

function emptyFormData(): RecipeFormData {
  return {
    uid: '',
    title: '',
    subtitle: '',
    short_description: '',
    full_description: '',
    prep_time: null,
    cook_time: null,
    servings: null,
    calories_per_serving: null,
    rest_periods: [],
    ingredient_groups: [{ group_title: '', items: [{ ...EMPTY_INGREDIENT }] }],
    method_groups: [{ group_title: '', items: [''] }],
    method_links: EMPTY_METHOD_LINKS,
    serving_suggestions: '',
    tips: '',
    inspiration: '',
    status: 'published',
    course_category_ids: [],
    cuisine_category_ids: [],
    dietary_category_ids: [],
    season_category_ids: [],
    accompanying_recipe_ids: [],
  };
}

/** The saved recipe, with a blank row to type into where a list is empty */
function recipeToEditorData(recipe: Recipe): RecipeFormData {
  const data = recipeToFormData(recipe);
  return {
    ...data,
    ingredient_groups: data.ingredient_groups.length > 0
      ? data.ingredient_groups
      : [{ group_title: '', items: [{ ...EMPTY_INGREDIENT }] }],
    method_groups: data.method_groups.length > 0
      ? data.method_groups
      : [{ group_title: '', items: [''] }],
    method_links: data.method_links ?? EMPTY_METHOD_LINKS,
  };
}

// ─── Props ───────────────────────────────────────────────────────────────────

interface RecipeFormProps {
  recipe?: Recipe;
  categories: {
    courses: Category[];
    cuisines: Category[];
    dietaries: Category[];
    /** Seasonal collections, e.g. Christmas */
    seasons?: Category[];
  };
}

// ─── Form Component ──────────────────────────────────────────────────────────

export default function RecipeForm({ recipe, categories }: RecipeFormProps) {
  const router = useRouter();
  const { addToast } = useToast();
  const isEditing = !!recipe;
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<RecipeFormData>(
    recipe ? recipeToEditorData(recipe) : emptyFormData()
  );
  const [uploading, setUploading] = useState(false);
  // One key per ingredient row, group by group, in step with form.ingredient_groups
  const [ingredientKeys, setIngredientKeys] = useState<string[][]>(() =>
    form.ingredient_groups.map((g) => g.items.map(newRowKey))
  );
  // Likewise for method steps
  const [methodKeys, setMethodKeys] = useState<string[][]>(() =>
    form.method_groups.map((g) => g.items.map(newRowKey))
  );
  const dragSensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const [library, setLibrary] = useState<LibraryIngredient[]>([]);

  // Ingredient library for the name pickers
  useEffect(() => {
    fetch('/api/ingredients', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => json?.data && setLibrary(json.data))
      .catch(() => {});
  }, []);

  // Every recipe, for the accompanying-recipes picker (the API pages at 100)
  const [allRecipes, setAllRecipes] = useState<RecipeSummary[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const found: RecipeSummary[] = [];
      for (let page = 1; ; page++) {
        const res = await fetch(`/api/recipe?limit=100&page=${page}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('Failed to load recipes');
        const json = await res.json();
        found.push(...(json.data ?? []));
        if (!json.pagination?.hasNextPage) break;
      }
      if (!cancelled) setAllRecipes(found);
    })().catch(() => {
      if (!cancelled) setAllRecipes([]);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto-generate UID from title (new recipes only)
  useEffect(() => {
    if (!isEditing && form.title) {
      setForm((prev) => ({ ...prev, uid: generateUid(prev.title) }));
    }
  }, [form.title, isEditing]);

  // ── Field updaters ──

  function updateField<K extends keyof RecipeFormData>(key: K, value: RecipeFormData[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function updateNumberField(key: keyof RecipeFormData, value: string) {
    const num = value === '' ? null : parseInt(value);
    setForm((prev) => ({ ...prev, [key]: num }));
  }

  // ── Image upload ──

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      const json = await res.json();

      if (!res.ok) throw new Error(json.error || 'Upload failed');

      // A new photo starts with its focal point in the centre
      setForm((prev) => ({ ...prev, feature_image_path: json.data.path, feature_image_focus_x: null, feature_image_focus_y: null }));
      addToast('Image uploaded', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to upload image', 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  // ── Ingredient groups ──

  function updateIngredientGroups(groups: IngredientGroup[]) {
    setForm((prev) => ({ ...prev, ingredient_groups: groups }));
  }

  function addIngredientGroup() {
    updateIngredientGroups([
      ...form.ingredient_groups,
      { group_title: '', items: [{ ...EMPTY_INGREDIENT }] },
    ]);
    setIngredientKeys((keys) => [...keys, [newRowKey()]]);
  }

  function removeIngredientGroup(gi: number) {
    updateIngredientGroups(form.ingredient_groups.filter((_, i) => i !== gi));
    setIngredientKeys((keys) => keys.filter((_, i) => i !== gi));
  }

  function updateIngredientGroupTitle(gi: number, title: string) {
    const groups = [...form.ingredient_groups];
    groups[gi] = { ...groups[gi], group_title: title };
    updateIngredientGroups(groups);
  }

  function addIngredient(gi: number) {
    const groups = [...form.ingredient_groups];
    groups[gi] = { ...groups[gi], items: [...groups[gi].items, { ...EMPTY_INGREDIENT }] };
    updateIngredientGroups(groups);
    setIngredientKeys((keys) => keys.map((k, i) => (i === gi ? [...k, newRowKey()] : k)));
  }

  function removeIngredient(gi: number, ii: number) {
    const groups = [...form.ingredient_groups];
    groups[gi] = { ...groups[gi], items: groups[gi].items.filter((_, i) => i !== ii) };
    updateIngredientGroups(groups);
    setIngredientKeys((keys) => keys.map((k, i) => (i === gi ? k.filter((_, j) => j !== ii) : k)));
  }

  /** Drag-and-drop within a group */
  function moveIngredient(gi: number, { active, over }: DragEndEvent) {
    const keys = ingredientKeys[gi];
    const from = keys.indexOf(String(active.id));
    const to = over ? keys.indexOf(String(over.id)) : -1;
    if (from < 0 || to < 0 || from === to) return;
    const groups = [...form.ingredient_groups];
    groups[gi] = { ...groups[gi], items: arrayMove(groups[gi].items, from, to) };
    updateIngredientGroups(groups);
    setIngredientKeys((all) => all.map((k, i) => (i === gi ? arrayMove(k, from, to) : k)));
  }

  function setIngredientName(gi: number, ii: number, v: { name: string; ingredient_id?: string }) {
    const groups = [...form.ingredient_groups];
    const items = [...groups[gi].items];
    const { ingredient_id: _drop, ...rest } = items[ii];
    void _drop;
    items[ii] = v.ingredient_id ? { ...rest, name: v.name, ingredient_id: v.ingredient_id } : { ...rest, name: v.name };
    groups[gi] = { ...groups[gi], items };
    updateIngredientGroups(groups);
  }

  async function createLibraryIngredient(name: string): Promise<LibraryIngredient | null> {
    const res = await fetch('/api/ingredients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    const json = await res.json();
    if (!res.ok) {
      addToast(json.error || 'Failed to add the ingredient', 'error');
      return null;
    }
    setLibrary((list) => (list.some((i) => i.id === json.data.id) ? list : [...list, { ...json.data, recipe_count: 0 }]));
    addToast(`Added ${json.data.name} to the ingredient library`, 'success');
    return json.data as LibraryIngredient;
  }

  function updateIngredient(gi: number, ii: number, field: keyof Ingredient, value: string | number | null) {
    const groups = [...form.ingredient_groups];
    const items = [...groups[gi].items];
    items[ii] = { ...items[ii], [field]: value };
    groups[gi] = { ...groups[gi], items };
    updateIngredientGroups(groups);
  }

  // ── Method groups ──

  function updateMethodGroups(groups: MethodGroup[]) {
    setForm((prev) => ({ ...prev, method_groups: groups }));
  }

  function addMethodGroup() {
    updateMethodGroups([...form.method_groups, { group_title: '', items: [''] }]);
    setMethodKeys((keys) => [...keys, [newRowKey()]]);
  }

  function removeMethodGroup(gi: number) {
    updateMethodGroups(form.method_groups.filter((_, i) => i !== gi));
    setMethodKeys((keys) => keys.filter((_, i) => i !== gi));
  }

  function updateMethodGroupTitle(gi: number, title: string) {
    const groups = [...form.method_groups];
    groups[gi] = { ...groups[gi], group_title: title };
    updateMethodGroups(groups);
  }

  function addMethodStep(gi: number) {
    const groups = [...form.method_groups];
    groups[gi] = { ...groups[gi], items: [...groups[gi].items, ''] };
    updateMethodGroups(groups);
    setMethodKeys((keys) => keys.map((k, i) => (i === gi ? [...k, newRowKey()] : k)));
  }

  function removeMethodStep(gi: number, si: number) {
    const groups = [...form.method_groups];
    groups[gi] = { ...groups[gi], items: groups[gi].items.filter((_, i) => i !== si) };
    updateMethodGroups(groups);
    setMethodKeys((keys) => keys.map((k, i) => (i === gi ? k.filter((_, j) => j !== si) : k)));
  }

  /** Drag-and-drop within a group */
  function moveMethodStep(gi: number, { active, over }: DragEndEvent) {
    const keys = methodKeys[gi];
    const from = keys.indexOf(String(active.id));
    const to = over ? keys.indexOf(String(over.id)) : -1;
    if (from < 0 || to < 0 || from === to) return;
    const groups = [...form.method_groups];
    groups[gi] = { ...groups[gi], items: arrayMove(groups[gi].items, from, to) };
    updateMethodGroups(groups);
    setMethodKeys((all) => all.map((k, i) => (i === gi ? arrayMove(k, from, to) : k)));
  }

  function updateMethodStep(gi: number, si: number, value: string) {
    const groups = [...form.method_groups];
    const items = [...groups[gi].items];
    items[si] = value;
    groups[gi] = { ...groups[gi], items };
    updateMethodGroups(groups);
  }

  // ── Category toggles ──

  function toggleCategory(key: 'course_category_ids' | 'cuisine_category_ids' | 'dietary_category_ids' | 'season_category_ids', id: string) {
    setForm((prev) => {
      const ids = prev[key] ?? [];
      return {
        ...prev,
        [key]: ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
      };
    });
  }

  function toggleAccompanying(id: string) {
    setForm((prev) => {
      const ids = prev.accompanying_recipe_ids;
      return {
        ...prev,
        accompanying_recipe_ids: ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
      };
    });
  }

  // ── Save ──

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!form.title.trim()) {
      addToast('Title is required', 'error');
      return;
    }

    // Clean up empty ingredients/steps before saving
    const cleanForm: RecipeFormData = {
      ...form,
      ingredient_groups: form.ingredient_groups
        .map((g) => ({
          ...g,
          items: g.items.filter((item) => item.name.trim()),
        }))
        .filter((g) => g.items.length > 0),
      method_groups: form.method_groups
        .map((g) => ({
          ...g,
          items: g.items.filter((s) => s.trim()),
        }))
        .filter((g) => g.items.length > 0),
    };
    // Corrections only for ingredients still in the recipe
    const ids = new Set(cleanForm.ingredient_groups.flatMap((g) => g.items.map((i) => i.ingredient_id)).filter(Boolean));
    const links = form.method_links ?? EMPTY_METHOD_LINKS;
    cleanForm.method_links = {
      phrases: links.phrases.flatMap((p) => {
        if (!p.ingredient_ids.length) return [p]; // "not an ingredient"
        const kept = p.ingredient_ids.filter((id) => ids.has(id));
        return kept.length ? [{ ...p, ingredient_ids: kept }] : [];
      }),
      not_in_method: links.not_in_method.filter((id) => ids.has(id)),
    };

    setSaving(true);
    try {
      const url = isEditing ? `/api/recipe/${recipe.id}` : '/api/recipe';
      const method = isEditing ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cleanForm),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Save failed');

      addToast(isEditing ? 'Recipe updated' : 'Recipe created', 'success');
      router.push('/admin/recipes');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to save recipe', 'error');
    } finally {
      setSaving(false);
    }
  }

  const imageUrl = getImageUrl(form.feature_image_path || null);

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {/* ── Basic Info ── */}
      <Section title="Basic Information">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Title" required>
            <Input
              value={form.title}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="Chicken Tikka Masala"
            />
          </Field>
          <Field label="UID (URL slug)">
            <Input
              value={form.uid}
              onChange={(e) => updateField('uid', e.target.value)}
              placeholder="chicken-tikka-masala"
              disabled={isEditing}
            />
          </Field>
        </div>
        <Field label="Subtitle">
          <Input
            value={form.subtitle}
            onChange={(e) => updateField('subtitle', e.target.value)}
            placeholder="Second name shown in italics, e.g. Patates lemonates tou fournou"
          />
        </Field>
        <Field label="Short Description">
          <Textarea
            value={form.short_description}
            onChange={(e) => updateField('short_description', e.target.value)}
            placeholder="A brief summary for recipe cards"
            rows={2}
          />
        </Field>
        <Field label="Full Description">
          <Textarea
            value={form.full_description}
            onChange={(e) => updateField('full_description', e.target.value)}
            placeholder="Detailed description for the recipe page"
            rows={4}
          />
        </Field>
      </Section>

      {/* ── Feature Image ── */}
      <Section title="Feature Image">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          onChange={handleImageUpload}
          className="hidden"
        />
        {imageUrl ? (
          <>
            <FocalPointPicker
              src={imageUrl}
              alt={form.feature_image_alt || 'Recipe image'}
              x={form.feature_image_focus_x}
              y={form.feature_image_focus_y}
              onChange={({ x, y }) => setForm((prev) => ({ ...prev, feature_image_focus_x: x, feature_image_focus_y: y }))}
            />
            <Field label="Alt Text">
              <Input
                value={form.feature_image_alt || ''}
                onChange={(e) => updateField('feature_image_alt', e.target.value)}
                placeholder="Describe the image"
              />
            </Field>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                <Upload size={13} className="mr-1" /> {uploading ? 'Uploading...' : 'Replace image'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    feature_image_path: undefined,
                    feature_image_alt: undefined,
                    feature_image_focus_x: null,
                    feature_image_focus_y: null,
                  }))
                }
              >
                <X size={13} className="mr-1" /> Remove image
              </Button>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="h-32 w-48 rounded-lg border-2 border-dashed border-border flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary/40 hover:text-primary transition-colors"
          >
            <Upload size={20} />
            <span className="text-xs">{uploading ? 'Uploading...' : 'Upload image'}</span>
          </button>
        )}
      </Section>

      {/* ── Times & Servings ── */}
      <Section title="Times & Servings">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Field label="Prep Time (mins)">
            <Input
              type="number"
              min={0}
              value={form.prep_time ?? ''}
              onChange={(e) => updateNumberField('prep_time', e.target.value)}
            />
          </Field>
          <Field label="Cook Time (mins)">
            <Input
              type="number"
              min={0}
              value={form.cook_time ?? ''}
              onChange={(e) => updateNumberField('cook_time', e.target.value)}
            />
          </Field>
          <Field label="Servings">
            <Input
              type="number"
              min={1}
              value={form.servings ?? ''}
              onChange={(e) => updateNumberField('servings', e.target.value)}
            />
          </Field>
          <Field label="Calories / Serving">
            <Input
              type="number"
              min={0}
              value={form.calories_per_serving ?? ''}
              onChange={(e) => updateNumberField('calories_per_serving', e.target.value)}
            />
          </Field>
        </div>
        <RestPeriodsEditor value={form.rest_periods} onChange={(periods) => updateField('rest_periods', periods)} />
        {(form.prep_time || form.cook_time || form.rest_periods.length > 0) && (
          <p className="text-sm text-muted-foreground">
            Total time: <strong className="text-foreground">{formatMinutesLong((form.prep_time ?? 0) + (form.cook_time ?? 0) + totalRest(form.rest_periods))}</strong>
            {form.rest_periods.length > 0 && ' (used for the time filters and cards)'}
          </p>
        )}
      </Section>

            {/* ── Ingredients ── */}
      <Section title="Ingredients">
        {form.ingredient_groups.map((group, gi) => (
          <div key={gi} className="bg-muted/30 rounded-lg border border-border p-4 mb-4">
            <div className="flex items-center gap-2 mb-3">
              <Input
                value={group.group_title}
                onChange={(e) => updateIngredientGroupTitle(gi, e.target.value)}
                placeholder={form.ingredient_groups.length > 1 ? 'Group name (e.g. "For the sauce")' : 'Group name (optional)'}
                className="h-8 text-sm flex-1"
              />
              {form.ingredient_groups.length > 1 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => removeIngredientGroup(gi)}>
                  <Trash2 size={14} className="text-destructive" />
                </Button>
              )}
            </div>

            <DndContext
              id={`ingredients-${gi}`}
              sensors={dragSensors}
              collisionDetection={closestCenter}
              onDragEnd={(e) => moveIngredient(gi, e)}
            >
              <SortableContext items={ingredientKeys[gi] ?? []} strategy={verticalListSortingStrategy}>
                {group.items.map((item, ii) => (
                  <SortableRow key={ingredientKeys[gi]?.[ii] ?? ii} id={ingredientKeys[gi]?.[ii] ?? String(ii)}>
                    <Input
                      type="number"
                      step="any"
                      min={0}
                      value={item.quantity ?? ''}
                      onChange={(e) =>
                        updateIngredient(gi, ii, 'quantity', e.target.value === '' ? null : parseFloat(e.target.value))
                      }
                      placeholder="Qty"
                      className="w-20 h-8 text-sm"
                    />
                    <Select
                      value={item.unit || '_none'}
                      onValueChange={(v) => updateIngredient(gi, ii, 'unit', v === '_none' ? null : v)}
                    >
                      <SelectTrigger className="w-28 h-8 text-sm">
                        <SelectValue placeholder="Unit" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="_none">No unit</SelectItem>
                        <SelectGroup>
                          <SelectLabel>Volume</SelectLabel>
                          {UNITS_BY_TYPE.volume.map((u) => (
                            <SelectItem key={u} value={u}>{u}</SelectItem>
                          ))}
                        </SelectGroup>
                        <SelectGroup>
                          <SelectLabel>Weight</SelectLabel>
                          {UNITS_BY_TYPE.weight.map((u) => (
                            <SelectItem key={u} value={u}>{u}</SelectItem>
                          ))}
                        </SelectGroup>
                        <SelectGroup>
                          <SelectLabel>Count</SelectLabel>
                          {UNITS_BY_TYPE.count.map((u) => (
                            <SelectItem key={u} value={u}>{u}</SelectItem>
                          ))}
                        </SelectGroup>
                        <SelectGroup>
                          <SelectLabel>Length</SelectLabel>
                          {UNITS_BY_TYPE.length.map((u) => (
                            <SelectItem key={u} value={u}>{u}</SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <IngredientPicker
                      name={item.name}
                      ingredientId={item.ingredient_id}
                      library={library}
                      onChange={(v) => setIngredientName(gi, ii, v)}
                      onCreate={createLibraryIngredient}
                    />
                    <Input
                      value={item.note ?? ''}
                      onChange={(e) => updateIngredient(gi, ii, 'note', e.target.value)}
                      placeholder="Prep, e.g. diced"
                      className="h-8 w-36 text-sm"
                      aria-label="Preparation"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeIngredient(gi, ii)}
                      disabled={group.items.length <= 1}
                    >
                      <X size={14} />
                    </Button>
                  </SortableRow>
                ))}
              </SortableContext>
            </DndContext>

            <Button type="button" variant="outline" size="sm" onClick={() => addIngredient(gi)} className="mt-1">
              <Plus size={12} className="mr-1" />
              Add Ingredient
            </Button>
          </div>
        ))}

        <Button type="button" variant="outline" size="sm" onClick={addIngredientGroup}>
          <Plus size={12} className="mr-1" />
          Add Ingredient Group
        </Button>
      </Section>

      {/* ── Method ── */}
      <Section title="Method">
        {form.method_groups.map((group, gi) => (
          <div key={gi} className="bg-muted/30 rounded-lg border border-border p-4 mb-4">
            <div className="flex items-center gap-2 mb-3">
              <Input
                value={group.group_title}
                onChange={(e) => updateMethodGroupTitle(gi, e.target.value)}
                placeholder={form.method_groups.length > 1 ? 'Group name (e.g. "For the sauce")' : 'Group name (optional)'}
                className="h-8 text-sm flex-1"
              />
              {form.method_groups.length > 1 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => removeMethodGroup(gi)}>
                  <Trash2 size={14} className="text-destructive" />
                </Button>
              )}
            </div>

            <DndContext
              id={`method-${gi}`}
              sensors={dragSensors}
              collisionDetection={closestCenter}
              onDragEnd={(e) => moveMethodStep(gi, e)}
            >
              <SortableContext items={methodKeys[gi] ?? []} strategy={verticalListSortingStrategy}>
                {group.items.map((step, si) => (
                  <SortableRow key={methodKeys[gi]?.[si] ?? si} id={methodKeys[gi]?.[si] ?? String(si)}>
                    <span className="text-xs text-muted-foreground mt-2.5 w-6 text-right flex-shrink-0">
                      {si + 1}.
                    </span>
                    <Textarea
                      value={step}
                      onChange={(e) => updateMethodStep(gi, si, e.target.value)}
                      placeholder="Describe this step..."
                      rows={2}
                      className="flex-1 text-sm"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeMethodStep(gi, si)}
                      disabled={group.items.length <= 1}
                      className="mt-1"
                    >
                      <X size={14} />
                    </Button>
                  </SortableRow>
                ))}
              </SortableContext>
            </DndContext>

            <Button type="button" variant="outline" size="sm" onClick={() => addMethodStep(gi)} className="mt-1">
              <Plus size={12} className="mr-1" />
              Add Step
            </Button>
          </div>
        ))}

        <Button type="button" variant="outline" size="sm" onClick={addMethodGroup}>
          <Plus size={12} className="mr-1" />
          Add Method Group
        </Button>

        <MethodCheckPanel
          ingredients={form.ingredient_groups}
          method={form.method_groups}
          links={form.method_links ?? EMPTY_METHOD_LINKS}
          onChange={(method_links) => setForm((prev) => ({ ...prev, method_links }))}
        />
      </Section>

      {/* ── Serving Suggestions & Tips ── */}
      <Section title="Extras">
        <Field label="Serving Suggestions">
          <Textarea
            value={form.serving_suggestions}
            onChange={(e) => updateField('serving_suggestions', e.target.value)}
            placeholder="Best served with..."
            rows={3}
          />
        </Field>
        <Field label="Tips">
          <Textarea
            value={form.tips}
            onChange={(e) => updateField('tips', e.target.value)}
            placeholder="Handy tips for this recipe..."
            rows={3}
          />
        </Field>
        <Field label="Recipe inspiration">
          <InspirationEditor value={form.inspiration} onChange={(value) => updateField('inspiration', value)} />
        </Field>
      </Section>

      {/* ── Publishing ── */}
      <Section title="Publishing">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Status">
            <Select value={form.status ?? 'published'} onValueChange={(v) => updateField('status', v as RecipeStatus)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="published">Published: on the site</SelectItem>
                <SelectItem value="draft">Draft: not on the site yet</SelectItem>
                <SelectItem value="archived">Archived: taken off the site</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground mt-1.5">
              Drafts and archived recipes are hidden from visitors; editors can still open them by their link.
            </p>
          </Field>
          <Field label="Published on">
            <Input
              type="date"
              value={form.published_at ? form.published_at.slice(0, 10) : ''}
              onChange={(e) =>
                updateField('published_at', e.target.value ? new Date(`${e.target.value}T12:00:00Z`).toISOString() : undefined)
              }
            />
            <p className="text-xs text-muted-foreground mt-1.5">
              Sets the order of &ldquo;Fresh off the chopping board&rdquo;. Leave blank on a new recipe to use today.
            </p>
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-medium">Recipe of the week</p>
            <p className="text-sm text-muted-foreground">
              Scheduled week by week on the{' '}
              <Link href="/admin/featured" className="font-medium text-foreground underline decoration-primary decoration-2 underline-offset-4">
                Recipe of the week
              </Link>{' '}
              page, so two recipes can&apos;t clash.
            </p>
          </div>
        </div>
      </Section>

      {/* ── Categories ── */}
      <Section title="Categories">
        <CategoryPicker
          label="Course"
          categories={categories.courses}
          selectedIds={form.course_category_ids}
          onToggle={(id) => toggleCategory('course_category_ids', id)}
        />
        <CategoryPicker
          label="Cuisine"
          categories={categories.cuisines}
          selectedIds={form.cuisine_category_ids}
          onToggle={(id) => toggleCategory('cuisine_category_ids', id)}
        />
        <CategoryPicker
          label="Dietary"
          categories={categories.dietaries}
          selectedIds={form.dietary_category_ids}
          onToggle={(id) => toggleCategory('dietary_category_ids', id)}
        />
        <CategoryPicker
          label="Seasonal"
          categories={categories.seasons ?? []}
          selectedIds={form.season_category_ids ?? []}
          onToggle={(id) => toggleCategory('season_category_ids', id)}
        />
      </Section>

      {/* ── Accompanying Recipes ── */}
      <Section title="Accompanying Recipes">
        <AccompanyingPicker
          recipes={allRecipes}
          currentId={recipe?.id}
          initial={recipe?.accompanying_recipes ?? []}
          selectedIds={form.accompanying_recipe_ids}
          onToggle={toggleAccompanying}
        />
      </Section>

      {/* ── Actions ── */}
      <div className="flex items-center gap-3 pt-4 border-t border-border">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving...' : isEditing ? 'Update Recipe' : 'Create Recipe'}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.push('/admin/recipes')}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-card rounded-xl border border-border shadow-card p-6">
      <h2 className="text-lg font-semibold text-foreground mb-4">{title}</h2>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

/**
 * Credits for the original recipes. Stored as text with [name](https://…)
 * links, which "Add link" writes for you; the preview shows the result.
 */
function InspirationEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const link = url.trim().match(/^https?:\/\//) ? url.trim() : url.trim() ? `https://${url.trim()}` : '';

  function addLink() {
    if (!link) return;
    const line = `[${name.trim() || link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}](${link})`;
    onChange(value.trim() ? `${value.trimEnd()}\n${line}` : line);
    setName('');
    setUrl('');
  }

  return (
    <div className="space-y-2">
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Adapted from [Lemon chicken by Ottolenghi](https://…)"
        rows={3}
      />
      <div className="flex flex-wrap gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Source name, e.g. BBC Good Food" className="h-8 flex-1 min-w-40 text-sm" />
        <Input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addLink();
            }
          }}
          placeholder="Link, e.g. https://www.bbcgoodfood.com/…"
          className="h-8 flex-[2] min-w-48 text-sm"
        />
        <Button type="button" variant="outline" size="sm" onClick={addLink} disabled={!link}>
          <Plus size={14} className="mr-1" />
          Add link
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Optional. Credits the recipes this one follows or adapts, shown as &ldquo;Recipe inspiration&rdquo; after the tips; left
        empty, the section is hidden. It can be hidden on every recipe in Settings → Site. Links are written [name](link): use
        Add link, or paste an address on its own.
      </p>
      {value.trim() && (
        <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
          <p className="mb-1 text-xs text-muted-foreground">Preview</p>
          <div
            className="space-y-1 [&_a]:underline [&_a]:decoration-primary [&_a]:decoration-2 [&_a]:underline-offset-2"
            dangerouslySetInnerHTML={{ __html: linkedTextToHtml(value) }}
          />
        </div>
      )}
    </div>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <Label className="mb-1.5">
        {label}
        {required && <span className="text-destructive ml-0.5">*</span>}
      </Label>
      {children}
    </div>
  );
}

/** An ingredient or method row that can be dragged by its grip to reorder it */
function SortableRow({ id, children }: { id: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex items-start gap-2 mb-2 ${isDragging ? 'relative z-10 opacity-80' : ''}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label="Drag to reorder"
        className="flex h-8 flex-shrink-0 cursor-grab touch-none items-center text-muted-foreground hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical size={14} />
      </button>
      {children}
    </div>
  );
}

interface CategoryPickerProps {
  label: string;
  categories: Category[];
  selectedIds: string[];
  onToggle: (id: string) => void;
}

interface AccompanyingPickerProps {
  /** null while loading */
  recipes: RecipeSummary[] | null;
  /** The recipe being edited, left out of the list */
  currentId?: string;
  /** Saved links, so they show while the full list loads */
  initial: RecipeSummary[];
  selectedIds: string[];
  onToggle: (id: string) => void;
}

function AccompanyingPicker({ recipes, currentId, initial, selectedIds, onToggle }: AccompanyingPickerProps) {
  const [search, setSearch] = useState('');

  const pool = (recipes ?? initial).filter((r) => r.id !== currentId);
  const term = search.trim().toLowerCase();
  const matches = term ? pool.filter((r) => r.title.toLowerCase().includes(term)) : pool;
  // Saved links first, then the rest A–Z (by saved links, so rows don't jump as you tick)
  const savedIds = initial.map((r) => r.id);
  const sorted = [...matches].sort((a, b) => {
    const diff = Number(savedIds.includes(b.id)) - Number(savedIds.includes(a.id));
    return diff || a.title.localeCompare(b.title);
  });

  return (
    <div>
      <p className="text-sm text-muted-foreground mb-3">
        Shown on the recipe page as recipes that go with this one.
        {selectedIds.length > 0 && ` ${selectedIds.length} selected.`}
      </p>
      <Input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search recipes"
        className="mb-2"
      />
      <div className="max-h-72 overflow-y-auto rounded-md border border-border divide-y divide-border">
        {sorted.map((r) => (
          <label key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-muted">
            <input
              type="checkbox"
              checked={selectedIds.includes(r.id)}
              onChange={() => onToggle(r.id)}
              className="h-4 w-4 accent-primary"
            />
            <span className="text-foreground">{r.title}</span>
          </label>
        ))}
        {recipes === null && <p className="px-3 py-2 text-sm text-muted-foreground">Loading recipes…</p>}
        {recipes !== null && sorted.length === 0 && (
          <p className="px-3 py-2 text-sm text-muted-foreground">No recipes match.</p>
        )}
      </div>
    </div>
  );
}

function CategoryPicker({ label, categories, selectedIds, onToggle }: CategoryPickerProps) {
  if (categories.length === 0) return null;

  return (
    <div>
      <Label className="mb-2">{label}</Label>
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => {
          const selected = selectedIds.includes(cat.id);
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onToggle(cat.id)}
              className={`px-3 py-1 rounded-full text-sm border transition-colors ${
                selected
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-muted text-muted-foreground border-border hover:border-primary/40'
              }`}
            >
              {cat.title}
            </button>
          );
        })}
      </div>
    </div>
  );
}
