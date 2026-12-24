/**
 * The test "nobody oversells" as a picture: 50 desks, 40 people who each take 3 at the same moment. 16 get them, 24 are
 * told that there are not enough, 2 desks are left. CI runs exactly this on PostgreSQL.
 */
export function Rush({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <figure>
      <div className="grid grid-cols-10 gap-1.5" role="img" aria-label={label}>
        {Array.from({ length: 40 }, (_, i) => (
          <span
            key={i}
            className={`flex aspect-square items-center justify-center rounded-[3px] text-sm font-semibold tabular-nums ${
              i < 16 ? 'bg-fd-foreground text-fd-background' : 'border border-hot/50 text-hot'
            }`}
          >
            {i < 16 ? '3' : '0'}
          </span>
        ))}
      </div>
      <figcaption className="mt-4 text-fd-muted-foreground">{children}</figcaption>
    </figure>
  );
}
