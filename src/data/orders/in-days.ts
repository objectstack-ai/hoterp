import { cel } from '@objectstack/spec';

export const inDays = (days: number) => cel`daysFromNow(${days})`;
