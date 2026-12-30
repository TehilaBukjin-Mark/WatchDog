const app = require('./app');
const env = require('./config/env');
const { connectDB } = require('./config/db');
const { startScheduler } = require('./jobs/scheduler');
const { startFileCleanupJob } = require('./jobs/file-cleanup.job');
const { startExchangeRateJob, runExchangeRateJob } = require('./jobs/exchange-rate.job');

const startServer = async () => {
    try {
        await connectDB(env.mongoUri);
        await runExchangeRateJob();
        startExchangeRateJob();
        if (env.schedulerMode === 'internal') {
            startScheduler();
        }
        startFileCleanupJob();

        app.listen(env.port, () => {
            console.log(`Server running on port ${env.port}`);
        });
    } catch (err) {
        console.error('Failed to start server:', err);
        process.exit(1);
    }
};

startServer();
