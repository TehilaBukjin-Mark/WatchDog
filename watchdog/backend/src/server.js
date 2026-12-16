const app = require('./app');
const env = require('./config/env');
const { connectDB } = require('./config/db');
const { startScheduler } = require('./jobs/scheduler');

const startServer = async () => {
    try {
        await connectDB(env.mongoUri);
        startScheduler();

        app.listen(env.port, () => {
            console.log(`Server running on port ${env.port}`);
        });
    } catch (err) {
        console.error('Failed to start server:', err);
        process.exit(1);
    }
};

startServer();