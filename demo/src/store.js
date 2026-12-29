// Same names the screens used before, now backed by the Earmarked contract on testnet.
import "./polyfill";
import { Address, StrKey, contract, scValToNative } from "@stellar/stellar-sdk";
import { Earmarked, actionsFor, explain, usdc, formatUsdc, raised } from "earmarked";
import { SmartAccountKit, IndexedDBStorage } from "smart-account-kit";

const em = Earmarked.testnet();
const { rpcUrl, networkPassphrase, tokenId, contractId, source } = em.config;
const kit = new SmartAccountKit({
  rpcUrl, networkPassphrase,
  accountWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  webauthnVerifierAddress: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  relayerUrl: `${location.origin}/relayer`,
  storage: new IndexedDBStorage(),
});

const load = (k, d) => JSON.parse(localStorage.getItem(`em.${k}`) ?? "null") ?? d;
const save = (k, v) => localStorage.setItem(`em.${k}`, JSON.stringify(v));
const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const linked = new URLSearchParams(location.search).get("lock");
if (/^\d+$/.test(linked ?? "")) save("locks", [...new Set([linked, ...load("locks", [])])]);

// A ready-made payee, so a first-time visitor can try the whole flow alone.
function withDemoSchool(saved) {
  const id = "CDZAISDYZLV7WT6RFD7AX2UUQL2HWNE4LXTFOSDC4ZHUBT2KMWAK6CFL";
  if (saved.some((c) => c.id === id)) return saved;
  return [{ id, address: id, name: "Demo School", type: "school", tone: "green", initials: "DS",
    sub: "Test wallet for trying the demo", statLabel: "Built in", stat: "Testnet only" }, ...saved];
}

export const state = {
  user: { name: "You", initials: "Y", address: "", device: "This device’s passkey" },
  balance: 0, contacts: withDemoSchool(load("contacts", [])), locks: [], activity: [],
};
const subs = new Set();
export const subscribe = (fn) => subs.add(fn);
export const getState = () => state;
export const commit = () => subs.forEach((fn) => fn());

export function contactById(id) {
  return state.contacts.find((c) => c.id === id) ?? {
    id, address: id, name: short(id), type: "school", tone: "blue", initials: id.slice(1, 3),
  };
}

export function addContact(name, address, type) {
  new Address(address); // throws if it is not an address
  state.contacts.push({
    id: address, address, name, type, tone: "green", initials: name.slice(0, 2).toUpperCase(),
    sub: type === "school" ? "Saved on this device" : "Family", statLabel: "Saved", stat: "On this device",
  });
  save("contacts", state.contacts);
  commit();
}

async function balanceOf(wallet) {
  const tx = await contract.AssembledTransaction.build({
    contractId: tokenId, rpcUrl, networkPassphrase, publicKey: source, method: "balance",
    args: [new Address(wallet).toScVal()], parseResultXdr: (v) => scValToNative(v),
  });
  return Number(tx.result) / 1e7;
}

const date = (s) => new Date(Number(s) * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export async function refresh() {
  const me = state.user.address;
  if (!me) return;
  state.balance = await balanceOf(me);
  const txs = load("tx", {});
  const found = await Promise.all(load("locks", []).map(async (id) => {
    try {
      const l = await em.getLock(BigInt(id));
      const funded = Number(formatUsdc(raised(l))), target = Number(formatUsdc(l.target));
      return {
        id: Number(id), raw: l, fee: l.label, contactId: l.payee, funded, target,
        status: l.released ? "paid" : "collecting", bar: l.released ? "green" : "blue",
        deadline: date(l.deadline) + (!l.released && Number(l.deadline) * 1000 < Date.now() ? " (passed)" : ""), tx: txs[id] ?? null, paidOn: l.released ? "See the transaction" : null,
        releasedById: l.releaser === me ? "you" : l.releaser,
        releasedBy: l.releaser === me ? "You" : contactById(l.releaser).name,
        invite: `${location.origin}/?lock=${id}`,
        contributions: Object.entries(l.shares).map(([owner, v]) => ({
          contactId: owner === me ? "you" : owner, amount: Number(formatUsdc(v)),
          who: owner === me ? "You" : contactById(owner).name,
          initials: owner === me ? "Y" : contactById(owner).initials,
        })),
      };
    } catch { return null; } // not on this contract
  }));
  state.locks = found.filter(Boolean);
  // Re-draw only when something changed, so open menus aren't closed for nothing.
  const now = JSON.stringify([me, state.balance, state.locks], (_, v) => (typeof v === "bigint" ? String(v) : v));
  if (now !== drawn) { drawn = now; commit(); }
}
let drawn = "";

// Other people change locks too, so look again every 10 seconds and when the tab is reopened.
const look = () => {
  if (!document.hidden && !document.querySelector("dialog, .overlay")) refresh().catch(() => {});
};
setInterval(look, 10_000);
document.addEventListener("visibilitychange", look);

export async function signIn(create) {
  if (create) {
    const made = await kit.createWallet("Earmarked for Education", `user-${Date.now()}`, { autoSubmit: true });
    if (made.submitResult && !made.submitResult.success) throw explain(made.submitResult.error.message);
    state.user.address = made.contractId;
  } else {
    const found = await kit.connectWallet({ fresh: true, prompt: true });
    if (!found) throw new Error("No wallet found. Create one first.");
    state.user.address = found.contractId;
  }
  await refresh();
}

export async function restore() {
  const found = await kit.connectWallet().catch(() => null);
  if (found) { state.user.address = found.contractId; await refresh(); }
}

async function send(tx, step) {
  step?.("Approve with your passkey, then wait for testnet…");
  const result = await kit.signAndSubmit(tx);
  if (!result.success) throw explain(result.error.message);
  return result.hash;
}

export async function createLock({ fee, contactId, target, deadlineISO, together, releasedById }, step) {
  const me = state.user.address;
  const amount = usdc(target);
  const latest = Date.now() + 90 * 864e5 - 300e3; // a margin for the ledger's clock
  const tx = await em.createLock({
    opener: me, label: fee, payee: contactId, target: amount, first: together ? 0n : amount,
    releaser: releasedById === "you" ? me : releasedById,
    deadline: new Date(Math.min(new Date(`${deadlineISO}T23:59:59`).getTime(), latest)),
  });
  const hash = await send(tx, step);
  save("locks", [String(tx.result), ...load("locks", [])]);
  await refresh().catch(() => {}); // it succeeded even if reloading fails
  return { hash, invite: `${location.origin}/?lock=${tx.result}` };
}

export const actions = (lock) => actionsFor(lock.raw, state.user.address);

export async function act(lock, action, amount, step) {
  const id = BigInt(lock.id), me = state.user.address;
  const tx = action.type === "contribute" ? await em.contribute(id, me, usdc(amount))
    : action.type === "withdraw" ? await em.withdraw(id, me)
    : action.type === "release" ? await em.release(id)
    : await em.refund(id, action.owner);
  const hash = await send(tx, step);
  if (action.type === "release") save("tx", { ...load("tx", {}), [lock.id]: hash });
  await refresh().catch(() => {});
  return hash;
}

export { explain, formatUsdc, contractId };

export async function signOut() {
  await kit.disconnect();
  location.reload();
}

export const validAddress = (a) => StrKey.isValidEd25519PublicKey(a) || StrKey.isValidContract(a);

export async function getTestMoney() {
  const res = await fetch("/faucet", { method: "POST", body: JSON.stringify({ wallet: state.user.address }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "The test money service is not running");
  await refresh().catch(() => {});
}

/** Hides a lock in this browser only. It stays on the blockchain. */
export function removeLock(id) {
  save("locks", load("locks", []).filter((x) => x !== String(id)));
  // Otherwise a reload of its invite link would add it straight back.
  if (new URLSearchParams(location.search).get("lock") === String(id)) history.replaceState(null, "", location.pathname + location.hash);
  state.locks = state.locks.filter((l) => l.id !== id);
  commit();
}
