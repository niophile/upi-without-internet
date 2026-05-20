const crypto = require('node:crypto');

class ServerKeyHolder {
  constructor() {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicExponent: 0x10001,
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
    this.publicKeyDer = publicKey;
    this.privateKeyPem = privateKey;
  }

  getPublicKeyBase64() {
    return this.publicKeyDer.toString('base64');
  }

  getPublicKeyPem() {
    return crypto.createPublicKey({ key: this.publicKeyDer, format: 'der', type: 'spki' }).export({ type: 'spki', format: 'pem' });
  }

  getPrivateKeyPem() {
    return this.privateKeyPem;
  }
}

module.exports = new ServerKeyHolder();
