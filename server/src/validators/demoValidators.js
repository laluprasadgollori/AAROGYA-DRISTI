import { z } from 'zod';
import { demoSimulationKeys, demoStepKeys } from '../models/DemoConfiguration.js';

export const demoModeSchema = z.object({ enabled: z.boolean() }).strict();
export const demoStepSchema = z
  .object({
    completed: z.boolean(),
  })
  .strict();
export const demoStepParamsSchema = z.object({ step: z.enum(demoStepKeys) }).strict();
export const demoSimulationSchema = z.object({ scenario: z.enum(demoSimulationKeys) }).strict();
