const mongoose = require('mongoose');
const Account = require('../models/account');
const Transaction = require('../models/transaction');

class SettlementService {
  async settle(instruction, packetHash, bridgeNodeId, hopCount) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        const sender = await Account.findOne({ vpa: instruction.senderVpa }).session(session);
        const receiver = await Account.findOne({ vpa: instruction.receiverVpa }).session(session);

        if (!sender) {
          throw new Error(`Unknown sender VPA: ${instruction.senderVpa}`);
        }
        if (!receiver) {
          throw new Error(`Unknown receiver VPA: ${instruction.receiverVpa}`);
        }

        const amount = Number(instruction.amount);
        if (!(amount > 0)) {
          throw new Error('Amount must be positive');
        }

        if (sender.balance < amount) {
          result = await this.recordRejected(instruction, packetHash, bridgeNodeId, hopCount, session);
          return;
        }

        sender.balance = Number((sender.balance - amount).toFixed(2));
        receiver.balance = Number((receiver.balance + amount).toFixed(2));
        await sender.save({ session });
        await receiver.save({ session });

        const tx = new Transaction({
          packetHash,
          senderVpa: instruction.senderVpa,
          receiverVpa: instruction.receiverVpa,
          amount,
          signedAt: new Date(instruction.signedAt),
          settledAt: new Date(),
          bridgeNodeId,
          hopCount,
          status: 'SETTLED'
        });
        result = await tx.save({ session });
      });
      return result;
    } finally {
      session.endSession();
    }
  }

  async recordRejected(instruction, packetHash, bridgeNodeId, hopCount, session) {
    const tx = new Transaction({
      packetHash,
      senderVpa: instruction.senderVpa,
      receiverVpa: instruction.receiverVpa,
      amount: Number(instruction.amount),
      signedAt: new Date(instruction.signedAt),
      settledAt: new Date(),
      bridgeNodeId,
      hopCount,
      status: 'REJECTED'
    });
    return tx.save({ session });
  }
}

module.exports = new SettlementService();
