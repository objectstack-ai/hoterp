/** Rule 262 of docs/stages/05/design.md: `askForRun(user)` notes that the plan is to be calculated, and answers the run, or null when one waits already. */
export const ASK_FOR_RUN = `
const askForRun = async (user) => {
  const Run = ctx.api.object('erp_planning_run');
  if (await Run.findOne({ where: { slot: 'waiting' }, fields: ['id'] })) return null;
  try {
    return await Run.insert({ slot: 'waiting', status: 'waiting', asked_by: user, asked_at: new Date().toISOString() });
  } catch (error) {
    if (error.code === 'DUPLICATE_RECORD') return null; // somebody else has asked at the same moment
    throw error;
  }
};
`;
