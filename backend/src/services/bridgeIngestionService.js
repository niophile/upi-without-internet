const hybridCrypto = require('./hybridCryptoService');
const serverKeyHolder = require('./serverKeyHolder');
const idempotencyService = require('./idempotencyService');
const settlementService = require('./settlementService');

class BridgeIngestionService {
  async ingest(packet, bridgeNodeId, hopCount) {
    const packetHash = hybridCrypto.hashCiphertext(packet.ciphertext);

    if (!idempotencyService.claim(packetHash)) {
      return { outcome: 'DUPLICATE_DROPPED', packetHash, reason: null, transactionId: null };
    }

    let instruction;
    try {
      instruction = hybridCrypto.decrypt(packet.ciphertext, serverKeyHolder.getPrivateKeyPem());
    } catch (error) {
      return { outcome: 'INVALID', packetHash, reason: 'decryption_failed', transactionId: null };
    }

    const ageSeconds = Math.floor((Date.now() - instruction.signedAt) / 1000);
    const maxAgeSeconds = Number(process.env.UPI_MESH_PACKET_MAX_AGE_SECONDS ?? 86400);
    if (ageSeconds > maxAgeSeconds) {
      return { outcome: 'INVALID', packetHash, reason: 'stale_packet', transactionId: null };
    }
    if (ageSeconds < -300) {
      return { outcome: 'INVALID', packetHash, reason: 'future_dated', transactionId: null };
    }

    const tx = await settlementService.settle(instruction, packetHash, bridgeNodeId, hopCount);
    return { outcome: tx.status, packetHash, reason: null, transactionId: tx.id };
  }

  clearIdempotency() {
    idempotencyService.clear();
  }
}

module.exports = new BridgeIngestionService();
