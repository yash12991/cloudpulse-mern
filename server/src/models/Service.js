import crypto from 'node:crypto';
import mongoose from 'mongoose';

const serviceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 60 },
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
      default: () => `cp_live_${crypto.randomBytes(12).toString('hex')}`,
    },
    lastCheckedAt: { type: Date, default: null },
    lastResponseTimeMs: { type: Number, default: null },
  },
  { timestamps: true }
);

export default mongoose.model('Service', serviceSchema);
