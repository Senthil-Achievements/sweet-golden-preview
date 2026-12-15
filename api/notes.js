const { neon } = require('@neondatabase/serverless');

function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not configured');
  return neon(url);
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'object') return req.body;
  try {
    return JSON.parse(req.body);
  } catch (_) {
    return {};
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    try {
      const sql = getSql();
      const rows = await sql`
        SELECT id, name, connection, message AS text, created_at
        FROM community_notes
        WHERE approved = TRUE
        ORDER BY created_at DESC
        LIMIT 60
      `;
      const notes = rows.map(r => ({
        id: Number(r.id),
        name: r.name,
        connection: r.connection || '',
        text: r.text,
        createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now()
      }));
      return res.status(200).json({ notes });
    } catch (err) {
      console.error('GET /api/notes error:', err.message);
      return res.status(500).json({ error: 'Unable to load community notes right now.' });
    }
  }

  if (req.method === 'POST') {
    try {
      const body = parseBody(req);
      if (typeof body._gotcha === 'string' && body._gotcha.trim()) {
        return res.status(200).json({ ok: true, ignored: true });
      }

      const name = String(body.name || '').trim().slice(0, 50);
      const connection = String(body.connection || '').trim().slice(0, 60);
      const message = String(body.message || '').trim().slice(0, 400);
      const consent = body.consent === true;

      if (!name) return res.status(400).json({ error: 'Please add your name or initials.' });
      if (message.length < 5) return res.status(400).json({ error: 'Please share a short note before sending.' });
      if (!consent) return res.status(400).json({ error: 'Permission to display your note is required.' });

      const sql = getSql();
      const inserted = await sql`
        INSERT INTO community_notes (name, connection, message, approved)
        VALUES (${name}, ${connection}, ${message}, TRUE)
        RETURNING id, name, connection, message AS text, created_at
      `;
      const row = inserted[0];
      return res.status(201).json({
        ok: true,
        note: {
          id: Number(row.id),
          name: row.name,
          connection: row.connection || '',
          text: row.text,
          createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now()
        }
      });
    } catch (err) {
      console.error('POST /api/notes error:', err.message);
      return res.status(500).json({ error: 'Unable to save your note right now.' });
    }
  }

  res.setHeader('Allow', 'GET, POST, OPTIONS');
  return res.status(405).json({ error: 'Method not allowed' });
};
