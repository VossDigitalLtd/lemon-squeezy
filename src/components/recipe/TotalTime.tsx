import { LogoTimer } from '@/components/brand';
import { formatMinutesShort } from '@/lib/time';

/**
 * A recipe's total time in a line of small print, e.g. on cards: the timer
 * icon and "1 hr 5 min". Size the icon with iconClassName (it varies with
 * the card); the text follows the surrounding line.
 */
export function TotalTime({ minutes, iconClassName = 'size-7' }: { minutes: number; iconClassName?: string }) {
  const text = formatMinutesShort(minutes);
  return (
    <>
      <LogoTimer minutes={minutes} label={`${text} total`} className={iconClassName} />
      <span>{text}</span>
    </>
  );
}
