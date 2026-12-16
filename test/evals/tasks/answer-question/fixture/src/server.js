import http from 'node:http';
import { port } from './config.js';

http.createServer((req, res) => res.end('ok')).listen(port);
