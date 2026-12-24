/**
 * Which day a moment was where the company is. The source text goes in front of a body that needs it, because a body cannot import.
 *
 * `const dayOf = await dayWhereTheCompanyIs();` then `dayOf('2026-12-23T23:30:00Z')` is '2026-12-24' in Berlin. For the day it is now, an
 * action reads a formula field with `today()` instead. In a job that gives the day in UTC, so a job uses `dayOf(new Date())`.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#44366: a body is not told the time zone of its organization, and a formula cannot turn a moment into a day. So this reads
 * the setting the platform itself reads (Company Settings, Language & Region). ⚠ It does not see a time zone that the environment variable
 * OS_LOCALIZATION_TIMEZONE sets.
 */
export const DAYS = `
const dayWhereTheCompanyIs = async () => {
  const organization_id = ctx.user?.organizationId ?? ctx.session?.organizationId;
  const setting = await ctx.api.object('sys_setting').findOne({
    where: { namespace: 'localization', key: 'timezone', scope: 'tenant', ...(organization_id ? { organization_id } : {}) },
  });
  const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: setting?.value || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
  return (moment) => calendar.format(new Date(moment));
};
`;
