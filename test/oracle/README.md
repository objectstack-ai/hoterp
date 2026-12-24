# The second calculation

The stock rules of [`docs/stages/01/design.md`](../../docs/stages/01/design.md) written a second time, to check posting against.
It comes from the design alone, by a session that writes no posting code. ⛔ A posting card does not edit it: where the two differ,
the design says who is right, and where the design is silent, the question goes to the card.

| File | What it is |
|---|---|
| `model.ts` | the rules in memory: `createModel()` with `save`, `post`, `reverse`, `fillBatches`, `postCount`, `balances`, `ledger` and the rest |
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
  const answer = await inTheApp(step);                    // yours: sign in as step.by and do it
  moment = moments[i] = answer.at;                        // when the app did it: a posting's own posting time
  expect(play(model, step, moments, places).ok, `seed ${seed}, step ${i}`).toBe(answer.ok);
}
// then compare model.balances() and model.ledger() with the app's
```

- **Time decides what a count had seen**, so the model must run on the times the app wrote down, and two steps must not share one.
- `balances()` leaves out combinations at zero; the app may keep a row for them.
- Quantities are text without trailing zeros. Sort the ledger rows of one document before comparing: their order is not a rule.
- When several rules refuse a document, the app may name another one than the model. Compare that both refuse.
- A story prints its options, the seed among them, when the test that tells it fails.
- A step of a story may be dated on an earlier day (`countedAt` too), but all of it is posted today.
- To change a draft in the model, save it whole again and give each line that stays its number (`line`).
- The model throws an error, and gives no answer, when a test names a record it does not know.

No story reaches rule 4 (an item that has moved keeps its base unit), rule 24 or rule 25 (the hourly check): the examples and
`rules.test.ts` hold the model to them, and the app needs tests of its own.

The model leaves out what changes no quantity: names, barcodes, suppliers and customers, document numbers, printing, and who may delete whose draft.
