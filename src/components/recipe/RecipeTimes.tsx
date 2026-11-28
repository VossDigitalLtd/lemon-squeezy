import { ChevronRight } from 'lucide-react';
import { LogoTimer } from '@/components/brand';
import { restHeading, restNoun, timeSequence, type RestPeriod, type TimeStage } from '@/lib/rest';
import { formatMinutesLong, formatMinutesShort } from '@/lib/time';
import { cn } from '@/utils/cn';

/**
 * A recipe's times, wherever a recipe is introduced (recipe page, homepage
 * hero). One time shows on its own ("Cook time · 20 minutes"). Several show
 * as the total, with the stages in cooking order beneath it:
 * "Prep 10 min › Marinating 1 hr › Cook 4 hr". Each arrow stays at the end
 * of its stage, so a wrapped line never starts with one.
 */
export function RecipeTimes({
  recipe,
}: {
  recipe: { prep_time: number | null; cook_time: number | null; rest_periods?: RestPeriod[] | null; total_time: number | null };
}) {
  const stages = timeSequence(recipe.prep_time, recipe.cook_time, recipe.rest_periods);
  const total = recipe.total_time;
  if (stages.length === 0) return null;

  if (stages.length === 1 || total == null) {
    const [stage] = stages;
    return (
      <RecipeFact
        icon={<LogoTimer minutes={stage.minutes} label="" className="size-15" />}
        label={stage.kind === 'rest' ? restHeading(stage.period) : `${stageName(stage)} time`}
      >
        {formatMinutesLong(stage.minutes)}
      </RecipeFact>
    );
  }

  return (
    <RecipeFact icon={<LogoTimer minutes={total} label="" className="size-15" />} label="Total time" className="basis-full sm:basis-auto">
      {formatMinutesLong(total)}
      <ol className="mt-1 flex flex-wrap gap-x-1.5 text-sm text-muted-foreground" aria-label="Time in cooking order">
        {stages.map((stage, i) => (
          <li key={i} className="flex items-center gap-1.5 whitespace-nowrap">
            <span>
              {stageName(stage)} <span className="font-medium text-foreground">{formatMinutesShort(stage.minutes)}</span>
            </span>
            {i < stages.length - 1 && <ChevronRight size={14} aria-hidden="true" />}
          </li>
        ))}
      </ol>
    </RecipeFact>
  );
}

/** One fact about a recipe beside its icon: "Prep time / 10 minutes", "Serves / 4" */
export function RecipeFact({
  icon,
  label,
  className,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <span className="grid size-15 flex-shrink-0 place-items-center">{icon}</span>
      <div className="min-w-0">
        <p className="font-display text-[1.1875rem] leading-tight">{label}</p>
        <div className="tabular-nums">{children}</div>
      </div>
    </div>
  );
}

/** What a time stage is called: "Prep", "Marinating", "Cook" */
function stageName(stage: TimeStage): string {
  return stage.kind === 'prep' ? 'Prep' : stage.kind === 'cook' ? 'Cook' : restNoun(stage.period);
}
