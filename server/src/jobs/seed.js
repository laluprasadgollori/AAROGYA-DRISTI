import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';
import { seedSyntheticData } from './seedSyntheticData.js';

try {
  await connectDatabase();
  const summary = await seedSyntheticData();
  console.info('Synthetic seed complete.', summary);
} catch (error) {
  console.error('Seed command failed. Check MONGO_URI and ensure MongoDB is reachable.', error);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
