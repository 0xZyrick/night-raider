import React, {useCallback, useEffect, useState} from 'react';
import {THEME} from './constants';
import {xdr} from '@stellar/stellar-sdk';
import {IndexedDBStorage, SmartAccountKit} from 'smart-account-kit';

const storage = new IndexedDBStorage();

// A new account has one rule (id 0). Signing needs it once per authorised call,
// including nested calls such as the USDC transfer.
function ruleIds(entry: string): number[] {
  const count = (n: xdr.SorobanAuthorizedInvocation): number =>
    n.subInvocations.reduce((total, child) => total + count(child), 1);
  return Array(count(xdr.SorobanAuthorizationEntry.fromXDR(entry, 'base64').rootInvocation)).fill(0);
}
// Testnet deployment published by stellar/smart-account-kit.
const kit = new SmartAccountKit({
  rpcUrl: 'https://soroban-testnet.stellar.org',
  networkPassphrase: 'Test SDF Network ; September 2015',
  accountWasmHash: 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1',
  webauthnVerifierAddress: 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F',
  storage,
});

type Vault = {id: number; builder: string; pot: string; fee: string; open: boolean;
  raid: {id: number; deadline: number} | null; stats: {raids: number; fails: number; best: number | null}; name?: string; crackedBy?: string | null};

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, body ? {method: 'POST', body: JSON.stringify(body)} : undefined);
  const data = await res.json().catch(() => ({error: 'Game server is not running'}));
  if (!res.ok) throw new Error(data.error);
  return data as T;
}

const usdc = (v: string) => (Number(v) / 1e7).toFixed(2);
const units = (v: string) => String(Math.round(Number(v) * 1e7));
const btn = 'min-h-[46px] px-5 rounded-md font-bold uppercase tracking-wide disabled:opacity-40';
const gold = `${btn} bg-amber-400 text-slate-950 hover:bg-amber-300`;
const quiet = 'min-h-[44px] px-3 text-sm text-slate-300 underline underline-offset-4 disabled:opacity-40';
const display = {fontFamily: THEME.fontDisplay};

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const rank = (held: number) =>
  held >= 25 ? ['Untouchable', '#ffd36b'] : held >= 10 ? ['Notorious', '#ff8a5c'] : held >= 3 ? ['Tough', '#e8b04b'] : ['Fresh', '#7cc7ff'];

function Choice({label, options, value, onPick}: {label: string; options: string[]; value: string; onPick: (v: string) => void}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <span className="w-20 text-slate-300">{label}</span>
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={value === o} onClick={() => onPick(o)}
          className={`min-h-[44px] min-w-[56px] rounded-md border font-bold ${value === o ? 'bg-amber-400 border-amber-400 text-slate-950' : 'border-slate-600 text-slate-200'}`}>
          ${o}
        </button>
      ))}
    </div>
  );
}

export function PotPanel({vaultCode, onRaid, onClose, onBuild, onPractice}: {
  vaultCode: string | null; onRaid: (code: string, token: string, pot: string) => void; onClose: () => void;
  onBuild: () => void; onPractice: () => void;
}) {
  const [tab, setTab] = useState<'open' | 'fallen' | 'raiders'>('open');
  const [me, setMe] = useState('');
  const [vaults, setVaults] = useState<Vault[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [pot, setPot] = useState('5');
  const [fee, setFee] = useState('15');

  const load = useCallback(() => api<Vault[]>('/api/vaults').then(setVaults, (e) => setMsg(e.message)), []);
  useEffect(() => void load(), [load]);

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setMsg('Confirm with your passkey…');
    try {
      await job();
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  };

  // Restore the last session without prompting.
  useEffect(() => void kit.connectWallet().then((r) => r && setMe(r.contractId), () => {}), []);

  const create = () => run(async () => {
    const made = await kit.createWallet('Night Raid', `Player ${new Date().toLocaleTimeString()}`);
    if (!made.relayerPayload) throw new Error('No deployment payload returned');
    const born = await api<{hash: string; ledger: number}>('/api/account', made.relayerPayload);
    await storage.update(made.credentialId, {
      deploymentStatus: 'deployed',
      creationTransactionHash: born.hash,
      creationLedger: born.ledger,
    });
    await kit.connectWallet({contractId: made.contractId, credentialId: made.credentialId});
    setMe(made.contractId);
    setMsg('Account created. Send it TUSD before you play.');
  });

  const signIn = () => run(async () => {
    const r = await kit.connectWallet({fresh: true, prompt: true});
    if (!r) throw new Error('No account selected');
    setMe(r.contractId);
    setMsg('');
  });

  const signOut = () => run(async () => {
    await kit.disconnect();
    setMe('');
    setMsg('');
  });

  const transact = async (fn: string, extra: Record<string, unknown>) => {
    const req = await api<{id: string; entries: string[]; expiration: number}>('/api/tx', {fn, source: me, ...extra});
    const entries: string[] = [];
    for (const e of req.entries) entries.push(await kit.signAuthEntry(e, {expiration: req.expiration, contextRuleIds: ruleIds(e)}));
    const out = await api<{token?: string; code?: string}>('/api/submit', {id: req.id, entries});
    const done: Record<string, string> = {
      create_vault: 'Pot locked. Your vault is open for raiders.',
      close_vault: 'Vault closed. The pot is back with you.',
      refund_raid: 'Raid fee refunded.',
    };
    setMsg(done[fn] ?? '');
    return out;
  };

  const [sel, setSel] = useState(0);
  const raid = (v: Vault) => run(async () => {
    const out = await transact('start_raid', {vaultId: v.id});
    onRaid(out.code!, out.token!, String(Number(usdc(v.pot))));
  });
  // Board keys: arrows pick a vault, E raids it, B builds, P practises.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (vaultCode || busy || e.repeat) return;
      const list = vaults.filter((v) => v.open);
      const v = list[Math.min(sel, list.length - 1)];
      if (e.code === 'ArrowDown') setSel(Math.min(sel + 1, list.length - 1));
      else if (e.code === 'ArrowUp') setSel(Math.max(sel - 1, 0));
      else if (e.code === 'KeyE' && tab === 'open' && me && v && !v.raid && v.builder !== me) void raid(v);
      else if (e.code === 'KeyB') onBuild();
      else if (e.code === 'KeyP') onPractice();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const open = vaults.filter((v) => v.open);
  const fallen = vaults.filter((v) => !v.open && v.crackedBy);
  const raiders = Object.entries(fallen.reduce<Record<string, number>>((m, v) => ({...m, [v.crackedBy!]: (m[v.crackedBy!] ?? 0) + 1}), {}))
    .sort((a, b) => b[1] - a[1]);
  const money = (v: string) => `$${Number(usdc(v))}`;
  const row = 'flex items-center justify-between gap-3 py-3 border-b border-white/15';
  const pill = 'min-h-[46px] px-5 rounded-full border border-white/30 bg-white/10 font-bold uppercase';
  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto text-white text-sm" style={{fontFamily: THEME.fontBody, background: window.innerWidth > window.innerHeight ? 'linear-gradient(90deg, #120e0ae6 0, #120e0a99 30rem, transparent 46rem)' : 'linear-gradient(0deg, #120e0af2 55%, transparent 80%)'}}>
      <div className="max-w-xl min-h-full p-5 sm:p-10 portrait:pt-[30vh] flex flex-col gap-4">
        <h1 className="text-5xl sm:text-6xl font-black uppercase leading-[0.95]" style={{fontFamily: "'Orbitron', sans-serif", textShadow: '0 0 24px #e8a33d99'}}>Night<br />Raid</h1>
        <div className="flex flex-wrap items-center gap-x-3">
          {me ? (
            <>
              <button type="button" className={quiet} onClick={() => void navigator.clipboard?.writeText(me).then(() => setMsg('Address copied.'))}>{short(me)} (copy)</button>
              <button type="button" className={quiet} disabled={busy}
                onClick={() => run(async () => { await api('/api/drip', {to: me}); setMsg('20 TUSD added to your account.'); })}>
                Get test money
              </button>
              <button type="button" className={quiet} disabled={busy} onClick={signOut}>Sign out</button>
            </>
          ) : (
            <>
              <button type="button" onClick={signIn} disabled={busy} className={gold}>Sign in with passkey</button>
              <button type="button" onClick={create} disabled={busy} className={quiet}>Create an account</button>
            </>
          )}
          <span className="text-slate-400">Test money only</span>
        </div>
        {msg && <p role="status" className="border-l-4 border-amber-400 pl-3 break-words">{msg}</p>}

        {vaultCode ? (
          <section className="flex flex-col gap-3">
            <h2 className="text-2xl uppercase" style={display}>Publish your vault</h2>
            <Choice label="Pot" options={['5', '10', '20']} value={pot} onPick={setPot} />
            <div className="flex items-center gap-2">
              <span className="w-20 text-slate-300">Fee</span>
              {['10', '15', '20'].map((p) => (
                <button key={p} type="button" aria-pressed={fee === p} onClick={() => setFee(p)}
                  className={`min-h-[44px] px-3 rounded-md border font-bold ${fee === p ? 'bg-amber-400 border-amber-400 text-slate-950' : 'border-slate-600'}`}>
                  {p}% (${(Number(pot) * Number(p)) / 100})
                </button>
              ))}
            </div>
            <button type="button" disabled={!me || busy} className={gold}
              onClick={() => run(async () => { await transact('create_vault', {code: vaultCode, pot: units(pot), fee: units(String((Number(pot) * Number(fee)) / 100))}); onClose(); })}>
              {me ? `Lock $${pot} and publish` : 'Sign in to publish'}
            </button>
            <button type="button" onClick={onClose} disabled={busy} className={quiet}>Back to builder</button>
          </section>
        ) : (
          <>
            <nav className="flex gap-6 border-b border-white/15">
              {([['open', 'Open vaults'], ['fallen', 'Fallen'], ['raiders', 'Top raiders']] as const).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
                  className={`min-h-[44px] font-bold uppercase border-b-2 ${tab === id ? 'border-amber-400' : 'border-transparent text-slate-400'}`}>{label}</button>
              ))}
            </nav>
            <div className="flex-1">
              {tab === 'open' && (open.length === 0 ? <p className="py-6 text-slate-300">No open vaults yet. Build one and publish it.</p> : open.map((v, i) => {
                const expired = v.raid && Date.now() / 1000 >= v.raid.deadline;
                const mine = v.builder === me;
                const [name, colour] = rank(v.stats.fails);
                return (
                  <article key={v.id} onMouseEnter={() => setSel(i)} onFocus={() => setSel(i)}
                    className={`${row} pl-3 border-l-2 ${i === sel ? 'border-l-amber-400 bg-gradient-to-r from-amber-400/15 to-transparent' : 'border-l-transparent'}`}>
                    <div className="min-w-0">
                      <h3 className="text-xl uppercase truncate" style={display}>{v.name ?? `Vault ${v.id + 1}`}</h3>
                      <p className="text-slate-300">Pot {money(v.pot)}, fee {money(v.fee)}, by {mine ? 'you' : short(v.builder)}</p>
                      <span className="inline-block mt-1 px-2 rounded border font-bold" style={{color: colour, borderColor: colour}}>{name} ({v.stats.fails})</span>
                    </div>
                    {expired ? (
                      <button type="button" disabled={!me || busy} className={gold} onClick={() => run(async () => void (await transact('refund_raid', {vaultId: v.id, raidId: v.raid!.id})))}>Refund raid</button>
                    ) : v.raid ? <span className="text-rose-400 font-bold">Someone is inside</span> : mine ? (
                      <button type="button" disabled={busy} className={pill} onClick={() => run(async () => void (await transact('close_vault', {vaultId: v.id})))}>Take pot back</button>
                    ) : (
                      <button type="button" disabled={!me || busy} onClick={() => void raid(v)}
                        className="min-h-[44px] px-3 shrink-0 text-lg font-bold uppercase text-amber-300 disabled:opacity-40">Raid [E]</button>
                    )}
                  </article>
                );
              }))}
              {tab === 'fallen' && (fallen.length === 0 ? <p className="py-6 text-slate-300">No vault has fallen yet.</p> : fallen.map((v) => (
                <p key={v.id} className={row}><b className="uppercase">{v.name ?? `Vault ${v.id + 1}`}</b><span>Cracked by {short(v.crackedBy!)}</span></p>
              )))}
              {tab === 'raiders' && (raiders.length === 0 ? <p className="py-6 text-slate-300">Crack a vault to get on this list.</p> : raiders.map(([who, n], i) => (
                <p key={who} className={row}><b>{i + 1}. {short(who)}</b><span>{n} cracked</span></p>
              )))}
            </div>
            <div className="flex gap-3">
              <button type="button" disabled={busy} className={pill} onClick={onBuild}>[B] Build a vault</button>
              <button type="button" disabled={busy} className={pill} onClick={onPractice}>[P] Practice</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
