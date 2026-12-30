const express = require('express');
const cors = require('cors');
const env = require('./config/env');
const authRoutes = require('./modules/auth/auth.routes');
const userRoutes = require('./modules/users/user.routes');
const subscriptionRoutes = require('./modules/subscriptions/subscription.routes');
const productRoutes = require('./modules/products/product.routes');
const notificationRoutes = require('./modules/notifications/notification.routes');
const externalSchedulerRoutes = require('./jobs/external-scheduler.routes');
const { errorMiddleware } = require('./middlewares/error.middleware');
const { AppError } = require('./utils/AppError');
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
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/notifications', notificationRoutes);

if (env.schedulerMode === 'external') {
    app.use('/api/v1/internal/jobs', externalSchedulerRoutes);
}

app.use((req, res, next) => {
  return next(new AppError(
    404,
    'RESOURCE_NOT_FOUND',
    'Route not found'
  ));
});

app.use(errorMiddleware);

module.exports = app;
