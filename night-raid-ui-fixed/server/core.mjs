// Testnet-only game logic: pays the fees for passkey smart accounts, keeps layouts, settles raids.
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {redis} from './store.mjs';
import {Address, BASE_FEE, Contract, Keypair, Networks, Operation, StrKey, TransactionBuilder, xdr, nativeToScVal, rpc, scValToNative} from '@stellar/stellar-sdk';

const {CONTRACT_ID, SERVER_SECRET} = process.env;
if (!CONTRACT_ID || !SERVER_SECRET) throw new Error('Put CONTRACT_ID and SERVER_SECRET in .env');
const soroban = new rpc.Server('https://soroban-testnet.stellar.org');
const ACCOUNT_WASM_HASH = 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1';
const contract = new Contract(CONTRACT_ID);
const serverKey = Keypair.fromSecret(SERVER_SECRET);
const json = async (promise) => JSON.parse((await promise) ?? 'null');
const vaultById = (id) => json(redis('HGET', 'vaults', String(id)));
const saveVault = (id, v) => redis('HSET', 'vaults', String(id), JSON.stringify(v));

// One job at a time per key, across every running copy of the server.
async function locked(name, job) {
  const mine = randomUUID();
  for (let i = 0; !(await redis('SET', `lock:${name}`, mine, 'NX', 'EX', 60)); i++) {
    if (i > 60) throw new Error('The server is busy, try again');
    await new Promise((r) => setTimeout(r, 500));
  }
  try {
    return await job();
  } finally {
    if ((await redis('GET', `lock:${name}`)) === mine) await redis('DEL', `lock:${name}`);
  }
}

const addr = (a) => new Address(a).toScVal();
const u32 = (n) => nativeToScVal(Number(n), {type: 'u32'});
const i128 = (n) => nativeToScVal(BigInt(n), {type: 'i128'});

// The server is the source of every transaction and pays its fee.
async function draft(op, source = serverKey.publicKey()) {
  const account = await soroban.getAccount(source);
  return new TransactionBuilder(account, {fee: BASE_FEE, networkPassphrase: Networks.TESTNET})
    .addOperation(op).setTimeout(120).build();
}

// One transaction at a time per signing account, so sequence numbers do not collide.
function submit(op, signer = serverKey) {
  return locked(signer.publicKey(), async () => {
    const tx = await soroban.prepareTransaction(await draft(op, signer.publicKey()));
    tx.sign(signer);
    const sent = await soroban.sendTransaction(tx);
    if (sent.status !== 'PENDING') throw new Error(`Transaction not accepted: ${sent.status}`);
    const done = await soroban.pollTransaction(sent.hash, {attempts: 30});
    if (done.status !== 'SUCCESS') throw new Error(`Transaction ${done.status}`);
    return {result: done.returnValue ? scValToNative(done.returnValue) : null, hash: sent.hash, ledger: done.ledger};
  });
}

// A player's signature must be their own, never the server's source account.
function playerAuth(entries, player) {
  return entries.map((b64) => {
    const entry = xdr.SorobanAuthorizationEntry.fromXDR(b64, 'base64');
    const creds = entry.credentials.address ?? entry.credentials.addressV2;
    if (!creds || (player && Address.fromScAddress(creds.address).toString() !== player)) throw new Error('Wrong signer');
    return entry;
  });
}

// Reads any number of vaults from the ledger in one request.
async function views(ids) {
  if (!ids.length) return new Map();
  const keys = ids.map((id) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: new Address(CONTRACT_ID).toScAddress(),
    key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Vault'), u32(id)]),
    durability: xdr.ContractDataDurability.persistent,
  })));
  const {entries} = await soroban.getLedgerEntries(...keys);
  return new Map(entries.map((e) => {
    const data = e.val.contractData;
    return [String(scValToNative(data.key)[1]), scValToNative(data.val)];
  }));
}

// Vaults that open only after you have cracked this many others.
const NEEDS = {'Vanta Mansion (3 floors)': 1, 'The Citadel ★★★': 2, 'Meridian Skyscraper (5 floors)': 3};
const nameOf = (v) => JSON.parse(decodeURIComponent(Buffer.from(v.code, 'base64').toString())).name;

export const routes = {
  async 'GET /api/balance'(_, url) {
    const who = url.searchParams.get('address');
    if (!process.env.TOKEN_ID || !StrKey.isValidContract(who)) return {balance: null};
    const sim = await soroban.simulateTransaction(await draft(new Contract(process.env.TOKEN_ID).call('balance', addr(who))));
    if (!rpc.Api.isSimulationSuccess(sim)) throw new Error('Could not read balance');
    return {balance: String(scValToNative(sim.result.retval))};
  },

  // Home page counter. A browser is counted once; 97 is the starting figure.
  async 'POST /api/visit'({fresh}) {
    if (fresh === true) await redis('HINCRBY', 'counter', 'in', 1);
    const [came, out] = await Promise.all([redis('HGET', 'counter', 'in'), redis('HGET', 'counter', 'out')]);
    return {in: 97 + Number(came ?? 0), out: Number(out ?? 0)};
  },

  async 'GET /api/vaults'() {
    const flat = (await redis('HGETALL', 'vaults')) ?? [];
    const all = flat.flatMap((x, i) => (i % 2 ? [] : [[x, JSON.parse(flat[i + 1])]]));
    const chain = await views(all.map(([id]) => id));
    return all.filter(([id]) => chain.has(id)).map(([id, v]) => {
      const c = chain.get(id);
      return {id: Number(id), builder: c.builder, pot: String(c.pot), fee: String(c.fee), open: c.open,
        raid: c.raid[0] ? {id: c.raid[0].id, deadline: Number(c.raid[0].deadline)} : null, stats: v.stats,
        name: JSON.parse(decodeURIComponent(Buffer.from(v.code, 'base64').toString())).name, crackedBy: v.crackedBy ?? null, needs: NEEDS[nameOf(v)] ?? 0};
    });
  },

  // Creates a player's smart account. Only the kit's account contract is allowed.
  async 'POST /api/account'({func, auth}) {
    const host = xdr.HostFunction.fromXDR(func, 'base64');
    const wasm = host.createContractV2?.executable?.wasmHash;
    if (!wasm || Buffer.from(wasm.value).toString('hex') !== ACCOUNT_WASM_HASH) throw new Error('Not a smart account deployment');
    const {hash, ledger} = await submit(Operation.invokeHostFunction({func: host, auth: playerAuth(auth)}));
    return {hash, ledger}; // the browser needs these to verify the new account
  },

  // Free play money: 20 TUSD per account, once an hour. The issuer mints it.
  async 'POST /api/drip'({to}) {
    const {TOKEN_ID, ISSUER_SECRET} = process.env;
    if (!TOKEN_ID || !ISSUER_SECRET) throw new Error('No test token is set up');
    if (!StrKey.isValidContract(to)) throw new Error('Connect a smart account first');
    // Claimed first with a one-hour expiry, so two quick taps mint once.
    if (!(await redis('SET', `drip:${to}`, '1', 'NX', 'EX', 3600))) throw new Error('You can get more in an hour');
    try {
      await submit(new Contract(TOKEN_ID).call('mint', addr(to), i128(200_000_000)), Keypair.fromSecret(ISSUER_SECRET));
    } catch (e) {
      await redis('DEL', `drip:${to}`);
      throw e;
    }
    return {};
  },

  async 'POST /api/tx'({fn, source, vaultId, pot, fee, code, raidId}) {
    if (!StrKey.isValidContract(source)) throw new Error('Connect a smart account first');
    let args;
    const meta = {fn, vaultId, source};
    if (fn === 'create_vault') {
      const layout = JSON.parse(decodeURIComponent(Buffer.from(code, 'base64').toString()));
      if (layout.tiles?.length !== 255) throw new Error('Bad layout');
      if (BigInt(fee) * 10n < BigInt(pot) || BigInt(fee) * 5n > BigInt(pot)) throw new Error('Fee must be 10–20% of the pot');
      const salt = randomBytes(32);
      const hash = createHash('sha256').update(salt).update(code).digest();
      Object.assign(meta, {code, salt: salt.toString('hex')});
      args = [addr(source), i128(pot), i128(fee), nativeToScVal(hash, {type: 'bytes'})];
    } else if (fn === 'start_raid') {
      if (!(await vaultById(vaultId))) throw new Error('Unknown vault');
      const need = NEEDS[nameOf(await vaultById(vaultId))] ?? 0;
      const all = (await redis('HGETALL', 'vaults')) ?? [];
      const cracked = all.filter((x, n) => n % 2 && JSON.parse(x).crackedBy === source).length;
      if (cracked < need) throw new Error(`Crack ${need} other vault${need > 1 ? 's' : ''} to unlock this one`);
      args = [addr(source), u32(vaultId)];
    } else if (fn === 'close_vault') args = [u32(vaultId)];
    else if (fn === 'refund_raid') args = [u32(vaultId), u32(raidId)];
    else throw new Error('Not allowed');
    const sim = await soroban.simulateTransaction(await draft(contract.call(fn, ...args)));
    if (!rpc.Api.isSimulationSuccess(sim)) throw new Error(sim.error ?? 'Simulation failed');
    const id = randomUUID();
    // Arguments are stored as XDR so another server copy can rebuild the call.
    await redis('SET', `pending:${id}`, JSON.stringify({...meta, args: args.map((a) => a.toXDR('base64'))}), 'EX', 300);
    return {id, entries: (sim.result.auth ?? []).map((e) => e.toXDR('base64')), expiration: sim.latestLedger + 60};
  },

  async 'POST /api/submit'({id, entries}) {
    const meta = await json(redis('GETDEL', `pending:${id}`));
    if (!meta) throw new Error('Request expired, try again');
    const {result} = await submit(Operation.invokeContractFunction({
      contract: CONTRACT_ID, function: meta.fn, args: meta.args.map((a) => xdr.ScVal.fromXDR(a, 'base64')), auth: playerAuth(entries, meta.source),
    }));
    if (meta.fn === 'create_vault') {
      await saveVault(result, {code: meta.code, salt: meta.salt, stats: {raids: 0, fails: 0, best: null}});
      return {vaultId: result};
    }
    if (meta.fn === 'start_raid') {
      const token = randomUUID();
      await redis('SET', `raid:${token}`, JSON.stringify({vaultId: meta.vaultId, raidId: result, raider: meta.source, started: Date.now()}), 'EX', 3600);
      // The layout is sent only after the fee is on chain.
      return {token, code: (await vaultById(meta.vaultId)).code};
    }
    return {};
  },

  async 'POST /api/result'({token, won}) {
    const r = await json(redis('GETDEL', `raid:${token}`));
    if (!r) throw new Error('No such raid');
    const seconds = Math.round((Date.now() - r.started) / 1000);
    // Basic sanity check only: the browser's word is trusted.
    const win = won === true && seconds >= 5 && seconds <= 600;
    await submit(contract.call('settle_raid', u32(r.vaultId), u32(r.raidId), nativeToScVal(win)));
    await locked(`vault:${r.vaultId}`, async () => {
      const v = await vaultById(r.vaultId);
      v.stats.raids += 1;
      if (!win) v.stats.fails += 1;
      else if (v.stats.best === null || seconds < v.stats.best) v.stats.best = seconds;
      if (win) v.crackedBy = r.raider;
      if (win) await redis('HINCRBY', 'counter', 'out', 1);
      await saveVault(r.vaultId, v);
    });
    return {won: win};
  },
};

export async function handle(req, res, path) {
  const reply = (status, body) => res.writeHead(status, {'content-type': 'application/json'}).end(JSON.stringify(body));
  const url = new URL(req.url, 'http://game');
  const route = routes[`${req.method} ${path.split('?')[0]}`];
  if (!route) return reply(404, {error: 'Not found'});
  try {
    let body = req.body; // Vercel reads it for us
    if (body === undefined) {
      body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 50_000) throw new Error('Too large');
      }
    }
    reply(200, await route(typeof body === 'string' ? JSON.parse(body || '{}') : body, url));
  } catch (e) {
    console.error(e);
    reply(400, {error: e.message});
  }
}
