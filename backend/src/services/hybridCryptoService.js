const crypto = require('node:crypto');

const RSA_ENCRYPTED_KEY_BYTES = 256;
const GCM_IV_BYTES = 12;

class HybridCryptoService {
  encrypt(instruction, serverPublicKeyPem) {
    const plaintext = Buffer.from(JSON.stringify(instruction), 'utf8');
    const aesKey = crypto.randomBytes(32);
    const iv = crypto.randomBytes(GCM_IV_BYTES);

    const aesCipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
    const ciphertext = Buffer.concat([aesCipher.update(plaintext), aesCipher.final()]);
    const authTag = aesCipher.getAuthTag();

    const encryptedAesKey = crypto.publicEncrypt(
      {
        key: serverPublicKeyPem,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256'
      },
      aesKey
    );

    const packed = Buffer.concat([encryptedAesKey, iv, ciphertext, authTag]);
    return packed.toString('base64');
  }

  decrypt(base64Ciphertext, serverPrivateKeyPem) {
    const all = Buffer.from(base64Ciphertext, 'base64');
    if (all.length < RSA_ENCRYPTED_KEY_BYTES + GCM_IV_BYTES + 16) {
      throw new Error('Ciphertext too short');
    }

    const encryptedAesKey = all.slice(0, RSA_ENCRYPTED_KEY_BYTES);
    const iv = all.slice(RSA_ENCRYPTED_KEY_BYTES, RSA_ENCRYPTED_KEY_BYTES + GCM_IV_BYTES);
    const ciphertextWithTag = all.slice(RSA_ENCRYPTED_KEY_BYTES + GCM_IV_BYTES);
    const authTag = ciphertextWithTag.slice(ciphertextWithTag.length - 16);
    const ciphertext = ciphertextWithTag.slice(0, ciphertextWithTag.length - 16);

    const aesKey = crypto.privateDecrypt(
      {
        key: serverPrivateKeyPem,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256'
      },
      encryptedAesKey
    );

    const aesDecipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
    aesDecipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([aesDecipher.update(ciphertext), aesDecipher.final()]);

    return JSON.parse(plaintext.toString('utf8'));
  }

  hashCiphertext(base64Ciphertext) {
    return crypto.createHash('sha256').update(base64Ciphertext, 'utf8').digest('hex');
  }
}

module.exports = new HybridCryptoService();
