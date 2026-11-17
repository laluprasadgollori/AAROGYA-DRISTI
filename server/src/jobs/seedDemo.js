import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';
import { seedDemoAccounts } from './seedDemoAccounts.js';

try {
  await connectDatabase();
  const summary = await seedDemoAccounts();
  console.info('Development-only demo accounts seeded.', summary);
} catch (error) {
  console.error('Demo seed failed. Check DEMO_ACCOUNTS_ENABLED and MONGO_URI.', error);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
