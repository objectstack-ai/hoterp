/**
 * Source text for a body: `addressLines(address)` answers an address as the lines of an envelope, and none for one that is empty. ⛔ Never copy it by hand.
 */
export const ADDRESS_LINES = `
const addressLines = (address) => {
  const { street, city, state, postalCode, country, countryCode, formatted } = address || {};
  const town = [city, [state, postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const lines = [street, town, country || countryCode].filter(Boolean);
  return lines.length || !formatted ? lines : [formatted];
};
`;
