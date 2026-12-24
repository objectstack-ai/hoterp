/**
 * The test "nobody oversells" as a picture: 50 desks, 40 people who each take 3 at the same moment. 16 get them, 24 are
 * told that there are not enough, 2 desks are left. CI runs exactly this on PostgreSQL.
 */
export function Rush() {
  return (
    <figure>
      <div className="grid grid-cols-10 gap-1.5" role="img" aria-label="40 people: 16 got their 3 desks, 24 were refused.">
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
      <figcaption className="mt-4 text-fd-muted-foreground">
        50 desks, and 40 people who each take 3 at the same moment. <strong className="text-fd-foreground">16 get them</strong>,{' '}
        <strong className="text-hot">24 are told there are not enough</strong>, and 2 desks are left. Every change to HotERP runs this test.
      </figcaption>
    </figure>
  );
}
