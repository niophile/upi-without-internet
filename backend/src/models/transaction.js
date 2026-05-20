const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  packetHash: { type: String, required: true, unique: true, index: true },
  senderVpa: { type: String, required: true },
  receiverVpa: { type: String, required: true },
  amount: { type: Number, required: true },
  signedAt: { type: Date, required: true },
  settledAt: { type: Date, required: true },
  bridgeNodeId: { type: String, required: true },
  hopCount: { type: Number, required: true },
  status: { type: String, required: true, enum: ['SETTLED', 'REJECTED'] }
});

transactionSchema.set('toJSON', {
  transform(doc, ret) {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
  }
});

module.exports = mongoose.model('Transaction', transactionSchema);
