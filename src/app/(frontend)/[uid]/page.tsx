import { cache } from 'react';
import { notFound } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowDown, ChevronRight, Flame, Printer, Users } from 'lucide-react';
import { createClient, getUserId } from '@/lib/supabase/server';
import { RecipeService, FavouriteService, SettingsService } from '@/lib/supabase/services';
import { getImageUrl, textToHtml, linkedTextToHtml, imageFocus, categoryLabel } from '@/lib/recipes';
import { formatIngredient } from '@/lib/units';
import RecipeContentClient from './RecipeContentClient';
import { FavouriteButton } from '@/components/recipe/FavouriteButton';
import { CookModeButton } from '@/components/recipe/CookModeButton';
import { RecipeCard } from '@/components/recipe/RecipeCard';
import { RecipeViewTracker } from '@/components/recipe/RecipeViewTracker';
import { LogoTimer, LogoRays, LaceBand } from '@/components/brand';
import { formatMinutesLong, formatMinutesShort } from '@/lib/time';
import { restHeading, restNoun, timeSequence, type TimeStage } from '@/lib/rest';
import { cn } from '@/utils/cn';
import type { Metadata } from 'next';
import type { Recipe } from '@/types/recipe';

interface PageProps {
  params: Promise<{ uid: string }>;
}

// generateMetadata and the page both need the recipe: one query per request
const getRecipe = cache(async (uid: string) => RecipeService.getByUid(await createClient(), uid));

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { uid } = await params;
  const result = await getRecipe(uid);

  if (!result.success || !result.data) {
    return { title: 'Recipe Not Found' };
  }

  const recipe = result.data;
  const imageUrl = getImageUrl(recipe.feature_image_path);

  return {
    title: recipe.subtitle ? `${recipe.title} (${recipe.subtitle})` : recipe.title,
    description: recipe.short_description,
    // Drafts and archived recipes only open for staff; keep them out of search engines
    ...(recipe.status !== 'published' ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title: recipe.title,
      description: recipe.short_description,
      ...(imageUrl ? { images: [{ url: imageUrl }] } : {}),
    },
  };
}

export default async function RecipePage({ params }: PageProps) {
  const { uid } = await params;
  const supabase = await createClient();
  // The user id is checked locally, so the recipe and the favourites load side by side
  const userId = await getUserId(supabase);
  const [result, favouriteIdsResult, settings] = await Promise.all([
    getRecipe(uid),
    userId ? FavouriteService.getUserFavouriteIds(supabase, userId) : null,
    SettingsService.get(supabase),
  ]);

  if (!result.success || !result.data) {
    notFound();
  }

  const recipe = result.data;
  const imageUrl = getImageUrl(recipe.feature_image_path);
  const allCategories = [
    ...recipe.course_categories,
    ...recipe.cuisine_categories,
    ...recipe.dietary_categories,
    ...recipe.season_categories,
  ];
  const course = recipe.course_categories[0];
  const timeStages = timeSequence(recipe.prep_time, recipe.cook_time, recipe.rest_periods);
  // Staff can open unpublished recipes; visitors only ever get published ones
  const pairs = recipe.accompanying_recipes.filter((r) => r.status === 'published');

  const isFavourited = !!favouriteIdsResult?.data?.includes(recipe.id);

  return (
    <>
      {recipe.status !== 'published' && (
        <div role="status" className="bg-brand-muted">
          <p className="mx-auto max-w-7xl px-4 py-3 text-sm sm:px-8">
            <strong>{recipe.status === 'draft' ? 'Draft' : 'Archived'}:</strong>{' '}
            {recipe.status === 'draft'
              ? 'not on the site yet. Only editors and admins can see this page.'
              : 'taken off the site. Only editors and admins can see this page.'}{' '}
            <Link href={`/admin/recipe/${recipe.id}/edit`} className="font-medium underline">
              Edit or publish
            </Link>
          </p>
        </div>
      )}
      <article className="mx-auto max-w-7xl px-4 sm:px-8">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex flex-wrap gap-1.5 pt-6 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground hover:underline">Home</Link>
          <span aria-hidden="true">/</span>
          <Link href="/recipes" className="hover:text-foreground hover:underline">Recipes</Link>
          {course && (
            <>
              <span aria-hidden="true">/</span>
              <Link href={`/recipes?course=${course.uid}`} className="hover:text-foreground hover:underline">
                {course.title}
              </Link>
            </>
          )}
        </nav>

        {/* Header */}
        <header className={cn('grid gap-8 pt-5', imageUrl && 'lg:grid-cols-2 lg:items-center lg:gap-16')}>
          <div className="min-w-0">
            <h1 className="font-display text-[clamp(2.5rem,5.5vw,4.5rem)] leading-[1.05] text-balance">
              {recipe.title}
            </h1>
            {recipe.subtitle && (
              <p className="mt-2.5 font-display text-[1.375rem] italic text-muted-foreground">{recipe.subtitle}</p>
            )}
            {/* The full description introduces the recipe; the short one is for cards */}
            {(recipe.full_description || recipe.short_description) && (
              <div
                className="mt-5 max-w-[34rem] space-y-3 text-lg leading-relaxed"
                dangerouslySetInnerHTML={{ __html: textToHtml(recipe.full_description || recipe.short_description) }}
              />
            )}

            {allCategories.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-1.5">
                {allCategories.map((cat) => (
                  <Link
                    key={cat.id}
                    href={`/recipes?${cat.type}=${cat.uid}`}
                    className={cn(
                      'rounded-full border px-3 py-0.5 text-[0.8125rem] transition-colors hover:border-foreground',
                      cat.page_label ? 'border-lace bg-brand-muted' : 'border-border'
                    )}
                  >
                    {categoryLabel(cat)}
                  </Link>
                ))}
              </div>
            )}

            {/* Facts */}
            <div className="mt-8 flex flex-wrap items-center gap-x-10 gap-y-5 border-y border-border py-6">
              <RecipeTimes stages={timeStages} total={recipe.total_time} />
              {recipe.servings != null && (
                <Fact icon={<Users size={30} strokeWidth={1.6} />} label="Serves">
                  {recipe.servings}
                </Fact>
              )}
              {recipe.calories_per_serving != null && (
                <Fact icon={<Flame size={30} strokeWidth={1.6} />} label="Calories">
                  {recipe.calories_per_serving} per serving
                </Fact>
              )}
            </div>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <a
                href="#recipe"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[0.9375rem] font-medium text-primary-foreground transition hover:brightness-95"
              >
                <ArrowDown size={17} />
                Jump to recipe
              </a>
              <FavouriteButton recipeId={recipe.id} recipeTitle={recipe.title} initialFavourited={isFavourited} isLoggedIn={!!userId} />
              <CookModeButton />
              <Link
                href={`/print/${recipe.uid}`}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-[0.9375rem] font-medium transition hover:border-foreground"
              >
                <Printer size={17} />
                Print
              </Link>
            </div>
          </div>

          {imageUrl && (
            <div className="relative order-first aspect-square overflow-hidden rounded-2xl bg-muted lg:order-none lg:aspect-[9/10]">
              <Image
                src={imageUrl}
                style={imageFocus(recipe)}
                alt={recipe.feature_image_alt || recipe.title}
                fill
                className="object-cover"
                sizes="(min-width: 1024px) 50vw, 100vw"
                priority
              />
            </div>
          )}
        </header>

        {/* Ingredients + method, with serving suggestions, tips and recipe inspiration under the method */}
        <div className="pt-16">
          <RecipeContentClient recipe={recipe}>
            {recipe.serving_suggestions && (
              <Note title="Serving suggestions" html={textToHtml(recipe.serving_suggestions)} />
            )}
            {recipe.tips && <Note title="Tips" html={textToHtml(recipe.tips)} />}
            {/* Hidden site-wide when switched off in the admin (Settings → Site) */}
            {settings.show_recipe_inspiration && recipe.inspiration.trim() && <Note title="Recipe inspiration" html={linkedTextToHtml(recipe.inspiration)} />}
          </RecipeContentClient>
        </div>
      </article>

      {/* Goes well with */}
      {pairs.length > 0 && (
        <>
          <LaceBand className="mt-20" />
          <section aria-labelledby="pairs-title" className="mx-auto max-w-7xl px-4 pt-12 sm:px-8">
            <h2 id="pairs-title" className="font-display text-[clamp(1.875rem,3.4vw,2.5rem)] leading-tight">
              Goes well with
            </h2>
            <p className="mt-1.5 text-muted-foreground">Make it a meal.</p>
            <div className="mt-7 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {pairs.map((r) => (
                <RecipeCard key={r.id} recipe={r} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />
              ))}
            </div>
          </section>
        </>
      )}


      {/* Counts one view for the admin reports (skips staff, bots and quick repeats) */}
      <RecipeViewTracker recipeId={recipe.id} />

      <RecipeJsonLd recipe={recipe} imageUrl={imageUrl} />
    </>
  );
}

/** What a time stage is called: "Prep", "Marinating", "Cook" */
function stageName(stage: TimeStage): string {
  return stage.kind === 'prep' ? 'Prep' : stage.kind === 'cook' ? 'Cook' : restNoun(stage.period);
}

/**
 * The recipe's times. One time shows on its own ("Cook time · 20 minutes").
 * Several show as the total, with the stages in cooking order beneath it:
 * "Prep 10 min › Marinating 1 hr › Cook 4 hr". Each arrow stays at the end
 * of its stage, so a wrapped line never starts with one.
 */
function RecipeTimes({ stages, total }: { stages: TimeStage[]; total: number | null }) {
  if (stages.length === 0) return null;
  if (stages.length === 1 || total == null) {
    const [stage] = stages;
    return (
      <Fact
        icon={<LogoTimer minutes={stage.minutes} label="" className="size-15" />}
        label={stage.kind === 'rest' ? restHeading(stage.period) : `${stageName(stage)} time`}
      >
        {formatMinutesLong(stage.minutes)}
      </Fact>
    );
  }
  return (
    <div className="flex basis-full items-center gap-3 sm:basis-auto">
      <span className="grid size-15 flex-shrink-0 place-items-center">
        <LogoTimer minutes={total} label="" className="size-15" />
      </span>
      <div className="min-w-0">
        <p className="font-display text-[1.1875rem] leading-tight">Total time</p>
        <p className="tabular-nums">{formatMinutesLong(total)}</p>
        <ol className="mt-1 flex flex-wrap gap-x-1.5 text-sm text-muted-foreground" aria-label="Time in cooking order">
          {stages.map((stage, i) => (
            <li key={i} className="flex items-center gap-1.5 whitespace-nowrap tabular-nums">
              <span>
                {stageName(stage)} <span className="font-medium text-foreground">{formatMinutesShort(stage.minutes)}</span>
              </span>
              {i < stages.length - 1 && <ChevronRight size={14} aria-hidden="true" />}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function Fact({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-15 place-items-center">{icon}</span>
      <div>
        <p className="font-display text-[1.1875rem] leading-tight">{label}</p>
        <p className="tabular-nums">{children}</p>
      </div>
    </div>
  );
}

function Note({ title, html }: { title: string; html: string }) {
  return (
    <aside className="mt-10 grid grid-cols-[auto_1fr] gap-5 rounded-2xl border border-border p-6">
      <svg viewBox="0 0 180 180" className="size-12 text-primary-foreground" aria-hidden="true">
        <circle cx="90" cy="90" r="90" className="fill-primary" />
        <LogoRays />
      </svg>
      <div className="min-w-0">
        <h2 className="font-display text-2xl leading-tight">{title}</h2>
        <div
          className="mt-2 space-y-3 text-[1.0625rem] [&_a]:underline [&_a]:decoration-primary [&_a]:decoration-2 [&_a]:underline-offset-4 [&_a:hover]:decoration-foreground"
          dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </aside>
  );
}

function RecipeJsonLd({ recipe, imageUrl }: { recipe: Recipe; imageUrl: string | null }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: recipe.title,
    ...(recipe.subtitle ? { alternateName: recipe.subtitle } : {}),
    description: recipe.short_description,
    ...(imageUrl ? { image: imageUrl } : {}),
    ...(recipe.prep_time ? { prepTime: `PT${recipe.prep_time}M` } : {}),
    ...(recipe.cook_time ? { cookTime: `PT${recipe.cook_time}M` } : {}),
    ...(recipe.total_time ? { totalTime: `PT${recipe.total_time}M` } : {}),
    ...(recipe.servings ? { recipeYield: `${recipe.servings} servings` } : {}),
    ...(recipe.calories_per_serving
      ? { nutrition: { '@type': 'NutritionInformation', calories: `${recipe.calories_per_serving} calories` } }
      : {}),
    recipeCategory: recipe.course_categories.map((c) => c.title),
    recipeCuisine: recipe.cuisine_categories.map((c) => c.title),
    recipeIngredient: recipe.ingredient_groups.flatMap((g) =>
      g.items.map((item) => formatIngredient(item))
    ),
    recipeInstructions: recipe.method_groups.flatMap((g) =>
      g.items.map((step, i) => ({
        '@type': 'HowToStep',
        position: i + 1,
        text: step,
      }))
    ),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
