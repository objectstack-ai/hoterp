import { defineSeed, type Seed } from '@objectstack/spec/data';
import { MaterialIssue } from '../../objects/material-issue.object.js';
import { counted } from '../posted-stock.js';
import saved from './saved.json' with { type: 'json' };

const env: Seed['env'] = ['dev'];

/** The two lots of frames that went to the powder coater, as the real actions wrote them: ./company.ts. They carry pieces and no materials, so they have no lines. */
export const sentWork: Seed[] = [defineSeed(MaterialIssue, { env, externalId: 'id', records: counted(saved.erp_material_issue) })];
