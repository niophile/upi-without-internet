const crypto = require('node:crypto');
const serverKeyHolder = require('./serverKeyHolder');
const hybridCrypto = require('./hybridCryptoService');
const Account = require('../models/account');

class DemoService {
  async seedAccounts() {
    const count = await Account.countDocuments();
    if (count === 0) {
      await Account.create([
        { vpa: 'alice@demo', holderName: 'Alice', balance: 5000.0 },
        { vpa: 'bob@demo', holderName: 'Bob', balance: 1000.0 },
        { vpa: 'carol@demo', holderName: 'Carol', balance: 2500.0 },
        { vpa: 'dave@demo', holderName: 'Dave', balance: 500.0 }
      ]);
      console.log('Seeded 4 demo accounts');
    }
  }

  async createPacket(senderVpa, receiverVpa, amount, pin, ttl) {
    if (!senderVpa || !receiverVpa || !pin || !amount) {
      throw new Error('Missing sender, receiver, amount or PIN');
    }

    const instruction = {
      senderVpa,
      receiverVpa,
      amount: Number(amount),
      pinHash: this.sha256Hex(pin),
      nonce: crypto.randomUUID(),
      signedAt: Date.now()
    };

    const ciphertext = hybridCrypto.encrypt(instruction, serverKeyHolder.getPublicKeyPem());

    return {
      packetId: crypto.randomUUID(),
      ttl,
      createdAt: Date.now(),
      ciphertext
    };
  }

  sha256Hex(input) {
    return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
  }
}

module.exports = new DemoService();
