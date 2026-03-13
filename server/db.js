/**
 * VaultStream DB — plain JSON, no native deps.
 * Uses DATA_DIR env var when set (Render persistent disk),
 * otherwise falls back to <project_root>/data/  (local dev).
 */
const fs   = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR
  ? path.join(process.env.DATA_DIR, 'data')
  : path.join(__dirname, '..', 'data');

const DB_PATH = path.join(DATA_DIR, 'db.json');

const DEFAULT = () => ({
  users: [], content: [], codes: [], access: [], progress: []
});

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DB_PATH))  fs.writeFileSync(DB_PATH, JSON.stringify(DEFAULT(), null, 2));

function read() {
  try {
    const data = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    const def  = DEFAULT();
    for (const k of Object.keys(def)) if (!Array.isArray(data[k])) data[k] = def[k];
    return data;
  } catch { return DEFAULT(); }
}

function write(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

/** Read → apply fn → write, all synchronously. */
function update(fn) {
  const data = read();
  fn(data);
  write(data);
  return data;
}

module.exports = { read, write, update };
