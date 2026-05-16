const Database = require('better-sqlite3');
const { mkdirSync } = require('node:fs');
const { dirname, join } = require('node:path');

const VECTOR_DB_PATH = join(process.cwd(), 'data', 'vector-memory.sqlite');

function ensureSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS records (
      id          TEXT PRIMARY KEY,
      kind        TEXT NOT NULL,
      title       TEXT NOT NULL,
      content     TEXT NOT NULL,
      embedding   TEXT NOT NULL,
      tags        TEXT NOT NULL,
      createdAt   TEXT NOT NULL,
      metadata    TEXT NOT NULL,
      paperId     TEXT,
      paperTitle  TEXT,
      provider    TEXT,
      query       TEXT,
      resultCount INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_records_kind
      ON records(kind);
    CREATE INDEX IF NOT EXISTS idx_records_paper_id
      ON records(paperId);
    CREATE INDEX IF NOT EXISTS idx_records_created_at
      ON records(createdAt DESC);
  `);
}

function initDb() {
  mkdirSync(dirname(VECTOR_DB_PATH), { recursive: true });
  const db = new Database(VECTOR_DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  ensureSchema(db);
  return db;
}

const db = initDb();

process.on('message', async (msg) => {
  try {
    const { id, cmd, args } = msg;
    if (cmd === 'insert') {
      const r = args[0];
      const stmt = db.prepare(`INSERT OR REPLACE INTO records (
        id, kind, title, content, embedding, tags, createdAt, metadata,
        paperId, paperTitle, provider, query, resultCount
      ) VALUES (@id,@kind,@title,@content,@embedding,@tags,@createdAt,@metadata,@paperId,@paperTitle,@provider,@query,@resultCount)`);
      stmt.run({
        id: r.id,
        kind: r.kind,
        title: r.title,
        content: r.content,
        embedding: JSON.stringify(r.embedding),
        tags: JSON.stringify(r.tags),
        createdAt: r.createdAt,
        metadata: JSON.stringify(r.metadata || {}),
        paperId: (r.metadata || {}).paperId || null,
        paperTitle: (r.metadata || {}).paperTitle || null,
        provider: (r.metadata || {}).provider || null,
        query: (r.metadata || {}).query || null,
        resultCount: (r.metadata || {}).resultCount || null,
      });
      process.send({ id, ok: true });
      return;
    }

    if (cmd === 'selectAll') {
      const rows = db.prepare('SELECT * FROM records ORDER BY createdAt DESC').all();
      process.send({ id, ok: true, rows });
      return;
    }

    if (cmd === 'findFavoriteByPaperId') {
      const paperId = args[0];
      const row = db.prepare('SELECT * FROM records WHERE kind = ? AND paperId = ? LIMIT 1').get('favorite', paperId);
      process.send({ id, ok: true, row });
      return;
    }

    if (cmd === 'deleteById') {
      const idToDelete = args[0];
      db.prepare('DELETE FROM records WHERE id = ?').run(idToDelete);
      process.send({ id, ok: true });
      return;
    }

    process.send({ id, ok: false, error: 'unknown command' });
  } catch (err) {
    const id = msg && msg.id;
    process.send({ id, ok: false, error: String(err && err.message ? err.message : err) });
  }
});
