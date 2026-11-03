import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import Database from 'better-sqlite3';

const host =
  process.env.BROWSER_HOST ||
  execFileSync('tailscale', ['ip', '-4'], { encoding: 'utf8' }).trim();
const port = Number(process.env.BROWSER_PORT || 8787);
if (!host || !Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('Invalid browser address');
const db = new Database(
  new URL('../../store/messages.db', import.meta.url).pathname,
  { readonly: true, fileMustExist: true },
);
db.pragma('query_only = ON');
const assets = new Map([
  [
    '/',
    [
      'text/html; charset=utf-8',
      readFileSync(new URL('index.html', import.meta.url)),
    ],
  ],
  [
    '/app.js',
    [
      'text/javascript; charset=utf-8',
      readFileSync(new URL('app.js', import.meta.url)),
    ],
  ],
  [
    '/style.css',
    [
      'text/css; charset=utf-8',
      readFileSync(new URL('style.css', import.meta.url)),
    ],
  ],
]);
const server = createServer((req, res) => {
  const send = (status, value, type = 'application/json; charset=utf-8') => {
    res.writeHead(status, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    res.end(
      type.startsWith('application/json') ? JSON.stringify(value) : value,
    );
  };
  if (
    req.headers.host !== `${host}:${port}` ||
    (req.headers.origin && req.headers.origin !== `http://${host}:${port}`)
  )
    return send(403, { error: 'Forbidden origin' });
  if (req.method !== 'GET') return send(405, { error: 'Read-only browser' });
  try {
    const url = new URL(req.url, `http://${host}:${port}`);
    if (assets.has(url.pathname)) {
      const [type, body] = assets.get(url.pathname);
      return send(200, body, type);
    }
    if (url.pathname === '/api/chats') {
      return send(
        200,
        db
          .prepare(
            `SELECT c.jid, c.name, c.channel, count(m.id) AS count
        FROM (SELECT jid, name, channel FROM chats UNION ALL
          SELECT DISTINCT chat_jid, chat_jid, NULL FROM messages WHERE chat_jid NOT IN (SELECT jid FROM chats)) c
        LEFT JOIN messages m ON m.chat_jid = c.jid GROUP BY c.jid ORDER BY max(m.timestamp) DESC`,
          )
          .all(),
      );
    }
    if (url.pathname !== '/api/messages')
      return send(404, { error: 'Not found' });
    const p = url.searchParams;
    const where = [],
      args = [];
    for (const [param, column] of [
      ['chat', 'm.chat_jid'],
      ['sender', 'm.sender'],
    ]) {
      if (p.get(param)) {
        where.push(`${column} = ?`);
        args.push(p.get(param));
      }
    }
    if (p.get('q')) {
      if (p.get('q').length > 500)
        return send(400, { error: 'Search is too long' });
      where.push(
        "(instr(lower(coalesce(m.content, '')), lower(?)) > 0 OR instr(lower(coalesce(m.sender_name, '')), lower(?)) > 0)",
      );
      args.push(p.get('q'), p.get('q'));
    }
    for (const [param, op] of [
      ['from', '>='],
      ['to', '<='],
    ]) {
      if (!p.get(param)) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.get(param)))
        return send(400, { error: 'Invalid date' });
      where.push(`substr(m.timestamp, 1, 10) ${op} ?`);
      args.push(p.get(param));
    }
    if (p.get('kind') === 'bot') where.push('m.is_bot_message = 1');
    if (p.get('kind') === 'human')
      where.push('coalesce(m.is_bot_message, 0) = 0');
    const page = Number(p.get('page') || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000)
      return send(400, { error: 'Invalid page' });
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const order = p.get('order') === 'asc' ? 'ASC' : 'DESC';
    const result = db.transaction(() => {
      const { total } = db
        .prepare(`SELECT count(*) AS total FROM messages m ${clause}`)
        .get(...args);
      const rows = db
        .prepare(
          `SELECT m.*, coalesce(c.name, m.chat_jid) AS chat_name FROM messages m
        LEFT JOIN chats c ON c.jid = m.chat_jid ${clause}
        ORDER BY m.timestamp ${order}, m.rowid ${order} LIMIT 200 OFFSET ?`,
        )
        .all(...args, (page - 1) * 200);
      return { total, page, pageSize: 200, rows };
    })();
    send(200, result);
  } catch (error) {
    console.error(error);
    send(500, { error: 'Could not read the database' });
  }
});
server.listen(port, host, () =>
  console.log(`Message browser: http://${host}:${port}`),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () =>
    server.close(() => {
      db.close();
      process.exit(0);
    }),
  );
