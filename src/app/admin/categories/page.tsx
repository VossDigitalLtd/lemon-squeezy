'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Plus, Pencil, Trash2, Check, X, ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/lib/toast/context';
import { getImageUrl } from '@/lib/recipes';
import type { Category, CategoryType } from '@/types/recipe';
import type { CategoryUpdate } from '@/lib/supabase/services/CategoryService';
import { TRASH_DAYS } from '@/lib/trash';

const TAB_CONFIG: { type: CategoryType; label: string }[] = [
  { type: 'course', label: 'Courses' },
  { type: 'cuisine', label: 'Cuisines' },
  { type: 'dietary', label: 'Dietary' },
  { type: 'season', label: 'Seasonal' },
];

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<Record<CategoryType, Category[]>>({
    course: [],
    cuisine: [],
    dietary: [],
    season: [],
  });
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  useEffect(() => {
    fetchCategories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchCategories() {
    setLoading(true);
    try {
      const res = await fetch('/api/category', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load');
      const json = await res.json();
      setCategories({
        course: json.data?.courses || [],
        cuisine: json.data?.cuisines || [],
        dietary: json.data?.dietaries || [],
        season: json.data?.seasons || [],
      });
    } catch {
      addToast('Failed to load categories', 'error');
    } finally {
      setLoading(false);
    }
  }

  function handleCreated(cat: Category) {
    setCategories((prev) => ({
      ...prev,
      [cat.type]: [...prev[cat.type], cat].sort((a, b) => a.title.localeCompare(b.title)),
    }));
  }

  function handleUpdated(cat: Category) {
    setCategories((prev) => ({
      ...prev,
      [cat.type]: prev[cat.type]
        .map((c) => (c.id === cat.id ? cat : c))
        .sort((a, b) => a.title.localeCompare(b.title)),
    }));
  }

  function handleDeleted(type: CategoryType, id: string) {
    setCategories((prev) => ({
      ...prev,
      [type]: prev[type].filter((c) => c.id !== id),
    }));
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">Categories</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Manage recipe categories for courses, cuisines, dietary options and seasonal collections (such as Christmas).
          Each category has its own page, the recipe list filtered to it; give it an <strong>introduction</strong> to show at the top.
          Switch on <strong>Homepage</strong> to show a category in the homepage rail; lower
          order numbers come first. Categories without a photo use their newest recipe photo.
        </p>
        <p className="text-sm text-muted-foreground mt-2">
          A category can also have a <strong>name on recipe pages</strong>, such as &ldquo;From a Cypriot kitchen&rdquo; for
          Cypriot. It replaces the name on the recipe page&rsquo;s category labels, where it&rsquo;s highlighted, and on
          the Cypriot section of the homepage. Menus, filters and recipe cards keep the ordinary name. Leave it empty to
          use the ordinary name everywhere.
        </p>
      </div>

      <Tabs defaultValue="course">
        <TabsList className="mb-6">
          {TAB_CONFIG.map(({ type, label }) => (
            <TabsTrigger key={type} value={type}>
              {label}
              <span className="ml-1.5 text-xs text-muted-foreground">
                ({categories[type].length})
              </span>
            </TabsTrigger>
          ))}
        </TabsList>

        {TAB_CONFIG.map(({ type }) => (
          <TabsContent key={type} value={type}>
            <CategoryList
              type={type}
              categories={categories[type]}
              loading={loading}
              onCreated={handleCreated}
              onUpdated={handleUpdated}
              onDeleted={(id) => handleDeleted(type, id)}
            />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

// ─── Category List per Type ──────────────────────────────────────────────────

interface CategoryListProps {
  type: CategoryType;
  categories: Category[];
  loading: boolean;
  onCreated: (cat: Category) => void;
  onUpdated: (cat: Category) => void;
  onDeleted: (id: string) => void;
}

function CategoryList({ type, categories, loading, onCreated, onUpdated, onDeleted }: CategoryListProps) {
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editLabel, setEditLabel] = useState('');
  const [editIntro, setEditIntro] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const { addToast } = useToast();

  async function handleCreate() {
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const res = await fetch('/api/category', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, title: newTitle.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create');
      onCreated(json.data);
      setNewTitle('');
      addToast('Category created', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to create category', 'error');
    } finally {
      setCreating(false);
    }
  }

  async function saveCategory(id: string, update: CategoryUpdate, message = 'Category updated') {
    try {
      const res = await fetch(`/api/category/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(update),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update');
      onUpdated(json.data);
      addToast(message, 'success');
      return true;
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to update category', 'error');
      return false;
    }
  }

  async function handleUpdate(id: string) {
    if (!editTitle.trim()) return;
    if (await saveCategory(id, { title: editTitle.trim(), page_label: editLabel.trim() || null, intro: editIntro.trim() })) setEditingId(null);
  }

  async function handleImageUpload(cat: Category, file: File) {
    setUploadingId(cat.id);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Upload failed');
      await saveCategory(cat.id, { image_path: json.data.path, image_alt: cat.title }, 'Photo updated');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to upload image', 'error');
    } finally {
      setUploadingId(null);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/category/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete');
      onDeleted(id);
      addToast(`Moved to the Trash. You can restore it there for ${TRASH_DAYS} days.`, 'success');
    } catch {
      addToast('Failed to delete category', 'error');
    } finally {
      setDeletingId(null);
    }
  }

  function startEditing(cat: Category) {
    setEditingId(cat.id);
    setEditTitle(cat.title);
    setEditLabel(cat.page_label ?? '');
    setEditIntro(cat.intro ?? '');
  }

  return (
    <div className="bg-card rounded-xl border border-border shadow-card">
      {/* Add new */}
      <div className="flex items-center gap-2 p-4 border-b border-border">
        <Input
          placeholder={`Add new ${type}...`}
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
          disabled={creating}
        />
        <Button size="sm" onClick={handleCreate} disabled={creating || !newTitle.trim()}>
          <Plus size={14} className="mr-1" />
          Add
        </Button>
      </div>

      {/* List */}
      <div className="divide-y divide-border">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3">
              <div className="h-4 w-32 bg-muted animate-pulse rounded-md" />
            </div>
          ))
        ) : categories.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            No {type} categories yet
          </div>
        ) : (
          categories.map((cat) => (
            <div key={cat.id} className="flex items-center gap-3 px-4 py-2.5">
              <CategoryPhoto
                category={cat}
                uploading={uploadingId === cat.id}
                onUpload={(file) => handleImageUpload(cat, file)}
                onRemove={() => saveCategory(cat.id, { image_path: null, image_alt: null }, 'Photo removed')}
              />
              {editingId === cat.id ? (
                <>
                  <div className="flex-1 min-w-0 grid gap-2 sm:grid-cols-2">
                    {(
                      [
                        { label: 'Name', value: editTitle, set: setEditTitle, placeholder: '' },
                        { label: 'Name on recipe pages (optional)', value: editLabel, set: setEditLabel, placeholder: editTitle || 'Same as the name' },
                      ] as const
                    ).map((field, i) => (
                      <label key={field.label} className="grid gap-1 text-xs text-muted-foreground">
                        {field.label}
                        <Input
                          value={field.value}
                          placeholder={field.placeholder}
                          onChange={(e) => field.set(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleUpdate(cat.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="h-8 text-sm"
                          autoFocus={i === 0}
                        />
                      </label>
                    ))}
                    <label className="grid gap-1 text-xs text-muted-foreground sm:col-span-2">
                      Introduction on its page (optional)
                      <Textarea
                        value={editIntro}
                        onChange={(e) => setEditIntro(e.target.value)}
                        onKeyDown={(e) => e.key === 'Escape' && setEditingId(null)}
                        placeholder={`A sentence or two at the top of the ${editTitle || 'category'} recipes page`}
                        rows={2}
                        className="text-sm"
                      />
                    </label>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => handleUpdate(cat.id)}>
                    <Check size={14} className="text-green-600" />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                    <X size={14} />
                  </Button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => startEditing(cat)}
                    className="group flex-1 min-w-0 text-left text-sm text-foreground"
                    title="Rename"
                  >
                    <span className="block truncate group-hover:underline">{cat.title}</span>
                    {cat.page_label && (
                      <span className="block truncate text-xs text-muted-foreground">
                        On recipe pages: &ldquo;{cat.page_label}&rdquo;
                      </span>
                    )}
                    {cat.intro?.trim() && (
                      <span className="block truncate text-xs text-muted-foreground">Introduction: {cat.intro.trim()}</span>
                    )}
                  </button>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch
                      size="sm"
                      checked={!!cat.show_on_home}
                      onCheckedChange={(checked) =>
                        saveCategory(cat.id, { show_on_home: checked }, checked ? 'Shown on homepage' : 'Hidden from homepage')
                      }
                      aria-label={`Show ${cat.title} on the homepage`}
                    />
                    Homepage
                  </label>
                  {cat.show_on_home && (
                    <Input
                      type="number"
                      defaultValue={cat.sort_order ?? 0}
                      onBlur={(e) => {
                        const value = parseInt(e.target.value, 10);
                        if (Number.isInteger(value) && value !== cat.sort_order) {
                          saveCategory(cat.id, { sort_order: value }, 'Order updated');
                        }
                      }}
                      className="h-8 w-16 text-sm"
                      aria-label={`Homepage order for ${cat.title}`}
                      title="Homepage order (lower comes first)"
                    />
                  )}
                  <Button variant="ghost" size="sm" onClick={() => startEditing(cat)}>
                    <Pencil size={14} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(cat.id)}
                    disabled={deletingId === cat.id}
                    title="Move to Trash"
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 size={14} />
                  </Button>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ─── Category photo ──────────────────────────────────────────────────────────

interface CategoryPhotoProps {
  category: Category;
  uploading: boolean;
  onUpload: (file: File) => void;
  onRemove: () => void;
}

function CategoryPhoto({ category, uploading, onUpload, onRemove }: CategoryPhotoProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const url = getImageUrl(category.image_path ?? null);

  return (
    <div className="relative h-10 w-10 flex-shrink-0">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        className="h-10 w-10 rounded-full overflow-hidden border border-border bg-muted flex items-center justify-center text-muted-foreground hover:border-primary transition-colors"
        aria-label={url ? `Replace photo for ${category.title}` : `Add photo for ${category.title}`}
        title={url ? 'Replace photo' : 'Add photo'}
      >
        {url ? (
          <Image src={url} alt={category.image_alt || category.title} width={40} height={40} className="h-full w-full object-cover" />
        ) : uploading ? (
          <span className="text-[10px]">…</span>
        ) : (
          <ImagePlus size={16} />
        )}
      </button>
      {url && (
        <button
          type="button"
          onClick={onRemove}
          className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-foreground text-background flex items-center justify-center"
          aria-label={`Remove photo for ${category.title}`}
        >
          <X size={10} />
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUpload(file);
          e.target.value = '';
        }}
      />
    </div>
  );
}
