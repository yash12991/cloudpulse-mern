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
  },
  { timestamps: true }
);

export default mongoose.model('Incident', incidentSchema);
