import mongoose from 'mongoose';

export function createSchema(definition, options = {}) {
  const schema = new mongoose.Schema(definition, {
    timestamps: true,
    strict: 'throw',
    ...options,
  });

  schema.set('toJSON', {
    transform(_document, result) {
      delete result.__v;
      return result;
    },
  });

  return schema;
}

export function registerModel(name, schema) {
  return mongoose.models[name] || mongoose.model(name, schema);
}

export function addAppendOnlyGuards(schema) {
  const blockedOperations = [
    'updateOne',
    'updateMany',
    'findOneAndUpdate',
    'findOneAndReplace',
    'replaceOne',
    'deleteOne',
    'deleteMany',
    'findOneAndDelete',
    'findOneAndRemove',
    'bulkWrite',
  ];
  const rejectMutation = function rejectMutation() {
    throw new Error('This record is append-only. Create a new record instead.');
  };

  schema.pre('save', function rejectExistingDocumentSave() {
    if (!this.isNew) rejectMutation();
  });

  for (const operation of blockedOperations) {
    schema.pre(operation, rejectMutation);
  }

  schema.pre('deleteOne', { document: true, query: false }, rejectMutation);

  return schema;
}
