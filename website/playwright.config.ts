import { defineConfig } from '@playwright/test'
export default defineConfig({ testDir: './tests', timeout: 30000, workers: 1, use: { baseURL: process.env.SITE_TEST_URL || 'http://127.0.0.1:5187', channel: 'chrome', trace: 'retain-on-failure' }, reporter: 'list' })
