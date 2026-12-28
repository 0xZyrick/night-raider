import {handle} from '../server/core.mjs';

export default function handler(req, res) {
  const url = new URL(req.url, 'http://game');
  const name = url.searchParams.get('route') ?? url.pathname.replace(/^\/api\//, '');
  return handle(req, res, `/api/${name}`);
}
