// Database helper CLI.
//
//   node server/db-cli.mjs migrate          create/verify tables (safe to re-run)
//   node server/db-cli.mjs stats            row counts per table
//   node server/db-cli.mjs export <file>    write the whole dataset to a JSON file
//   node server/db-cli.mjs import <file>    load a JSON dataset into the database
//
// Uses DATABASE_URL when set, otherwise the local JSON file (server/db.json).
import fs from 'node:fs';
import { openStore, COLLECTIONS } from './store.mjs';

const [cmd, arg] = process.argv.slice(2);

const store = await openStore({ jsonPath: new URL('./db.json', import.meta.url).pathname });

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

async function main() {
  if (!cmd || !['migrate', 'stats', 'export', 'import'].includes(cmd)) {
    fail('usage: node server/db-cli.mjs <migrate|stats|export|import> [file]');
  }

  await store.init();
  const db = await store.load();

  if (cmd === 'migrate') {
    console.log(`store: ${store.kind}`);
    for (const [key] of COLLECTIONS) console.log(`  ${key}: ${(db[key] || []).length} rows`);
    console.log(`  tokens: ${Object.keys(db.tokens || {}).length}`);
    console.log('schema ready.');
    return;
  }

  if (cmd === 'stats') {
    console.log(`store: ${store.kind}`);
    for (const [key] of COLLECTIONS) console.log(`  ${key}: ${(db[key] || []).length}`);
    console.log(`  tokens: ${Object.keys(db.tokens || {}).length}`);
    return;
  }

  if (cmd === 'export') {
    if (!arg) fail('usage: node server/db-cli.mjs export <file>');
    fs.writeFileSync(arg, JSON.stringify(db, null, 2));
    console.log(`exported to ${arg}`);
    return;
  }

  if (cmd === 'import') {
    if (!arg) fail('usage: node server/db-cli.mjs import <file>');
    if (!fs.existsSync(arg)) fail(`no such file: ${arg}`);
    const incoming = JSON.parse(fs.readFileSync(arg, 'utf8'));

    // /api/bootstrap strips password hashes. Importing it would create accounts
    // nobody can sign in to, so refuse instead of half-restoring.
    const users = Array.isArray(incoming.users) ? incoming.users : [];
    const broken = users.filter((u) => !u.salt || !u.hash);
    if (broken.length) {
      fail(
        `refusing to import: ${broken.length} user record(s) have no password hash.\n` +
        'That file came from /api/bootstrap (sanitized). Use the server\'s db.json backup instead.',
      );
    }

    const next = { ...db };
    for (const [key] of COLLECTIONS) {
      if (Array.isArray(incoming[key])) next[key] = incoming[key];
    }
    if (incoming.tokens && typeof incoming.tokens === 'object') next.tokens = incoming.tokens;

    await store.persist(next);
    for (const [key] of COLLECTIONS) console.log(`  ${key}: ${(next[key] || []).length}`);
    console.log(`imported into ${store.kind}.`);
    return;
  }
}

try {
  await main();
} finally {
  await store.close();
}
