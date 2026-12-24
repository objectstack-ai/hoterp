# The second calculation

The stock rules of [`docs/stages/01/design.md`](../../docs/stages/01/design.md) written a second time, to check posting against.
It comes from the design alone, by a session that writes no posting code. ⛔ A posting card does not edit it: where the two differ,
the design says who is right, and where the design is silent, the question goes to the card.

| File | What it is |
|---|---|
| `model.ts` | the rules in memory: `createModel()` with `save`, `post`, `reverse`, `fillBatches`, `workOut`, `postCount`, `balances`, `ledger`, `countings` and the rest |
| `roles.ts` | the role table, as far as the rules and the examples ask about it |
| `orders.ts` | `allowedOutcomes()`: what may come out when several people act at once |
| `story.ts` | `story()`: random documents from a seed, with a switch for each kind |
| `decimal.ts` | decimals as whole numbers |

`examples.test.ts` holds the model to every worked example, `rules.test.ts` to points of the rules that no example reaches.

## Checking posting against it

```ts
const places = world(today);                              // create the same records in the app
const model = createModel({ timeZone, now: () => moment });
settle(model, places);

const steps = story({ seed, today, kinds: { count: false, closing: false } });
const moments: number[] = [];
for (const [i, step] of steps.entries()) {
  const answer = await inTheApp(step);                    // yours: sign in as step.by and do it; at 'next day', move the clock
  moment = moments[i] = answer.at;                        // when the app did it: a posting's own posting time
  expect(play(model, step, moments, places).ok, `seed ${seed}, step ${i}`).toBe(answer.ok);
}
// then compare model.balances(), model.ledger() and model.countings() with the app's
```

- **Time decides what a count had seen**, so the model must run on the times the app wrote down, and two steps must not share one.
- **A story goes on for up to three days after the first.** Its step `next day` does nothing in the model: the test moves the app's
  clock to midnight of `step.day` and answers with that moment. A test that cannot do so switches it off: `{ 'next day': false }`.
- `countings()` says when goods were last counted, by which posted count, and since when they are to be counted again (rule 22a),
  also for goods at zero. An answer with `again` names such goods: a movement was posted but may be part of what was counted, or
  Work Out Differences wrote its numbers although Post would refuse the count by rule 13, 22 or 23.
- `balances()` leaves out combinations at zero; the app may keep a row for them.
- Quantities are text without trailing zeros. Sort the ledger rows of one document before comparing: their order is not a rule.
- When several rules refuse a document, the app may name another one than the model. Compare that both refuse.
- A story prints its options, the seed among them, when the test that tells it fails.
- A step of a story may be dated on an earlier day (`countedAt` too), but it is posted on the day the story has reached.
- To change a draft in the model, save it whole again and give each line that stays its number (`line`).
- The model throws an error, and gives no answer, when a test names a record it does not know.

No story reaches rule 4 (an item that has moved keeps its base unit), a change of *counted at* (rule 20), rule 24 or rule 25 (the
hourly check): the examples and `rules.test.ts` hold the model to them, and the app needs tests of its own.

The model has one time zone, so it cannot say what rule 22 says about a platform whose today is another day. It has no way to change
the warehouse of a count (rule 19) and answers a low level at once, without the notice rows of rule 25. It also leaves out what
changes no quantity: names, how codes are written, barcodes, suppliers and customers, document numbers, printing, and who may delete
whose draft.
