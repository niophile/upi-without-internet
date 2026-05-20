# UPI Offline Mesh — MERN Demo

A full-stack MERN application that demonstrates **offline UPI payments routed through a Bluetooth-style mesh network**. You're in a basement with zero connectivity. You send your friend ₹500. Your phone encrypts the payment, broadcasts it to nearby phones, and the packet hops device-to-device until *some* phone walks outside, gets 4G, and silently uploads it to this backend. The backend decrypts, deduplicates, and settles.

Built with **MongoDB, Express, React, and Node.js** — a completely independent MERN stack with zero Java or Spring Boot dependencies.

---

## Table of Contents

1. [What this demo proves](#what-this-demo-proves)
2. [Quick start](#quick-start)
3. [The demo flow (step by step)](#the-demo-flow-step-by-step)
4. [Architecture](#architecture)
5. [The three hard problems and how they're solved](#the-three-hard-problems-and-how-theyre-solved)
6. [API reference](#api-reference)
7. [Project structure](#project-structure)
8. [What's NOT real (and what would change for production)](#whats-not-real-and-what-would-change-for-production)
9. [Honest limitations](#honest-limitations)

---

## What this demo proves

The system shows three things working end to end:

1. **A payment can travel from sender to backend through untrusted intermediaries** without any of them being able to read or tamper with it. (Hybrid RSA + AES-GCM encryption.)
2. **Even if the same payment reaches the backend simultaneously through multiple bridge nodes, it settles exactly once.** (Idempotency via atomic compare-and-set on the ciphertext hash.)
3. **A tampered or replayed packet is rejected** before it touches the ledger.

You'll see all three in the React dashboard.

---

## Quick start

### Prerequisites

- **Node.js 16 or newer** ([download here](https://nodejs.org/))
- **npm** (comes with Node.js)
- **Optional:** MongoDB instance (the backend runs against in-memory MongoDB by default)

### Installation & Run

1. **Install dependencies:**
   ```bash
   cd backend && npm install
   cd ../frontend && npm install
   ```

2. **Start the backend** (port 4000):
   ```bash
   cd backend
   npm start
   ```

3. **In another terminal, start the frontend** (port 5173):
   ```bash
   cd frontend
   npm run dev
   ```

4. **Open the dashboard:**
   - **http://localhost:5173** (development with hot reload)
   - Or **http://localhost:4000** (production after building frontend)

### Environment (optional)

Create `backend/.env` to connect to a real MongoDB:
```env
MONGODB_URI=mongodb://user:password@host:27017/upi_mesh
```

If omitted, the backend will use an in-memory MongoDB instance.

---

## The demo flow (step by step)

The React dashboard has four buttons that walk through the full pipeline:

### Step 1 — Compose a payment

Choose sender, receiver, amount, PIN. Click **"📤 Inject into Mesh"**.

**What actually happens on the backend:**
- The server pretends to be the sender's phone.
- It builds a `PaymentInstruction` with a unique nonce and current timestamp.
- It encrypts that with the server's RSA public key (using hybrid encryption).
- It wraps the ciphertext in a `MeshPacket` with a TTL of 5.
- It hands the packet to `phone-alice`, a simulated offline device.

You'll see `phone-alice` now holds 1 packet in the Mesh Devices panel.

### Step 2 — Run gossip rounds

Click **"🔄 Run Gossip Round"** (or multiple times).

Each round, every device that holds a packet broadcasts it to every other device within simulated Bluetooth range. TTL decrements per hop.

After 1 round: every device holds the packet. After 2 rounds: TTL is lower.

In the real system this would happen organically as people walk past each other.

### Step 3 — Bridge node walks outside

Click **"📡 Bridges Upload to Backend"**.

`phone-bridge` is the only device with internet. The dashboard simulates that phone walking outside and getting 4G. It POSTs every packet to `/api/bridge/ingest`.

The backend pipeline runs:
1. Hash the ciphertext (`SHA-256`).
2. Try to claim the hash in the idempotency cache (atomic, like Redis `SETNX`).
3. If claimed: decrypt with the server's RSA private key.
4. Verify freshness (signedAt within 24 hours).
5. Run the debit/credit in a MongoDB transaction.

Watch the **Account Balances** table — money has moved. Watch the **Transaction Ledger** — a new row appears.

### Step 4 — Demonstrate idempotency

Reset the mesh. Inject a single packet. Run gossip 2–3 times. Now all 5 devices hold the same packet.

Click **"📡 Bridges Upload"** again. The backend receives the same ciphertext from `phone-bridge`, but:
- Idempotency cache rejects it (packet already seen).
- Transaction ledger shows `DUPLICATE_DROPPED`.
- Sender is NOT double-debited.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│                    SENDER PHONE (offline)                            │
│ PaymentInstruction { sender, receiver, amount, pinHash, nonce, time }│
│              │                                                       │
│              ▼ encrypt with server's RSA public key                  │
│ MeshPacket { packetId, ttl, createdAt, ciphertext }                  │
└──────────────────────────────┬───────────────────────────────────────┘
                               │ Bluetooth gossip
                               ▼
        ┌──────────┐  hop   ┌──────────┐  hop   ┌──────────┐
        │stranger1 │ ─────▶ │stranger2 │ ─────▶ │ bridge   │ ◀── walks outside
        └──────────┘        └──────────┘        └────┬─────┘     gets 4G
                                                     │
                                                     ▼ HTTPS POST
┌──────────────────────────────────────────────────────────────────────┐
│                    EXPRESS BACKEND (Node.js)                         │
│                                                                      │
│ /api/bridge/ingest                                                   │
│      │                                                               │
│      ▼                                                               │
│ [1] hash ciphertext (SHA-256)                                        │
│      │                                                               │
│      ▼                                                               │
│ [2] IdempotencyService.claim(hash)  ◀── atomic Map (≈ Redis SETNX)  │
│      │       Duplicates rejected here, before any work.             │
│      ▼                                                               │
│ [3] HybridCryptoService.decrypt(ciphertext)                          │
│      │  (RSA-OAEP unwraps AES key, AES-GCM decrypts + verifies)     │
│      ▼                                                               │
│ [4] Freshness check: signedAt within last 24h                        │
│      │                                                               │
│      ▼                                                               │
│ [5] SettlementService.settle()                                       │
│      MongoDB transaction: debit sender, credit receiver, write ledge │
└──────────────────────────────────────────────────────────────────────┘
     │
     ▼ Mongoose
┌──────────────────────────────────────────────────────────────────────┐
│                   MongoDB (or in-memory instance)                    │
│ ├── Accounts collection    (VPA → balance)                           │
│ └── Transactions collection (immutable ledger)                       │
└──────────────────────────────────────────────────────────────────────┘
```

---

## The three hard problems and how they're solved

### Problem 1: Untrusted intermediates

A random stranger's phone is carrying your transaction. How do you stop them from reading the amount or changing it?

**Solution: Hybrid encryption (RSA-OAEP + AES-GCM).**

The sender encrypts the payload with the server's public key. Only the server holds the private key, so intermediates see opaque ciphertext.

RSA can only encrypt ~245 bytes for a 2048-bit key, but the JSON payload can exceed that. So we use the standard hybrid pattern:

1. Generate a fresh AES-256 key for *this packet*.
2. Encrypt the JSON with **AES-256-GCM** (fast + authenticated).
3. Encrypt just the AES key with **RSA-OAEP**.
4. Concatenate: `[256 bytes RSA-encrypted AES key][12 bytes IV][AES ciphertext + 16-byte tag]`.

**Why GCM?** It's authenticated encryption. If an intermediate flips one bit anywhere in the ciphertext, decryption throws an exception — the GCM tag won't verify. The server cannot be tricked into processing tampered data.

This is the same scheme TLS uses. See `backend/src/services/hybridCryptoService.js`.

### Problem 2: The duplicate-storm

Three bridge nodes hold the same packet. They all walk outside at the same instant and POST to `/api/bridge/ingest` within milliseconds. If you naively process all three, the sender is debited ₹1500 instead of ₹500.

**Solution: Atomic compare-and-set on the ciphertext hash.**

The very first thing the server does on receiving a packet is compute `SHA-256(ciphertext)` and try to "claim" that hash:

```javascript
// backend/src/services/idempotencyService.js
claim(packetHash) {
  if (this.seen.has(packetHash)) {
    return false;
  }
  this.seen.set(packetHash, Date.now());
  return true;
}
```

This is atomic within a single Node process. Only one request wins; the rest are short-circuited as `DUPLICATE_DROPPED`.

**Why hash the ciphertext, not the packetId or plaintext?**
- `packetId` can be rewritten by a malicious intermediate. Bad key.
- The plaintext requires decryption first. We want to dedupe *before* spending CPU on RSA.
- The ciphertext is authenticated by GCM, so any tampering is detectable. Two legitimate deliveries of the same payment have byte-identical ciphertexts.

In production this `Map` becomes Redis: `SET key NX EX 86400`. Same semantics, distributed.

There's also a defense-in-depth fallback: `transactions.packetHash` has a unique index in MongoDB. If the cache layer fails and two settlements somehow try to write the same hash, MongoDB rejects the second one.

### Problem 3: Replay attacks

An attacker who captured a ciphertext weeks ago could replay it whenever convenient.

**Solution: Two layers.**

1. **Inside the encrypted payload**, the sender includes `signedAt` (epoch millis). The server rejects any packet older than 24 hours. The attacker can't change `signedAt` without breaking the GCM tag.
2. **Inside the encrypted payload**, the sender includes a **nonce** (UUID). Even if Alice legitimately sends Bob ₹100 twice, the nonces differ → ciphertexts differ → both settle. But a *replay* of one specific signed packet is byte-identical, so the idempotency cache catches it.

See `backend/src/services/bridgeIngestionService.js` for the freshness check.

---

## API reference

### Server key

```
GET /api/server-key
```

Returns the server's RSA-2048 public key in base64.

### Demo endpoints

```
POST /api/demo/send
```

Simulates a sender phone creating a payment and injecting into the mesh.

```
GET /api/mesh/state
POST /api/mesh/gossip
POST /api/mesh/flush
POST /api/mesh/reset
```

Mesh simulation endpoints.

### Production endpoint

```
POST /api/bridge/ingest
X-Bridge-Node-Id: phone-bridge
X-Hop-Count: 2
```

Real bridge nodes POST encrypted packets here.

### Ledger queries

```
GET /api/accounts
GET /api/transactions
```

List accounts and last 20 transactions.

---

## Project structure

```
upi-offline-mesh/
├── README.md                          This file
├── backend/                           Express + MongoDB backend
│   ├── package.json
│   ├── server.js                      Express app, routes, DB connection
│   ├── .env.example                   Optional MongoDB URI
│   └── src/
│       ├── routes/api.js              All endpoint handlers
│       ├── services/
│       │   ├── serverKeyHolder.js     RSA keypair generation
│       │   ├── hybridCryptoService.js RSA-OAEP + AES-GCM crypto
│       │   ├── demoService.js         Packet creation & account seeding
│       │   ├── meshSimulatorService.js Virtual device simulator
│       │   ├── bridgeIngestionService.js Core payment ingestion pipeline
│       │   ├── settlementService.js   Debit/credit transaction logic
│       │   ├── idempotencyService.js  Duplicate detection cache
│       │   └── virtualDevice.js       Simulated phone
│       └── models/
│           ├── account.js             Mongoose Account schema
│           └── transaction.js         Mongoose Transaction schema
│
└── frontend/                          React + Vite frontend
    ├── package.json
    ├── vite.config.js
    ├── index.html
    └── src/
        ├── main.jsx                   React entry point
        ├── App.jsx                    Dashboard component
        └── index.css                  Styling
```

---

## What's NOT real (and what would change for production)

| Component | Demo | Production |
|---|---|---|
| **Database** | In-memory MongoDB | Real MongoDB cluster with replication |
| **Idempotency** | In-memory `Map` in Node | Redis cluster with TTL |
| **Mesh** | Virtual devices in memory | Real Android phones with BLE |
| **Key management** | Ephemeral RSA keypair | Keys in HSM (AWS KMS, etc.) |
| **Scaling** | Single backend instance | Load-balanced backend, Redis, proper DB |
| **Monitoring** | None | Distributed tracing, metrics, alerts |
| **Frontend** | React dev build | Optimized production build, CDN |

---

## Honest limitations

- **Nonce-based replay protection assumes time-series freshness.** If a system is completely offline for > 24 hours, it can still replay old packets. Use sequential message counters for more robustness.
- **The Bluetooth mesh is simulated.** Real BLE range, power, interference, and node churn add significant complexity.
- **No authentication of the bridge node.** A real system would require certificate pinning or similar.
- **No fee mechanism.** Real UPI systems charge tiny fees; settlement logic would need to reserve and handle fees separately.
- **No receiver verification offline.** A receiver can't verify the sender has funds until the packet reaches the backend.

---

## License

MIT
