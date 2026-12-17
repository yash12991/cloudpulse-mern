import mongoose from 'mongoose';

const runbookStepSchema = new mongoose.Schema({
  step: { type: String, required: true, trim: true },
  completed: { type: Boolean, default: false },
});

const incidentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true },
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
    severity: {
      type: String,
      enum: ['P1-Critical', 'P2-High', 'P3-Medium', 'P4-Low'],
      required: true,
    },
    status: {
      type: String,
      enum: ['Open', 'Investigating', 'Resolved'],
      default: 'Open',
    },
    runbookSteps: { type: [runbookStepSchema], default: [] },
    rootCause: { type: String, trim: true, default: '' },
    resolutionNotes: { type: String, trim: true, default: '' },
    resolvedAt: { type: Date, default: null },
    isAutoMonitor: { type: Boolean, default: false },
  },
  { timestamps: true }
);

incidentSchema.index({ user: 1, createdAt: -1 });
incidentSchema.index({ user: 1, service: 1, status: 1 });
incidentSchema.index(
  { service: 1, isAutoMonitor: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isAutoMonitor: true,
      status: { $in: ['Open', 'Investigating'] },
    },
  }
);

export default mongoose.model('Incident', incidentSchema);
