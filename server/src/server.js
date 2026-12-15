import dotenv from 'dotenv';
import mongoose from 'mongoose';
import app from './app.js';
import connectDB from './config/database.js';
import validateEnv from './config/validateEnv.js';
import { initSocket } from './socket/socketServer.js';

dotenv.config();
validateEnv();

// Safe startup diagnostic: report configuration state only,
// never the key value or any part of it.
if (process.env.RESEND_API_KEY) {
  console.log('Email: Resend API key configured - real delivery enabled.');
} else {
  console.warn(
    'Email: RESEND_API_KEY is not set - running in dev mode (messages logged, not sent).'
  );
}

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();

  const server = app.listen(PORT, () => {
    console.log(`CampusFix server running on port ${PORT}`);
  });

  initSocket(server);

  const shutdown = async (signal) => {
    console.log(`${signal} received. Shutting down gracefully...`);

    server.close(async () => {
      await mongoose.disconnect();
      console.log('MongoDB connection closed. Server stopped.');
      process.exit(0);
    });

    // Force exit if connections do not drain in time.
    setTimeout(() => {
      console.error('Forced shutdown after timeout.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

startServer();
