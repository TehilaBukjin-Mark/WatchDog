import { createRequire } from 'node:module';

const require = createRequire(
    new URL('../../../backend/package.json', import.meta.url)
);

const mongoose = require('mongoose');

export default async function cleanup() {
    const dbName = process.env.WATCHDOG_E2E_RUN_DB;

    if (!/^watchdog_e2e_(?:google_)?[0-9a-f]{32}$/.test(dbName || '')) {
        throw new Error('Unsafe test database name. Cleanup refused.');
    }

    try {
        await mongoose.connect(
            `mongodb://127.0.0.1:27017/${dbName}`,
            { serverSelectionTimeoutMS: 5000 }
        );

        await mongoose.connection.dropDatabase();
        console.log(`Cleaned test database: ${dbName}`);
    } finally {
        await mongoose.disconnect();
    }
}
