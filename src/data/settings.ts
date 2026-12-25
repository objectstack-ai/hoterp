import { defineSeed, type Seed } from '@objectstack/spec/data';
import { Settings } from '../objects/settings.object.js';

/** The one row of the settings, on every installation and not only in the demo company. One that exists stays as it is. */
export const settings: Seed[] = [defineSeed(Settings, { externalId: 'key', mode: 'ignore', records: [{ key: 'settings' }] })];
