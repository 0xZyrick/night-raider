// Upstash Redis when its variables are set (Vercel); a local JSON file otherwise.
import {readFileSync, writeFileSync} from 'node:fs';

const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const key = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
if (process.env.VERCEL && !url) throw new Error('Connect an Upstash Redis database to this Vercel project');
const FILE = new URL('./data.json', import.meta.url);

async function upstash(...cmd) {
  const res = await fetch(url, {method: 'POST', headers: {authorization: `Bearer ${key}`}, body: JSON.stringify(cmd)});
  const out = await res.json();
  if (out.error) throw new Error(out.error);
  return out.result;
}

// The few Redis commands the game uses.
function local(op, k, ...a) {
  let db = {};
  try { db = JSON.parse(readFileSync(FILE, 'utf8')); } catch { /* first run */ }
  const item = db[k] && !(db[k].until < Date.now()) ? db[k] : undefined;
  let out = null;
  if (op === 'GET' || op === 'GETDEL') out = item?.v ?? null;
  if (op === 'DEL' || op === 'GETDEL') delete db[k];
  if (op === 'HGETALL') out = Object.entries(item?.v ?? {}).flat();
  if (op === 'HGET') out = item?.v[a[0]] ?? null;
  if (op === 'HINCRBY') { out = Number(item?.v[a[0]] ?? 0) + Number(a[1]); db[k] = {v: {...item?.v, [a[0]]: out}}; }
  if (op === 'HSET') db[k] = {v: {...item?.v, [a[0]]: a[1]}};
  if (op === 'SET' && !(a.includes('NX') && item)) {
    const ex = a.indexOf('EX');
    db[k] = {v: a[0], until: ex > 0 ? Date.now() + a[ex + 1] * 1000 : undefined};
    out = 'OK';
  }
  writeFileSync(FILE, JSON.stringify(db));
  return out;
}

export const redis = url ? upstash : async (...cmd) => local(...cmd);
