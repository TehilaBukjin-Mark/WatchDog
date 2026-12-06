const express = require('express');
const cors = require('cors');
const env = require('./config/env');
const { errorMiddleware } = require('./middlewares/error.middleware');

const app = express();

app.use(cors({ origin: env.clientUrl, credentials: true }));
app.use(express.json());

app.get('/api/v1/health', (req, res) => {
res.status(200).json({
success: true,
data: { status: 'ok', apiVersion: 'v1' },
meta: {},
});
});

// Routes של המודולים יחוברו כאן בהמשך:
// /api/v1/auth, /api/v1/subscriptions, /api/v1/products, /api/v1/notifications

app.use((req, res) => {
res.status(404).json({
success: false,
error: {
code: 'RESOURCE_NOT_FOUND',
message: 'הנתיב המבוקש לא נמצא',
details: [],
},
});
});

app.use(errorMiddleware);

module.exports = app;