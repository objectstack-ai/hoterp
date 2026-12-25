import { defineConfig } from '@playwright/test';
import browser from '../../../playwright.config';

// npx playwright test --config test/trials/outside/playwright.config.ts
export default defineConfig({ ...browser, testDir: '.', testMatch: 'screens.spec.ts' });
