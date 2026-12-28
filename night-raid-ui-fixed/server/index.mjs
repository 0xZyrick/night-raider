// Local development server. On Vercel, api/index.mjs serves the same routes.
import http from 'node:http';
import {handle} from './core.mjs';

http.createServer((req, res) => handle(req, res, req.url)).listen(8787, '127.0.0.1', () => console.log('Game server on 8787'));
