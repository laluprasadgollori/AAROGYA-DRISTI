import { createSchema, registerModel } from './modelUtils.js';

const counterSchema = createSchema(
  {
    _id: { type: String, required: true },
    sequence: { type: Number, required: true, min: 0, default: 0 },
  },
  { versionKey: false },
);

export const Counter = registerModel('Counter', counterSchema);
