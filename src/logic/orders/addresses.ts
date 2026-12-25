/**
 * An address as the lines of an envelope, and none for one that is empty.
 *
 * The same as the text `ADDRESS_LINES` of src/posting/addresses.ts, which the hooks of orders still need. test/shared-code.test.ts holds the two together.
 */
interface Address {
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  countryCode?: string;
  formatted?: string;
}
export const addressLines = (address: unknown): string[] => {
  const { street, city, state, postalCode, country, countryCode, formatted } = (address || {}) as Address;
  const town = [city, [state, postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const lines = [street, town, country || countryCode].filter((line): line is string => Boolean(line));
  return lines.length || !formatted ? lines : [formatted];
};
