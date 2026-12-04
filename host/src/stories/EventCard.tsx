export interface EventCardProps {
  /** The name of the event */
  title: string;
  /** A line under the title */
  tagline?: string;
  /** Is the event open for registration? */
  published?: boolean;
  /** Shown instead of the button while the event is not published */
  draftNote?: string;
  /** How many seats are left */
  seats?: number;
  /** The average rating, out of five */
  rating?: number;
  /** The colour of the header and the button */
  accent?: string;
  /** When the event starts */
  starts?: Date | string;
  /** When the event ends */
  ends?: Date;
  /** Who is speaking */
  speaker?: { name: string; role: string; topics: string[] };
  /** Pictures for the header */
  images?: string[];
  /** How large the card is */
  size?: 'small' | 'medium' | 'large';
  /** How the text is aligned */
  align?: 'left' | 'center' | 'right';
  /** The days the event runs on */
  days?: ('mon' | 'tue' | 'wed' | 'thu' | 'fri')[];
  /** What the event offers */
  perks?: ('lunch' | 'parking' | 'recording')[];
  /** Where the event is held */
  venue?: 'Amsterdam' | 'Berlin' | 'Copenhagen' | 'Dublin' | 'Edinburgh' | 'Florence' | 'Online';
  /** The languages of the talks */
  languages?: ('en' | 'nl' | 'de' | 'fr')[];
  /** How many columns the details take */
  columns?: 1 | 2 | 3;
  /** The address of the event page, made from its title */
  slug?: string;
  /** The id in the database */
  id?: string;
  /** A note only the staff sees */
  staffNote?: string;
  /** Not for stories: set by the app shell */
  trackingKey?: string;
  /** Called when the visitor registers */
  onRegister?: () => void;
}

const when = (value: Date | string | undefined) => {
  if (value === undefined) return 'not set';
  const date = new Date(value);
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC (${value instanceof Date ? 'a Date' : `a ${typeof value}`})`;
};

/** A card that announces an event. It takes one prop for every kind of control Storybook has. */
export const EventCard = ({
  title,
  tagline,
  published = false,
  draftNote,
  seats,
  rating,
  accent = '#5a4fcf',
  starts,
  ends,
  speaker,
  images = [],
  size = 'medium',
  align = 'left',
  days = [],
  perks = [],
  venue,
  languages = [],
  columns = 2,
  slug,
  id,
  staffNote,
  onRegister,
}: EventCardProps) => {
  const details: [string, string][] = [
    ['Starts', when(starts)],
    ['Ends', when(ends)],
    ['Seats', seats === undefined ? 'not set' : String(seats)],
    ['Rating', rating === undefined ? 'not set' : `${rating} / 5`],
    ['Venue', venue ?? 'not set'],
    ['Days', days.join(', ') || 'none'],
    ['Perks', perks.join(', ') || 'none'],
    ['Languages', languages.join(', ') || 'none'],
    [
      'Speaker',
      speaker ? `${speaker.name}, ${speaker.role} (${speaker.topics.join(', ')})` : 'not set',
    ],
    ['Slug', slug ?? 'not set'],
    ['Id', id ?? 'not set'],
    ...(staffNote === undefined ? [] : [['Staff note', staffNote] satisfies [string, string]]),
  ];
  return (
    <article
      style={{
        font: `${{ small: 12, medium: 14, large: 16 }[size]}px/1.5 system-ui`,
        width: { small: 320, medium: 440, large: 560 }[size],
        border: '1px solid #d0d7de',
        borderRadius: 8,
        overflow: 'hidden',
        textAlign: align,
        color: '#1f2328',
        background: '#fff',
      }}
    >
      <header style={{ background: accent, color: '#fff', padding: '12px 16px' }}>
        <h3 style={{ margin: 0, fontSize: '1.3em' }}>{title}</h3>
        {tagline && <p style={{ margin: 0, opacity: 0.9, whiteSpace: 'pre-line' }}>{tagline}</p>}
      </header>
      {images.length > 0 && (
        <div style={{ display: 'flex', gap: 4, padding: '8px 16px 0' }}>
          {images.map((url) => (
            <img key={url} src={url} alt="" style={{ height: 48, borderRadius: 4 }} />
          ))}
        </div>
      )}
      <dl
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${columns}, 1fr)`,
          gap: '6px 16px',
          margin: 0,
          padding: '12px 16px',
        }}
      >
        {details.map(([name, value]) => (
          <div key={name}>
            <dt style={{ fontSize: '0.8em', opacity: 0.6 }}>{name}</dt>
            <dd style={{ margin: 0 }} data-detail={name}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <footer style={{ padding: '0 16px 12px' }}>
        {published ? (
          <button
            type="button"
            onClick={onRegister}
            style={{
              font: 'inherit',
              background: accent,
              color: '#fff',
              border: 0,
              borderRadius: 999,
              padding: '6px 16px',
              cursor: 'pointer',
            }}
          >
            Register
          </button>
        ) : (
          <em>{draftNote ?? 'Not published yet'}</em>
        )}
      </footer>
    </article>
  );
};
