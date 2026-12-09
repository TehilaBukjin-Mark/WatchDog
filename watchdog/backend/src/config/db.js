const mongoose = require('mongoose');
const env = require('./env');

const connectDatabase = async (mongoUri = env.mongoUri) => {
    if (!mongoUri) {
      throw new Error('MONGO_URI is missing in environment variables');
    }
  
    await mongoose.connect(mongoUri);
    return mongoose.connection;
};

module.exports = {
    connectDatabase,
    connectDB: connectDatabase,
};