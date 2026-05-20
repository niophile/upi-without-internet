const mongoose = require('mongoose');

const accountSchema = new mongoose.Schema({
  vpa: { type: String, required: true, unique: true },
  holderName: { type: String, required: true },
  balance: { type: Number, required: true, default: 0 }
});

accountSchema.set('toJSON', {
  transform(doc, ret) {
    ret.id = ret._id;
    ret.balance = Number(ret.balance.toFixed(2));
    delete ret._id;
    delete ret.__v;
  }
});

module.exports = mongoose.model('Account', accountSchema);
