import hoterp from '../../objectstack.config';
import { withScripts } from './scripts';

/** The app, for a test that builds or boots a configuration of its own around it. ⛔ Such a test never takes `objectstack.config.ts` itself: see scripts.ts. */
export default withScripts(hoterp);
