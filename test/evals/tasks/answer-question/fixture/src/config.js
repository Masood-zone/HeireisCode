import fs from 'node:fs';
const defaults = JSON.parse(fs.readFileSync(new URL('../config/defaults.json', import.meta.url)));

export const port = Number(process.env.PORT) || defaults.server.basePort + defaults.server.offset;
export const dbPort = Number(process.env.DB_PORT) || defaults.db.port;
