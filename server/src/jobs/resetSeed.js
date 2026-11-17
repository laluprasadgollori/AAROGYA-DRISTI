import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';
import { resetSyntheticData, seedSyntheticData } from './seedSyntheticData.js';

try {
  await connectDatabase();
  await resetSyntheticData();
  const summary = await seedSyntheticData();
  console.info('Synthetic-only reset and reseed complete.', summary);
} catch (error) {
  console.error('Reset command failed. Check MONGO_URI and ensure MongoDB is reachable.', error);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
