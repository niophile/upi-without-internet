const VirtualDevice = require('./virtualDevice');

class MeshSimulatorService {
  constructor() {
    this.devices = new Map();
    this.initDevices();
  }

  initDevices() {
    this.devices.set('phone-alice', new VirtualDevice('phone-alice', false));
    this.devices.set('phone-stranger1', new VirtualDevice('phone-stranger1', false));
    this.devices.set('phone-stranger2', new VirtualDevice('phone-stranger2', false));
    this.devices.set('phone-stranger3', new VirtualDevice('phone-stranger3', false));
    this.devices.set('phone-bridge', new VirtualDevice('phone-bridge', true));
  }

  getDevices() {
    return Array.from(this.devices.values());
  }

  inject(senderDeviceId, packet) {
    const sender = this.devices.get(senderDeviceId);
    if (!sender) {
      throw new Error(`Unknown device: ${senderDeviceId}`);
    }
    sender.hold(packet);
  }

  gossipOnce() {
    let transfers = 0;
    const snapshot = new Map();
    const deviceList = this.getDevices();

    for (const device of deviceList) {
      snapshot.set(device.deviceId, device.getHeldPackets().slice());
    }

    for (const src of deviceList) {
      const packets = snapshot.get(src.deviceId);
      for (const pkt of packets) {
        if (pkt.ttl <= 0) continue;
        for (const dst of deviceList) {
          if (dst.deviceId === src.deviceId) continue;
          if (dst.holds(pkt.packetId)) continue;
          const copy = {
            packetId: pkt.packetId,
            ttl: pkt.ttl - 1,
            createdAt: pkt.createdAt,
            ciphertext: pkt.ciphertext
          };
          dst.hold(copy);
          transfers += 1;
        }
      }
    }

    return { transfers, deviceCounts: this.snapshotMap() };
  }

  snapshotMap() {
    const map = {};
    for (const device of this.getDevices()) {
      map[device.deviceId] = device.packetCount();
    }
    return map;
  }

  collectBridgeUploads() {
    const uploads = [];
    for (const device of this.getDevices()) {
      if (!device.hasInternet) continue;
      for (const packet of device.getHeldPackets()) {
        uploads.push({ bridgeNodeId: device.deviceId, packet });
      }
    }
    return uploads;
  }

  resetMesh() {
    for (const device of this.getDevices()) {
      device.clear();
    }
  }
}

module.exports = new MeshSimulatorService();
