// ভাড়ার খাতা: keeps the online ledger's database awake.
// Supabase pauses a free project after about a week with little use, and nobody can sign in until the owner resumes it.
// Vercel calls this address three times a day (the "crons" in vercel.json). Each call puts a few harmless questions to
// the database as a visitor who is not signed in, so the ledger itself is never read or changed.
// It takes no input and returns only status numbers. The database's address and its publishable key are read from the
// page itself (index.html), so they are kept in one place; no secret key is used or needed.
const fs = require('fs');
const path = require('path');

const MIN_GAP = 60 * 1000; // calls closer together than this get the last answer instead of asking the database again
let last = null;

function settings() {
  const page = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
  const pick = name => (new RegExp('const ' + name + " = '([^']+)';").exec(page) || [])[1];
  const url = pick('SB_URL'), key = pick('SB_KEY');
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url || '') || !key) throw new Error('database address not found in index.html');
  return { url, key };
}

async function ask(url, key, where, body) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(url + where, {
      method: body ? 'POST' : 'GET',
      headers: Object.assign({ apikey: key }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
      signal: stop.signal
    });
    await r.text();
    return r.status;
  } catch (e) {
    return 0; // no answer
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.status(405).json({ ok: false }); return; }
  if (last && Date.now() - last.t < MIN_GAP) { res.status(last.ok ? 200 : 503).json({ ok: last.ok, answers: last.answers, repeated: true }); return; }
  let answers;
  try {
    const { url, key } = settings();
    answers = await Promise.all([
      ask(url, key, '/rest/v1/ledger_docs?select=id&limit=1'),         // refused by the database (401): only signed-in people may read
      ask(url, key, '/rest/v1/ledger_viewers?select=owner_id&limit=1'), // the same
      ask(url, key, '/storage/v1/bucket'),                              // an empty list (200)
      ask(url, key, '/auth/v1/token?grant_type=refresh_token', { refresh_token: 'keep-awake00' }) // a sign-in that does not exist (400)
    ]);
  } catch (e) {
    console.error('keep-awake:', e.message);
    res.status(500).json({ ok: false });
    return;
  }
  // any answer below 500 means the database was reached
  const ok = answers.every(s => s > 0 && s < 500);
  if (!ok) console.error('keep-awake: the database did not answer', answers.join(' '));
  last = { t: Date.now(), ok, answers };
  res.status(ok ? 200 : 503).json({ ok, answers });
};
