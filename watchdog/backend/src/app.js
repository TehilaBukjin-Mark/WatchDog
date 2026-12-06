const express = require('express');
const cors = require('cors');
const env = require('./config/env');
const authRoutes = require('./modules/auth/auth.routes');
const userRoutes = require('./modules/users/user.routes');
const subscriptionRoutes = require('./modules/subscriptions/subscription.routes');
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

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/subscriptions', subscriptionRoutes);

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