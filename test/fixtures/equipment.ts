/** The machines and parts of docs/stages/06-equipment/examples.md. FILTER and BELT come to the items of the stock company, and OIL is one of them. */
export const MACHINES = {
  SAW: { name: 'Panel Saw' },
  VAN: { name: 'Delivery Van' },
  LIFT: { name: 'Forklift' },
} as const;
export const PARTS = {
  FILTER: { name: 'Filter', base_unit: 'H87', decimals: 0 },
  BELT: { name: 'Belt', base_unit: 'H87', decimals: 0 },
} as const;
/** The people of the examples, and what each of them is. Dana maintains every machine, and Marcus keeps MAIN. */
export const PEOPLE = { Dana: 'maintenanceManager', Priya: 'technician', Marcus: 'clerk' } as const;
export type Person = keyof typeof PEOPLE;
