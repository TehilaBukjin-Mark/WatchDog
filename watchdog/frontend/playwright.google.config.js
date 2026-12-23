import { defineConfig, devices } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const dbName = process.env.WATCHDOG_E2E_RUN_DB ??=
    `watchdog_e2e_google_${randomUUID().replace(/-/g, '')}`;

const clientId = 'watchdog-e2e.apps.googleusercontent.com';

export default defineConfig({
    testDir: './tests/e2e',
    testMatch: '**/google-auth.spec.js',
    globalTeardown: './tests/e2e/cleanup.js',

    fullyParallel: false,
    workers: 1,
    retries: 0,
    timeout: 90000,

    expect: {
        timeout: 10000,
    },

    reporter: [
        ['list'],
        ['html', {
            open: 'never',
            outputFolder: 'playwright-report-google',
        }],
    ],

    use: {
        baseURL: 'http://localhost:5175',
        timezoneId: 'Asia/Jerusalem',
        locale: 'en-US',
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure',
        video: 'retain-on-failure',
    },

    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
        },
    ],

    webServer: [
        {
            command: 'node --require ./tests/helpers/google-e2e-preload.cjs src/server.js',
            cwd: '../backend',
            port: 5003,
            reuseExistingServer: false,
            timeout: 60000,
            env: {
                NODE_ENV: 'test',
                PORT: '5003',
                MONGO_URI: `mongodb://127.0.0.1:27017/${dbName}`,
                CLIENT_URL: 'http://localhost:5175',
                JWT_SECRET: 'watchdog_google_e2e_local_test_secret',
                STORAGE_DRIVER: 'local',
                LOCAL_STORAGE_PATH: './uploads/e2e-google',
                SMTP_HOST: '',
                SMTP_USER: '',
                SMTP_PASS: '',
                EMAIL_PROVIDER: 'nodemailer',
                GOOGLE_CLIENT_ID: clientId,
            },
        },
        {
            command: 'node ./node_modules/vite/bin/vite.js --port 5175 --strictPort',
            url: 'http://localhost:5175',
            reuseExistingServer: false,
            timeout: 60000,
            env: {
                VITE_API_BASE_URL: 'http://localhost:5003/api/v1',
                VITE_USE_MOCK_API: 'false',
                VITE_GOOGLE_CLIENT_ID: clientId,
            },
        },
    ],
});