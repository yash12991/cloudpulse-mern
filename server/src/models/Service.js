import crypto from 'node:crypto';
import mongoose from 'mongoose';

const serviceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    environment: {
      type: String,
      enum: ['production', 'staging', 'development'],
      default: 'production',
    },
    ownerTeam: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['Operational', 'Degraded', 'Outage'],
      default: 'Operational',
    },
    healthUrl: { type: String, trim: true, default: '' },
    apiKey: {
      type: String,
      unique: true,
      default: () => `cp_live_${crypto.randomBytes(16).toString('hex')}`,
    },
    previousApiKey: { type: String, default: '' },
    lastCheckedAt: { type: Date, default: null },
    lastWebhookAt: { type: Date, default: null },
    lastResponseTimeMs: { type: Number, default: null },
    consecutiveFailures: { type: Number, default: 0 },
    subServices: {
      type: [
        {
          name: { type: String, required: true },
          status: { type: String, default: 'ok' },
          _id: false,
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

serviceSchema.index({ user: 1, name: 1 }, { unique: true });
serviceSchema.index({ healthUrl: 1 });

export default mongoose.model('Service', serviceSchema);
