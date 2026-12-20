import { useState, type FormEvent } from 'react';

export type StaffMember = {
  id: string;
  name: string;
  email: string;
  role: string;
  chairNo: number | null;
  isActive: boolean;
};

type Props = {
  apiUrl: string;
  shopId: string;
  token: string | null;
  staff: StaffMember[];
  onReload: () => Promise<void> | void;
};

export function StaffChairsSection({ apiUrl, shopId, token, staff, onReload }: Props) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'BARBER' | 'RECEPTION' | 'STAFF' | 'ADMIN'>('BARBER');
  const [chairNo, setChairNo] = useState('1');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleAddStaff(e: FormEvent) {
    e.preventDefault();
    if (!token || !shopId) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`${apiUrl}/api/staff`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          shopId,
          name,
          email,
          password,
          role,
          chairNo: chairNo ? Number(chairNo) : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.message || 'Failed to add staff member');
        return;
      }
      setName('');
      setEmail('');
      setPassword('');
      setMessage('Staff member added.');
      await onReload();
    } finally {
      setBusy(false);
    }
  }

  async function handlePatch(id: string, body: Record<string, unknown>) {
    if (!token) return;
    setMessage(null);
    const res = await fetch(`${apiUrl}/api/staff/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      await onReload();
    } else {
      setMessage('Failed to update staff member');
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-slate-800 bg-[#0b1526] p-6">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-xl font-semibold text-white">Staff & Chairs</h3>
        <span className="text-sm text-slate-400">{staff.length} members</span>
      </div>

      {message && (
        <div className="mb-4 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-amber-300">
          {message}
        </div>
      )}

      <form onSubmit={handleAddStaff} className="mb-5 grid gap-3 md:grid-cols-5">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Barber name"
          required
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          required
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password (6+)"
          minLength={6}
          required
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as 'BARBER' | 'RECEPTION' | 'STAFF' | 'ADMIN')}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        >
          <option value="BARBER">BARBER</option>
          <option value="RECEPTION">RECEPTION</option>
          <option value="STAFF">STAFF</option>
          <option value="ADMIN">ADMIN</option>
        </select>
        <div className="flex gap-2">
          <input
            type="number"
            min={1}
            max={50}
            value={chairNo}
            onChange={(e) => setChairNo(e.target.value)}
            placeholder="Chair #"
            className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            disabled={busy}
            className="flex-1 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
          >
            {busy ? 'Saving...' : 'Add'}
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {staff.map((member) => (
          <div
            key={member.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3"
          >
            <div>
              <div className="font-medium text-white">
                {member.name}
                <span className="ml-2 rounded bg-slate-800 px-2 py-0.5 text-xs text-amber-400">
                  {member.role}
                </span>
              </div>
              <div className="text-xs text-slate-400">{member.email}</div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={member.chairNo ?? ''}
                onChange={(e) =>
                  handlePatch(member.id, {
                    chairNo: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white"
              >
                <option value="">No Chair</option>
                {[1, 2, 3, 4, 5, 6].map((chair) => (
                  <option key={chair} value={chair}>
                    Chair {chair}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => handlePatch(member.id, { isActive: !member.isActive })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  member.isActive
                    ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-300'
                    : 'border-rose-500/40 bg-rose-600/20 text-rose-300'
                }`}
              >
                {member.isActive ? 'Active' : 'Inactive'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
