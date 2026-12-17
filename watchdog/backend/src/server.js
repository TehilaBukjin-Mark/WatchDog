const app = require('./app');
const env = require('./config/env');
const { connectDB } = require('./config/db');
const { startScheduler } = require('./jobs/scheduler');
const { startFileCleanupJob } = require('./jobs/file-cleanup.job');

const startServer = async () => {
    try {
        await connectDB(env.mongoUri);
        startScheduler();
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
