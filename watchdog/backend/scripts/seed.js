
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const env = require('../src/config/env');
const { connectDatabase } = require('../src/config/db');

const User = require('../src/models/user.model');
const Product = require('../src/models/product.model');
const Notification = require('../src/models/notification.model');

const databaseName =
  process.env.SEED_DATABASE_NAME || 'watchdog_seed';

const SEED_DATABASE_URI =
  `mongodb://localhost:27017/${databaseName}`;

const SEED_EMAIL = 'demo@example.com';

const seed = async () => {
  try {
    if (env.nodeEnv !== 'development') {
      throw new Error('Seed is allowed only in development');
    }

    if (!/^watchdog_seed(?:_test_[a-zA-Z0-9-]+)?$/.test(databaseName)) {
      throw new Error('Invalid seed database name');
    }

    await connectDatabase(SEED_DATABASE_URI);

    await Promise.all([
      User.init(),
      Product.init(),
      Notification.init(),
    ]);

    let user = await User.findOne({ email: SEED_EMAIL });

    if (!user) {
      user = await User.create({
        name: 'Demo User',
        email: SEED_EMAIL,
        passwordHash: await bcrypt.hash('DemoPassword123!', 12),
        emailNotificationsEnabled: false,
      });
    }

    const now = new Date();

    const daysFromNow = (days) =>
      new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    const products = [
      {
        name: 'Demo Laptop',
        purchaseDate: daysFromNow(-350),
        warrantyEndDate: daysFromNow(15),
        storeName: 'Demo Electronics',
        notes: 'Sample laptop warranty',
        documents: [],
      },
      {
        name: 'Demo Headphones',
        purchaseDate: daysFromNow(-400),
        warrantyEndDate: daysFromNow(-35),
        storeName: 'Demo Audio Store',
        notes: 'Sample expired warranty',
        documents: [],
      },
    ];

    for (const productData of products) {
      let product = await Product.findOne({
        userId: user._id,
        name: productData.name,
      });

      if (!product) {
        product = await Product.create({
          ...productData,
          userId: user._id,
        });
      }

      const dedupKey = `seed:warranty:${product._id}`;

      const existingNotification = await Notification.findOne({
        dedupKey,
      });

      if (!existingNotification) {
        await Notification.create({
          userId: user._id,
          type: 'WarrantyExpiring',
          title: `Demo warranty: ${product.name}`,
          message: `Sample warranty notification for ${product.name}`,
          relatedEntityId: product._id,
          relatedEntityType: 'Product',
          dedupKey,
          emailSent: false,
        });
      }
    }

    console.log('Seed completed successfully');
  } catch (error) {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

seed();
