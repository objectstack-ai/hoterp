import type { JobContext } from '@objectstack/spec/system';

/** The margins of what customers were billed: rule 82 of docs/stages/03/design.md. The costing job calls it when the items are valued. Card 13 of stage 3 owns this file. `until` is when the job stops. */
export const workOutMargins = async (_ctx: JobContext, _until: number): Promise<void> => {};
