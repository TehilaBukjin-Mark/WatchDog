import { defineConfig, devices } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const dbName = process.env.WATCHDOG_E2E_RUN_DB ??=
    `watchdog_e2e_${randomUUID().replace(/-/g, '')}`;

export default defineConfig({
    testDir: './tests/e2e',
    testIgnore: '**/google-auth.spec.js',
    globalTeardown: './tests/e2e/cleanup.js',
    fullyParallel: false,
    workers: 1,
    retries: 0,
    timeout: 90000,

    expect: {
        timeout: 10000
    },

    reporter: [
        ['list'],
        ['html', { open: 'never' }]
    ],

    use: {
        baseURL: 'http://localhost:5174',
        timezoneId: 'Asia/Jerusalem',
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure',
        video: 'retain-on-failure'
    },

    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] }
        }
    ],

    webServer: [
        {
            command: 'npm start',
            cwd: '../backend',
            port: 5002,
            reuseExistingServer: false,
            timeout: 60000,
            env: {
                NODE_ENV: 'test',
                PORT: '5002',
                MONGO_URI: `mongodb://127.0.0.1:27017/${dbName}`,
                CLIENT_URL: 'http://localhost:5174',
                JWT_SECRET: 'watchdog_e2e_local_test_secret',
                STORAGE_DRIVER: 'local',
                LOCAL_STORAGE_PATH: './uploads/e2e',
                SMTP_HOST: '',
                SMTP_USER: '',
                SMTP_PASS: '',
                EMAIL_PROVIDER: 'nodemailer',
                GOOGLE_CLIENT_ID: ''
            }
        },
        {
            command: 'node ./node_modules/vite/bin/vite.js --port 5174 --strictPort',
            url: 'http://localhost:5174',
            reuseExistingServer: false,
            timeout: 60000,
            env: {
                VITE_API_BASE_URL: 'http://localhost:5002/api/v1',
                VITE_USE_MOCK_API: 'false',
                VITE_GOOGLE_CLIENT_ID: '',
                VITE_BRANDFETCH_CLIENT_ID: 'test-client-id'
            }
        }
    ]
});
