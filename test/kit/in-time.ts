/**
 * How long something may take on the machine that runs this test. The limits in the tests are those of the designs, for a machine of the size they name, and that is
 * where an acceptance measures them (`acceptance.md` of each stage). The machines of CI are not all alike: the same test takes there up to half as long again. So CI
 * finds what has become clearly slower, and does not fail for the machine it was given.
 */
export const onThisMachine = (milliseconds: number) => (process.env.CI === 'true' ? milliseconds * 1.5 : milliseconds);
