import { useEffect, useState, useCallback } from 'react';

const initialForm = {
  senderVpa: 'alice@demo',
  receiverVpa: 'bob@demo',
  amount: 500,
  pin: '1234',
  startDevice: 'phone-alice'
};

function App() {
  const [devices, setDevices] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [cacheSize, setCacheSize] = useState(0);
  const [logs, setLogs] = useState([]);
  const [form, setForm] = useState(initialForm);

  const log = useCallback((message) => {
    setLogs((current) => [`[${new Date().toLocaleTimeString()}] ${message}`, ...current].slice(0, 50));
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [meshRes, accountsRes, txRes] = await Promise.all([
        fetch('/api/mesh/state').then((r) => r.json()),
        fetch('/api/accounts').then((r) => r.json()),
        fetch('/api/transactions').then((r) => r.json())
      ]);
      setDevices(meshRes.devices);
      setAccounts(accountsRes);
      setTransactions(txRes);
      setCacheSize(meshRes.idempotencyCacheSize ?? 0);
    } catch (error) {
      log(`Unable to refresh: ${error.message}`);
    }
  }, [log]);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 3000);
    return () => clearInterval(interval);
  }, [refresh]);

  const sendPacket = async () => {
    try {
      const response = await fetch('/api/demo/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderVpa: form.senderVpa,
          receiverVpa: form.receiverVpa,
          amount: Number(form.amount),
          pin: form.pin,
          ttl: 5,
          startDevice: form.startDevice
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to send');
      log(`📤 Packet ${data.packetId.substring(0, 8)} encrypted & injected at ${data.injectedAt} (TTL ${data.ttl})`);
      log(`   ciphertext (truncated): ${data.ciphertextPreview}`);
      refresh();
    } catch (error) {
      log(`Send error: ${error.message}`);
    }
  };

  const gossip = async () => {
    try {
      const res = await fetch('/api/mesh/gossip', { method: 'POST' }).then((r) => r.json());
      log(`🔄 Gossip: ${res.transfers} transfer(s) — ${JSON.stringify(res.deviceCounts)}`);
      refresh();
    } catch (error) {
      log(`Gossip error: ${error.message}`);
    }
  };

  const flushBridges = async () => {
    try {
      const res = await fetch('/api/mesh/flush', { method: 'POST' }).then((r) => r.json());
      log(`📡 ${res.uploadsAttempted} bridge upload(s):`);
      res.results.forEach((result) => {
        log(`   ${result.bridgeNode} packet ${result.packetId} → ${result.outcome}${result.reason ? ` (${result.reason})` : ''}`);
      });
      refresh();
    } catch (error) {
      log(`Flush error: ${error.message}`);
    }
  };

  const resetMesh = async () => {
    try {
      await fetch('/api/mesh/reset', { method: 'POST' });
      log('🗑 mesh + idempotency cache cleared');
      refresh();
    } catch (error) {
      log(`Reset error: ${error.message}`);
    }
  };

  return (
    <div className="container">
      <h1>📡 UPI Offline Mesh — Live Demo</h1>
      <p className="small">
        Send money in a basement with zero internet. Encrypted packets gossip from phone to phone
        until one with 4G reaches the backend.
      </p>

      <div className="controls">
        <h3 style={{ marginTop: 0 }}>🎬 Demo Flow</h3>
        <div>
          <span className="step-num">1</span>
          <strong>Compose payment</strong> (simulates sender phone)
          <br />
          <select value={form.senderVpa} onChange={(e) => setForm({ ...form, senderVpa: e.target.value })}>
            <option>alice@demo</option>
            <option>bob@demo</option>
            <option>carol@demo</option>
          </select>
          →
          <select value={form.receiverVpa} onChange={(e) => setForm({ ...form, receiverVpa: e.target.value })}>
            <option>bob@demo</option>
            <option>carol@demo</option>
            <option>alice@demo</option>
            <option>dave@demo</option>
          </select>
          ₹
          <input
            type="number"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            style={{ width: 100 }}
          />
          PIN
          <input
            type="text"
            value={form.pin}
            onChange={(e) => setForm({ ...form, pin: e.target.value })}
            style={{ width: 80 }}
            maxLength={4}
          />
          <button onClick={sendPacket}>📤 Inject into Mesh</button>
        </div>

        <div style={{ marginTop: 16 }}>
          <span className="step-num">2</span>
          <strong>Gossip</strong> — packets hop device-to-device
          <button className="secondary" onClick={gossip}>🔄 Run Gossip Round</button>
        </div>

        <div style={{ marginTop: 16 }}>
          <span className="step-num">3</span>
          <strong>Bridge node walks outside, hits 4G</strong>
          <button className="secondary" onClick={flushBridges}>📡 Bridges Upload to Backend</button>
          <span className="small">(parallel — exercises idempotency)</span>
        </div>

        <div style={{ marginTop: 16 }}>
          <button className="danger" onClick={resetMesh}>🗑 Reset Mesh + Cache</button>
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2>📱 Mesh Devices</h2>
          <div id="devices">
            {devices.map((d) => (
              <div key={d.deviceId} className={`device ${d.hasInternet ? 'bridge' : 'offline'}`}>
                <strong>{d.deviceId}</strong>
                <span className={`badge ${d.hasInternet ? 'badge-online' : 'badge-offline'}`}>
                  {d.hasInternet ? '🌐 4G' : '🚫 OFFLINE'}
                </span>
                <span className="small">holding {d.packetCount} packet(s)</span>
                <div>{d.packetIds.map((id) => (<span key={id} className="packet-id">{id}</span>))}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h2>🏦 Account Balances</h2>
          <table id="accounts-table">
            <thead>
              <tr><th>VPA</th><th>Holder</th><th>Balance</th></tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.vpa}>
                  <td>{a.vpa}</td>
                  <td>{a.holderName}</td>
                  <td className="balance">₹{Number(a.balance).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small">Idempotency cache size: {cacheSize}</p>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>📜 Transaction Ledger</h2>
        <table id="tx-table">
          <thead>
            <tr>
              <th>ID</th><th>From</th><th>To</th><th>Amount</th><th>Status</th><th>Bridge</th><th>Hops</th><th>Settled</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((t) => (
              <tr key={t.id}>
                <td>{t.id}</td>
                <td>{t.senderVpa}</td>
                <td>{t.receiverVpa}</td>
                <td className="balance">₹{Number(t.amount).toFixed(2)}</td>
                <td className={`status-${t.status}`}>{t.status}</td>
                <td>{t.bridgeNodeId}</td>
                <td>{t.hopCount}</td>
                <td className="small">{new Date(t.settledAt).toLocaleTimeString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>🪵 Activity Log</h2>
        <div id="log">{logs.map((entry, index) => (<div key={index}>{entry}</div>))}</div>
      </div>
    </div>
  );
}

export default App;
