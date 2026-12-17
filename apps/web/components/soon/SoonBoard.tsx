import { Clock, type LucideIcon } from 'lucide-react';

/** One preview card of a coming-soon page. It announces, it never opens anything. */
export interface SoonCard {
  key: string;
  icon: LucideIcon;
  title: string;
  description: string;
}

export interface SoonBoardProps {
  /** The strong "coming soon" mark over the title. */
  badge: string;
  title: string;
  body: string;
  /** The heading of the card list. */
  heading: string;
  /** A small line under the cards. */
  note?: string;
  cards: readonly SoonCard[];
}

/**
 * The shared face of a destination that is announced and not built yet (Ferramentas and Apps): a
 * hero with a large badge in the tenant's brand colour, then the preview of what will be there, two
 * cards to a row. Presentational only: props in, no link, no request, no dot.
 */
export function SoonBoard({ badge, title, body, heading, note, cards }: SoonBoardProps) {
  // Two tall, one wide. A tall card left alone at the end widens to close its row.
  const wide = cards.map((_, i) => i % 3 === 2 || (i % 3 === 0 && i === cards.length - 1));

  return (
    <div className="flex flex-col gap-3 px-4 pt-3 pb-6 md:px-0">
      {/* No fixed aspect ratio on the hero: one would clip the text at 320px. */}
      <header className="relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-border bg-brand-soft px-5 py-6">
        <p
          data-soon-badge
          className="flex w-fit items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-2xl font-extrabold uppercase tracking-wide text-on-brand shadow-md"
        >
          <Clock aria-hidden size={24} strokeWidth={2.4} />
          {badge}
        </p>
        <h1 className="text-3xl font-bold text-text">{title}</h1>
        <p className="text-sm text-text-secondary">{body}</p>
        <span aria-hidden className="absolute bottom-0 left-0 h-1 w-[28%] bg-brand" />
      </header>

      <h2 className="pt-2 text-base font-bold text-text">{heading}</h2>
      <ul className="grid grid-cols-2 gap-3">
        {cards.map((card, i) => {
          const Icon = card.icon;
          return (
            <li
              key={card.key}
              data-soon-card={card.key}
              data-wide={wide[i] || undefined}
              className={`flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-3 ${
                wide[i] ? 'col-span-2 min-h-32' : 'aspect-[5/6]'
              }`}
            >
              <span
                aria-hidden
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-on-brand"
              >
                <Icon size={20} strokeWidth={2} />
              </span>
              <span className="flex flex-col gap-1">
                <span className="text-base font-bold leading-tight text-text">{card.title}</span>
                <span className="text-xs text-text-secondary">{card.description}</span>
              </span>
            </li>
          );
        })}
      </ul>

      {note ? <p className="text-xs text-text-tertiary">{note}</p> : null}
    </div>
  );
}
