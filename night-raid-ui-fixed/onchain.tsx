import React, {useCallback, useEffect, useState} from 'react';
import {MoneyIn} from './MoneyIn';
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

type Vault = {needs?: number; id: number; builder: string; pot: string; fee: string; open: boolean;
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

const short = (a: string) => `Player ${a.slice(-4)}`;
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

const cache: {me: string; vaults: Vault[]} = {me: '', vaults: []};

export function PotPanel({vaultCode, onRaid, onClose, onBuild, onPractice, link, onLinkChange, onLinkRaid}: {
  link: string; onLinkChange: (v: string) => void; onLinkRaid: () => boolean;
  vaultCode: string | null; onRaid: (code: string, token: string, pot: string) => void; onClose: () => void;
  onBuild: () => void; onPractice: () => void;
}) {
  const [tab, setTab] = useState<'open' | 'fallen' | 'raiders'>('open');
  const [me, setMe] = useState(cache.me);
  const [vaults, setVaults] = useState<Vault[]>(cache.vaults);
  useEffect(() => void Object.assign(cache, {me, vaults}), [me, vaults]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [pot, setPot] = useState('5');
  const [fee, setFee] = useState('15');

  const [status, setStatus] = useState<'loading' | 'ready' | 'offline'>(cache.vaults.length ? 'ready' : 'loading');
  const load = useCallback(() => api<Vault[]>('/api/vaults').then(
    (v) => { setVaults(v); setStatus('ready'); },
    () => setStatus('offline'),
  ), []);
  // Refresh the board, so taken and cracked vaults update on their own.
  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(id);
  }, [load]);

  // Players see plain advice; the technical detail stays in the console.
  const friendly = (e: unknown) => {
    const m = String((e as Error)?.message ?? e);
    console.warn(m);
    if (/abort|cancel|NotAllowed|not allowed|No account selected/i.test(m)) return 'Sign-in was cancelled. Try again.';
    if (/balance|insufficient|underfunded/i.test(m)) return 'Not enough play money. Tap Add play money.';
    if (/fetch|network|timeout|502|503|504/i.test(m)) return 'Connection problem. Check your internet and try again.';
    if (/taken|already|busy|in progress|not open|closed/i.test(m)) return 'That vault is no longer free. Pick another one.';
    return 'That didn’t work. Please try again.';
  };

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setMsg('Confirm with your fingerprint, face or screen lock…');
    try {
      await job();
      await load();
    } catch (e) {
      setMsg(friendly(e));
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

  const [balance, setBalance] = useState<string | null>(null);
  const [gain, setGain] = useState<{from: number; to: number} | null>(null);
  // Checked every few seconds, because a raid payout lands after the board is back.
  useEffect(() => {
    setBalance(null);
    if (!me) return;
    let live = true;
    const read = () => api<{balance: string | null}>(`/api/balance?address=${me}`).then((r) => {
      if (!live || r.balance === null) return;
      setBalance(r.balance);
      const now = Number(usdc(r.balance));
      const key = `nightraid.seen.${me}`;
      const seen = localStorage.getItem(key);
      if (seen !== null && now > Number(seen)) setGain({from: Number(seen), to: now});
      localStorage.setItem(key, String(now));
    }, () => {});
    void read();
    const timer = window.setInterval(read, 4000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [me, busy]);
  const short_of = (amount: string) => balance !== null && BigInt(balance) < BigInt(amount);
  const [sel, setSel] = useState(0);
  const raid = (v: Vault) => run(async () => {
    const out = await transact('start_raid', {vaultId: v.id});
    onRaid(out.code!, out.token!, String(Number(usdc(v.pot))));
  });
  // Board keys: arrows pick a vault, E raids it, B builds, P practises.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (vaultCode || busy || e.repeat || (e.target as HTMLElement).tagName === 'INPUT') return;
      const list = vaults.filter((v) => v.open);
      const v = list[Math.min(sel, list.length - 1)];
      if (e.code === 'ArrowDown') setSel(Math.min(sel + 1, list.length - 1));
      else if (e.code === 'ArrowUp') setSel(Math.max(sel - 1, 0));
      else if (e.code === 'KeyE' && tab === 'open' && me && v && !v.raid && v.builder !== me && (v.needs ?? 0) <= vaults.filter((f) => f.crackedBy === me).length && !short_of(v.fee) && status === 'ready') void raid(v);
      else if (e.code === 'KeyB') onBuild();
      else if (e.code === 'KeyP') onPractice();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const [count, setCount] = useState<{in: number; out: number} | null>(null);
  useEffect(() => {
    let fresh = false;
    try {
      fresh = !localStorage.getItem('nightraid.counted');
      localStorage.setItem('nightraid.counted', '1');
    } catch { /* storage blocked: not counted */ }
    void api<{in: number; out: number}>('/api/visit', {fresh}).then(setCount, () => {});
  }, []);

  const open = vaults.filter((v) => v.open);
  const fallen = vaults.filter((v) => !v.open && v.crackedBy);
  const raiders = Object.entries(fallen.reduce<Record<string, number>>((m, v) => ({...m, [v.crackedBy!]: (m[v.crackedBy!] ?? 0) + 1}), {}))
    .sort((a, b) => b[1] - a[1]);
  const money = (v: string) => `$${Number(usdc(v))}`;
  const row = 'flex items-center justify-between gap-3 py-3 border-b border-white/15';
  const pill = 'min-h-[46px] px-5 rounded-full border border-white/30 bg-white/10 font-bold uppercase';
  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto text-white text-sm" style={{fontFamily: THEME.fontBody, background: window.innerWidth > window.innerHeight ? 'linear-gradient(90deg, #120e0ae6 0, #120e0a99 30rem, transparent 46rem)' : 'linear-gradient(0deg, #120e0af2 55%, transparent 80%)'}}>
      {gain && <MoneyIn {...gain} onDone={() => setGain(null)} />}
      {me && (
        <p className="absolute top-4 right-5 text-base font-bold drop-shadow-lg">
          {short(me)} <span className="ml-2 text-xl text-amber-300">{balance === null ? 'Balance unavailable' : `$${Number(usdc(balance)).toFixed(2)} TUSD`}</span>
        </p>
      )}
      {count && !vaultCode && (
        <p className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-3 portrait:top-14 z-10 whitespace-nowrap rounded-full border border-amber-400/60 bg-black/70 px-5 py-1.5 font-bold uppercase tracking-wide">
          <span className="text-amber-300">{count.in} Raiders are in</span>
          <span className="text-white/60"> · {count.out} made it out</span>
        </p>
      )}
      <div className="max-w-xl h-full min-h-[520px] p-5 sm:px-10 sm:py-6 portrait:pt-[22vh] flex flex-col gap-3">
        <h1 className="text-4xl sm:text-5xl whitespace-nowrap font-black uppercase leading-[0.95]" style={{fontFamily: "'Orbitron', sans-serif", textShadow: '0 0 24px #e8a33d99'}}>Night Raid</h1>
        <div className="flex flex-wrap items-center gap-x-3">
          {me ? (
            <>
              <button type="button" className={quiet} onClick={() => void navigator.clipboard?.writeText(me).then(() => setMsg('Player ID copied.'))}>Copy my player ID</button>
              <button type="button" className={quiet} disabled={busy}
                onClick={() => run(async () => { await api('/api/drip', {to: me}); setMsg('$20 play money added. Pick a vault to raid.'); })}>
                Add play money
              </button>
              <button type="button" className={quiet} disabled={busy} onClick={signOut}>Sign out</button>
            </>
          ) : (
            <>
              <button type="button" onClick={signIn} disabled={busy} className={gold}>Sign in</button>
              <button type="button" onClick={create} disabled={busy} className={quiet}>New player</button>
            </>
          )}
          <span className="text-slate-400">Play money only, never real cash</span>
        </div>
        {!me && <p className="text-slate-300">New here? Tap New player and confirm with your fingerprint, face or screen lock. No password. Then add play money and raid.</p>}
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
            <button type="button" disabled={!me || busy || short_of(units(pot))} className={gold}
              onClick={() => run(async () => { await transact('create_vault', {code: vaultCode, pot: units(pot), fee: units(String((Number(pot) * Number(fee)) / 100))}); onClose(); })}>
              {short_of(units(pot)) ? 'Your balance is below this pot' : me ? `Lock $${pot} and publish` : 'Sign in to publish'}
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
            <div className="flex-1 min-h-0 overflow-y-auto pb-16 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_bottom,black_78%,transparent)]">
              {status === 'loading' && <p role="status" className="py-6 text-slate-300">Loading vaults…</p>}
              {status === 'offline' && (
                <div role="alert" className="py-4 text-rose-300">
                  <p>Can’t reach the game server. Practice and building still work.</p>
                  <button type="button" className={quiet} onClick={() => { setStatus('loading'); void load(); }}>Try again</button>
                </div>
              )}
              {status === 'ready' && tab === 'open' && (open.length === 0 ? <p className="py-6 text-slate-300">No open vaults yet. Build one and publish it.</p> : open.map((v, i) => {
                const expired = v.raid && Date.now() / 1000 >= v.raid.deadline;
                const mine = v.builder === me;
                const [name, colour] = rank(v.stats.fails);
                const locked = !mine && (v.needs ?? 0) > fallen.filter((f) => f.crackedBy === me).length;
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
                      <button type="button" disabled={!me || busy || status !== 'ready' || short_of(v.fee) || locked} onClick={() => void raid(v)}
                        className="min-h-[44px] px-3 shrink-0 text-lg font-bold uppercase text-amber-300 disabled:opacity-40">{locked ? `🔒 Crack ${v.needs} first` : !me ? 'Sign in to raid' : short_of(v.fee) ? 'Not enough funds' : 'Raid [E]'}</button>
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
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!onLinkRaid()) setMsg('That link doesn’t look right. Ask your friend to send it again.'); }}>
              <input value={link} onChange={(e) => onLinkChange(e.target.value)} onKeyDown={(e) => e.stopPropagation()}
                placeholder="Got a friend’s vault link? Paste it" aria-label="Friend’s vault link"
                className="min-w-0 flex-1 min-h-[44px] bg-transparent border-b border-white/30 text-white" />
              <button type="submit" disabled={!link} className="min-h-[44px] px-3 font-bold uppercase text-amber-300 disabled:opacity-40">Play it</button>
            </form>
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
