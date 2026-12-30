// Fills the board with 45 house vaults on testnet.
import {createHash, randomBytes} from 'node:crypto';
import {rmSync} from 'node:fs';
import {redis} from './store.mjs';
import {houseLayouts, extraLayouts, buildingLayouts} from './layouts.mjs';
import {build} from 'esbuild';
import {Address, BASE_FEE, Contract, Keypair, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative} from '@stellar/stellar-sdk';

const {CONTRACT_ID, HOUSE_SECRET} = process.env;
if (!CONTRACT_ID || !HOUSE_SECRET) throw new Error('Put CONTRACT_ID and HOUSE_SECRET in .env');

const tmp = new URL('./.layouts.mjs', import.meta.url);
await build({entryPoints: ['vaultData.ts'], bundle: true, platform: 'node', format: 'esm', packages: 'external', jsx: 'automatic', outfile: tmp.pathname, logLevel: 'error'});
const {CAMPAIGN_VAULTS: base} = await import(tmp.href);
rmSync(tmp);

const soroban = new rpc.Server('https://soroban-testnet.stellar.org');
const contract = new Contract(CONTRACT_ID);
const house = Keypair.fromSecret(HOUSE_SECRET);

async function call(fn, args) {
  const account = await soroban.getAccount(house.publicKey());
  return new TransactionBuilder(account, {fee: BASE_FEE, networkPassphrase: Networks.TESTNET})
    .addOperation(contract.call(fn, ...args)).setTimeout(120).build();
}

// Names that are still open are left alone, so this can be re-run to refill the board.
const live = new Set();
const flat = (await redis('HGETALL', 'vaults')) ?? [];
for (let i = 0; i < flat.length; i += 2) {
  const [id, v] = [flat[i], JSON.parse(flat[i + 1])];
  const sim = await soroban.simulateTransaction(await call('get_vault', [nativeToScVal(Number(id), {type: 'u32'})]));
  if (rpc.Api.isSimulationSuccess(sim) && scValToNative(sim.result.retval).open) {
    live.add(JSON.parse(decodeURIComponent(Buffer.from(v.code, 'base64').toString())).name);
  }
}

for (const [i, {name, pot, vault: layout}] of [...houseLayouts(base), ...extraLayouts(base), ...buildingLayouts(base)].entries()) {
  if (live.has(name)) continue;
  const vault = {...layout, id: `house-${i}`, name, difficulty: 'CUSTOM', checksum: `house-${i}-${Date.now()}`};
  const code = Buffer.from(encodeURIComponent(JSON.stringify(vault))).toString('base64');
  const salt = randomBytes(32);
  const hash = createHash('sha256').update(salt).update(code).digest();
  const i128 = (usdc) => nativeToScVal(BigInt(Math.round(usdc * 1e7)), {type: 'i128'});
  const tx = await soroban.prepareTransaction(await call('create_vault',
    [new Address(house.publicKey()).toScVal(), i128(pot), i128(pot * 0.15), nativeToScVal(hash, {type: 'bytes'})]));
  tx.sign(house);
  const sent = await soroban.sendTransaction(tx);
  const done = await soroban.pollTransaction(sent.hash, {attempts: 30});
  if (done.status !== 'SUCCESS') throw new Error(`${name}: ${done.status}. Does the house have enough TUSD?`);
  await redis('HSET', 'vaults', String(scValToNative(done.returnValue)), JSON.stringify({code, salt: salt.toString('hex'), stats: {raids: 0, fails: 0, best: null}}));
  console.log(`Opened ${name} with $${pot}`);
}
