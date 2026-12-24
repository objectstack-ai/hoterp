import app from '../../objectstack.config';

/**
 * The app without the demo company, for `bootStack`: it loads the seeds of the development server too, and a test counts only what it
 * has entered itself. The built app on PostgreSQL (`startApp`) has no demo company.
 */
const { data: _demoCompany, ...config } = app;
export default config;
