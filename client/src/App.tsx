import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { StaffChairsSection, type StaffMember } from './components/StaffChairsSection';
import { ChairSelector } from './components/ChairSelector';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const DEFAULT_SHOP_ID = 'cmxw4q0mf0000uzek9p6bf61v';

type Role = 'OWNER' | 'ADMIN' | 'STAFF' | 'BARBER' | 'RECEPTION' | 'GUEST';
type Tab = 'kiosk' | 'desk' | 'tv' | 'admin';

interface Service {
  id: string;
  name: string;
  durationMin: number;
  price: number;
  isActive?: boolean;
}

interface QueueItem {
  id: string;
  ticketCode: string;
  customerName: string;
  phone: string;
  chairNo?: number | null;
  status: 'WAITING' | 'SERVING' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  service?: Service;
  barber?: { id: string; name: string; chairNo?: number | null } | null;
}

interface UserSession {
  email?: string;
  role: Role;
  shopId?: string;
}

export default function App() {
  const [tab, setTab] = useState<Tab>('kiosk');
  const [shopId, setShopId] = useState(DEFAULT_SHOP_ID);
  const [services, setServices] = useState<Service[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [selectedChair, setSelectedChair] = useState<number>(1);

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('+2519');
  const [serviceId, setServiceId] = useState('');
  const [lookupCode, setLookupCode] = useState('');

  // Services CRUD state
  const [svcName, setSvcName] = useState('');
  const [svcDuration, setSvcDuration] = useState('30');
  const [svcPrice, setSvcPrice] = useState('300');
  const [editingSvcId, setEditingSvcId] = useState<string | null>(null);

  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [user, setUser] = useState<UserSession>({ role: 'GUEST' });
  const [email, setEmail] = useState('owner@salon.et');
  const [password, setPassword] = useState('password123');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const isStaff =
    user.role === 'OWNER' ||
    user.role === 'ADMIN' ||
    user.role === 'STAFF' ||
    user.role === 'BARBER' ||
    user.role === 'RECEPTION';
  const isAdmin = user.role === 'OWNER' || user.role === 'ADMIN';

  async function loadData(targetShopId: string) {
    const [svcRes, qRes] = await Promise.all([
      fetch(`${API_URL}/api/services/${targetShopId}`),
      fetch(`${API_URL}/api/queue/${targetShopId}`),
    ]);
    if (svcRes.ok) {
      const data = await svcRes.json();
      setServices(data.services || []);
      if (data.services?.[0]?.id) {
        setServiceId((prev) => prev || data.services[0].id);
      }
    }
    if (qRes.ok) {
      const data = await qRes.json();
      setQueue(data.items || data.queue || []);
    }
  }

  async function loadStaff(targetShopId: string, authToken: string) {
    if (!authToken) return;
    try {
      const res = await fetch(`${API_URL}/api/staff/${targetShopId}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setStaffList(Array.isArray(data.staff) ? data.staff : []);
    } catch {
      // ignore if unauthorized
    }
  }

  useEffect(() => {
    loadData(shopId).catch(() => {});

    const socket: Socket = io(API_URL, { transports: ['websocket', 'polling'] });
    socket.emit('join-shop', shopId);

    const refresh = () => loadData(shopId).catch(() => {});
    socket.on('queue:updated', refresh);
    socket.on('queue:joined', refresh);
    socket.on('queue:status-changed', refresh);
    socket.on('ticket:called', refresh);

    return () => {
      socket.disconnect();
    };
  }, [shopId]);

  useEffect(() => {
    if (isAdmin && token) {
      loadStaff(shopId, token).catch(() => {});
    }
  }, [isAdmin, token, shopId, tab]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    setErrorMsg('');

    const res = await fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.message || 'Login failed');
      return;
    }

    localStorage.setItem('token', data.token);
    setToken(data.token);
    const role: Role = data.user?.role || 'STAFF';
    const nextShopId = data.user?.shopId || shopId;
    setUser({ email: data.user?.email || email, role, shopId: nextShopId });
    if (data.user?.shopId) setShopId(data.user.shopId);
    setStatusMsg(`Signed in as ${role}`);

    if (role === 'OWNER' || role === 'ADMIN') {
      await loadStaff(nextShopId, data.token);
    }
  }

  function handleLogout() {
    localStorage.removeItem('token');
    setToken('');
    setUser({ role: 'GUEST' });
    setStaffList([]);
    setEditingSvcId(null);
    setStatusMsg('Logged out');
    if (tab === 'admin' || tab === 'desk') setTab('kiosk');
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    setErrorMsg('');

    const res = await fetch(`${API_URL}/api/queue/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopId,
        customerName,
        phone,
        serviceId,
        type: 'WALK_IN',
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.message || 'Failed to join queue');
      return;
    }
    const createdCode = data.item?.ticketCode || '';
    setCustomerName('');
    setLookupCode(createdCode);
    setStatusMsg(`Ticket created: ${createdCode || 'OK'}`);
    loadData(shopId).catch(() => {});
  }

  async function updateStatus(id: string, status: QueueItem['status'], chairNo?: number) {
    setErrorMsg('');
    if (!token) {
      setErrorMsg('Login as staff first to change status');
      return;
    }
    const payload: { status: QueueItem['status']; chairNo?: number } = { status };
    if (status === 'SERVING') {
      payload.chairNo = chairNo ?? selectedChair;
    }
    const res = await fetch(`${API_URL}/api/queue/${id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErrorMsg(data.message || `Status update failed (${res.status})`);
      return;
    }
    loadData(shopId).catch(() => {});
  }

  async function handleSaveService(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    if (!token) {
      setErrorMsg('Admin token required');
      return;
    }

    const payload = {
      shopId,
      name: svcName.trim(),
      durationMin: Number(svcDuration),
      price: Number(svcPrice),
    };

    const url = editingSvcId
      ? `${API_URL}/api/services/${editingSvcId}`
      : `${API_URL}/api/services`;
    const method = editingSvcId ? 'PATCH' : 'POST';

    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErrorMsg(data.message || `Service save failed (${res.status})`);
      return;
    }

    setSvcName('');
    setSvcDuration('30');
    setSvcPrice('300');
    setEditingSvcId(null);
    setStatusMsg(editingSvcId ? 'Service updated' : 'Service added');
    loadData(shopId).catch(() => {});
  }

  function startEditService(s: Service) {
    setEditingSvcId(s.id);
    setSvcName(s.name);
    setSvcDuration(String(s.durationMin));
    setSvcPrice(String(s.price));
  }

  async function handleDeleteService(id: string) {
    setErrorMsg('');
    setStatusMsg('');
    if (!token) {
      setErrorMsg('Admin token required');
      return;
    }

    const res = await fetch(`${API_URL}/api/services/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErrorMsg(data.message || `Delete failed (${res.status})`);
      return;
    }
    if (editingSvcId === id) {
      setEditingSvcId(null);
      setSvcName('');
    }
    setStatusMsg('Service removed');
    loadData(shopId).catch(() => {});
  }

  const serving = queue.filter((q) => q.status === 'SERVING');
  const waiting = queue.filter((q) => q.status === 'WAITING');
  const busyChairs = serving
    .map((item) => item.chairNo ?? item.barber?.chairNo)
    .filter((chair): chair is number => typeof chair === 'number');

  const myTicketIndex = lookupCode
    ? waiting.findIndex((q) => q.ticketCode.toLowerCase() === lookupCode.trim().toLowerCase())
    : -1;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold">Adwa Smart Salon Queue</h1>
            <p className="text-xs text-slate-400">
              Shop: {shopId} · Role: <span className="text-amber-300 font-semibold">{user.role}</span>
            </p>
          </div>

          <nav className="flex flex-wrap gap-2">
            {(
              [
                ['kiosk', 'Customer Kiosk'],
                ['desk', 'Staff Desk'],
                ['tv', 'TV Display'],
                ['admin', 'Admin Dashboard'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                  tab === key
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        </header>

        {statusMsg && (
          <div className="text-sm bg-emerald-950 text-emerald-300 border border-emerald-700 px-4 py-2 rounded-lg">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="text-sm bg-rose-950 text-rose-300 border border-rose-700 px-4 py-2 rounded-lg">
            {errorMsg}
          </div>
        )}

        {tab === 'tv' && (
          <div className="grid md:grid-cols-2 gap-6">
            <section className="bg-slate-900 border border-emerald-700/60 rounded-2xl p-8 space-y-4">
              <h2 className="text-xl uppercase tracking-wider text-emerald-400 font-bold">Now Serving</h2>
              {serving.length === 0 ? (
                <p className="text-slate-400 text-2xl">No active customer</p>
              ) : (
                serving.map((item) => {
                  const chair = item.chairNo ?? item.barber?.chairNo;
                  return (
                    <div key={item.id} className="bg-slate-950/70 rounded-xl p-6 border border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-6xl font-black text-emerald-300">{item.ticketCode}</div>
                        {chair && (
                          <span className="rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-3 py-1.5 text-lg font-bold text-emerald-300">
                            Chair {chair}
                          </span>
                        )}
                      </div>
                      <div className="text-2xl mt-2">{item.customerName}</div>
                      <div className="text-sm text-slate-400 mt-1">
                        {item.service?.name}
                        {item.barber?.name ? ` · ${item.barber.name}` : ''}
                      </div>
                    </div>
                  );
                })
              )}
            </section>

            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-8 space-y-4">
              <h2 className="text-xl uppercase tracking-wider text-amber-400 font-bold">Next Up</h2>
              {waiting.length === 0 ? (
                <p className="text-slate-400 text-2xl">Queue is empty</p>
              ) : (
                waiting.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between bg-slate-950/70 rounded-xl p-4 border border-slate-800"
                  >
                    <div>
                      <div className="text-3xl font-bold text-amber-300">{item.ticketCode}</div>
                      <div className="text-slate-300">{item.customerName}</div>
                    </div>
                    <span className="text-xs px-2.5 py-1 rounded bg-slate-800 text-slate-300">#{idx + 1}</span>
                  </div>
                ))
              )}
            </section>
          </div>
        )}

        {tab === 'kiosk' && (
          <div className="grid md:grid-cols-2 gap-6">
            <form onSubmit={handleJoin} className="bg-slate-900 p-5 rounded-xl border border-slate-800 space-y-3">
              <h2 className="font-semibold text-lg">Join Queue</h2>
              <input
                className="w-full bg-slate-800 rounded px-3 py-2"
                placeholder="Customer name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
              />
              <input
                className="w-full bg-slate-800 rounded px-3 py-2"
                placeholder="Phone (+251...)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
              <select
                className="w-full bg-slate-800 rounded px-3 py-2"
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                required
              >
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.durationMin}m - {s.price} ETB)
                  </option>
                ))}
              </select>
              <button className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold py-2 rounded">
                Get Ticket
              </button>
            </form>

            <div className="bg-slate-900 p-5 rounded-xl border border-slate-800 space-y-3">
              <h2 className="font-semibold text-lg">Ticket Status Lookup</h2>
              <input
                className="w-full bg-slate-800 rounded px-3 py-2"
                placeholder="Enter ticket code (e.g. Q-007)"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
              />
              {lookupCode && (
                <p className="text-sm text-slate-300">
                  {myTicketIndex >= 0
                    ? `Ahead of you: ${myTicketIndex} customer(s)`
                    : 'Not currently in WAITING (may be SERVING or COMPLETED).'}
                </p>
              )}
              <div className="pt-2 border-t border-slate-800 text-sm text-slate-400">
                Now Serving: <span className="text-emerald-400 font-semibold">{serving.length}</span> · Waiting:{' '}
                <span className="text-amber-400 font-semibold">{waiting.length}</span>
              </div>
            </div>
          </div>
        )}

        {tab === 'desk' && (
          <div className="space-y-6">
            {!isStaff ? (
              <form onSubmit={handleLogin} className="max-w-md bg-slate-900 p-5 rounded-xl border border-slate-800 space-y-3">
                <h2 className="font-semibold text-lg">Staff Login Required</h2>
                <input
                  className="w-full bg-slate-800 rounded px-3 py-2"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email"
                />
                <input
                  type="password"
                  className="w-full bg-slate-800 rounded px-3 py-2"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                />
                <button className="w-full bg-indigo-600 hover:bg-indigo-500 font-semibold py-2 rounded">
                  Sign In
                </button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-4 py-3 rounded-xl border border-slate-800">
                <span className="text-sm">
                  Signed in as <strong>{user.email}</strong> ({user.role})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400">Assign Chair:</span>
                  <ChairSelector
                    value={selectedChair}
                    onChange={setSelectedChair}
                    busyChairs={busyChairs}
                  />
                  {busyChairs.includes(selectedChair) && (
                    <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-xs text-amber-300">
                      Chair {selectedChair} is busy
                    </span>
                  )}
                  <button onClick={handleLogout} className="text-xs bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded">
                    Logout
                  </button>
                </div>
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-6">
              <section className="bg-slate-900 p-5 rounded-xl border border-slate-800 space-y-3">
                <h2 className="font-semibold text-lg text-emerald-400">Now Serving ({serving.length})</h2>
                {serving.map((item) => (
                  <div key={item.id} className="flex items-center justify-between bg-slate-800/70 p-3 rounded-lg">
                    <div>
                      <div className="font-bold">
                        {item.ticketCode} — {item.customerName}
                        {item.chairNo ? ` (Chair ${item.chairNo})` : ''}
                      </div>
                      <div className="text-xs text-slate-400">{item.service?.name}</div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => updateStatus(item.id, 'COMPLETED')}
                        className="bg-emerald-600 hover:bg-emerald-500 text-xs px-3 py-1.5 rounded"
                      >
                        Complete
                      </button>
                      <button
                        onClick={() => updateStatus(item.id, 'NO_SHOW')}
                        className="bg-slate-700 hover:bg-slate-600 text-xs px-2.5 py-1.5 rounded"
                      >
                        No-Show
                      </button>
                    </div>
                  </div>
                ))}
              </section>

              <section className="bg-slate-900 p-5 rounded-xl border border-slate-800 space-y-3">
                <h2 className="font-semibold text-lg text-amber-400">Waiting ({waiting.length})</h2>
                {waiting.map((item) => (
                  <div key={item.id} className="flex items-center justify-between bg-slate-800/70 p-3 rounded-lg">
                    <div>
                      <div className="font-bold">
                        {item.ticketCode} — {item.customerName}
                      </div>
                      <div className="text-xs text-slate-400">{item.service?.name}</div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => updateStatus(item.id, 'SERVING', selectedChair)}
                        className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs px-3 py-1.5 rounded"
                      >
                        Call Next
                      </button>
                      <button
                        onClick={() => updateStatus(item.id, 'CANCELLED')}
                        className="bg-rose-900/70 hover:bg-rose-800 text-xs px-2.5 py-1.5 rounded"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            </div>
          </div>
        )}

        {tab === 'admin' && (
          <div className="space-y-6">
            {!isAdmin ? (
              <div className="bg-slate-900 p-6 rounded-xl border border-slate-800 space-y-4 max-w-md">
                <h2 className="font-semibold text-lg text-rose-300">Admin Access Required (OWNER / ADMIN)</h2>
                <p className="text-sm text-slate-400">
                  Sign in with an owner or admin account to unlock Services CRUD, Staff management, and Reports.
                </p>
                <form onSubmit={handleLogin} className="space-y-3">
                  <input
                    className="w-full bg-slate-800 rounded px-3 py-2"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Admin Email"
                  />
                  <input
                    type="password"
                    className="w-full bg-slate-800 rounded px-3 py-2"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                  />
                  <button className="w-full bg-indigo-600 hover:bg-indigo-500 font-semibold py-2 rounded">
                    Sign In as Admin
                  </button>
                </form>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="grid sm:grid-cols-3 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <div className="text-xs text-slate-400">Active Services</div>
                    <div className="text-2xl font-bold mt-1">{services.length}</div>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <div className="text-xs text-slate-400">Now Serving</div>
                    <div className="text-2xl font-bold text-emerald-400 mt-1">{serving.length}</div>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <div className="text-xs text-slate-400">Waiting Queue</div>
                    <div className="text-2xl font-bold text-amber-400 mt-1">{waiting.length}</div>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold text-lg">Services Management (CRUD)</h2>
                    <button onClick={handleLogout} className="text-xs bg-slate-800 px-3 py-1.5 rounded">
                      Logout
                    </button>
                  </div>

                  <form onSubmit={handleSaveService} className="grid sm:grid-cols-4 gap-3">
                    <input
                      className="bg-slate-800 rounded px-3 py-2 text-sm"
                      placeholder="Service name (e.g. Beard Trim)"
                      value={svcName}
                      onChange={(e) => setSvcName(e.target.value)}
                      required
                    />
                    <input
                      type="number"
                      min={5}
                      className="bg-slate-800 rounded px-3 py-2 text-sm"
                      placeholder="Minutes"
                      value={svcDuration}
                      onChange={(e) => setSvcDuration(e.target.value)}
                      required
                    />
                    <input
                      type="number"
                      min={0}
                      className="bg-slate-800 rounded px-3 py-2 text-sm"
                      placeholder="Price (ETB)"
                      value={svcPrice}
                      onChange={(e) => setSvcPrice(e.target.value)}
                      required
                    />
                    <div className="flex gap-2">
                      <button className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm rounded px-3 py-2">
                        {editingSvcId ? 'Update' : 'Add'}
                      </button>
                      {editingSvcId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSvcId(null);
                            setSvcName('');
                          }}
                          className="bg-slate-700 text-xs rounded px-2.5"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </form>

                  <div className="divide-y divide-slate-800">
                    {services.map((s) => (
                      <div key={s.id} className="py-2.5 flex items-center justify-between text-sm gap-3">
                        <div>
                          <span className="font-medium">{s.name}</span>
                          <span className="text-slate-400 ml-2">
                            {s.durationMin} min · {s.price} ETB
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => startEditService(s)}
                            className="bg-slate-800 hover:bg-slate-700 text-xs px-2.5 py-1 rounded"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteService(s.id)}
                            className="bg-rose-900/70 hover:bg-rose-800 text-xs px-2.5 py-1 rounded"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <StaffChairsSection
                  apiUrl={API_URL}
                  shopId={shopId}
                  token={token}
                  staff={staffList}
                  onReload={() => loadStaff(shopId, token)}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
