const express = require('express');
const router = express.Router();
const serverKeyHolder = require('../services/serverKeyHolder');
const demoService = require('../services/demoService');
const meshSimulator = require('../services/meshSimulatorService');
const bridgeIngestion = require('../services/bridgeIngestionService');
const idempotencyService = require('../services/idempotencyService');
const Account = require('../models/account');
const Transaction = require('../models/transaction');

router.get('/server-key', (req, res) => {
  res.json({
    publicKey: serverKeyHolder.getPublicKeyBase64(),
    algorithm: 'RSA-2048 / OAEP-SHA256',
    hybridScheme: 'RSA-OAEP encrypts an AES-256-GCM session key'
  });
});

router.post('/demo/send', async (req, res) => {
  const { senderVpa, receiverVpa, amount, pin, ttl, startDevice } = req.body;
  try {
    const packet = await demoService.createPacket(senderVpa, receiverVpa, amount, pin, ttl ?? 5);
    meshSimulator.inject(startDevice || 'phone-alice', packet);
    res.json({
      packetId: packet.packetId,
      ciphertextPreview: packet.ciphertext.substring(0, 64) + '...',
      ttl: packet.ttl,
      injectedAt: startDevice || 'phone-alice'
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

router.get('/mesh/state', (req, res) => {
  const devices = meshSimulator.getDevices().map((device) => ({
    deviceId: device.deviceId,
    hasInternet: device.hasInternet,
    packetCount: device.packetCount(),
    packetIds: device.getHeldPackets().map((p) => p.packetId.substring(0, 8))
  }));
  res.json({
    devices,
    idempotencyCacheSize: idempotencyService.size()
  });
});

router.post('/mesh/gossip', (req, res) => {
  const result = meshSimulator.gossipOnce();
  res.json({ transfers: result.transfers, deviceCounts: result.deviceCounts });
});

router.post('/mesh/flush', async (req, res) => {
  const uploads = meshSimulator.collectBridgeUploads();
  const results = await Promise.all(uploads.map(async (upload) => {
    const outcome = await bridgeIngestion.ingest(upload.packet, upload.bridgeNodeId, 5 - upload.packet.ttl);
    return {
      bridgeNode: upload.bridgeNodeId,
      packetId: upload.packet.packetId.substring(0, 8),
      outcome: outcome.outcome,
      reason: outcome.reason || '',
      transactionId: outcome.transactionId ?? -1
    };
  }));

  res.json({ uploadsAttempted: uploads.length, results });
});

router.post('/mesh/reset', (req, res) => {
  meshSimulator.resetMesh();
  bridgeIngestion.clearIdempotency();
  res.json({ status: 'mesh and idempotency cache cleared' });
});

router.post('/bridge/ingest', async (req, res) => {
  const packet = req.body;
  const bridgeNodeId = req.header('X-Bridge-Node-Id') || 'unknown';
  const hopCount = parseInt(req.header('X-Hop-Count') || '0', 10);
  try {
    const result = await bridgeIngestion.ingest(packet, bridgeNodeId, hopCount);
    res.json(result);
  } catch (error) {
    res.status(500).json({ outcome: 'INVALID', packetHash: null, reason: error.message });
  }
});

router.get('/accounts', async (req, res) => {
  const accounts = await Account.find().sort({ vpa: 1 });
  res.json(accounts);
});

router.get('/transactions', async (req, res) => {
  const transactions = await Transaction.find().sort({ _id: -1 }).limit(20);
  res.json(transactions);
});

module.exports = router;
