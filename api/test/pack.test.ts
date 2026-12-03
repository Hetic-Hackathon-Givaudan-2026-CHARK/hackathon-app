// Le pack embarqué est le fichier livré par l'équipe Data, à l'octet près
// (ADR 0027) : son empreinte SHA-256 est celle qu'elle publie pour la
// version 1.3 (#108). Pour passer à une nouvelle version : remplacer le fichier,
// puis mettre à jour la version et l'empreinte ici et dans l'ADR 0027.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { dataPack } from '../src/pack.ts';

const FILE = resolve(
  import.meta.dirname,
  '../../docs/contrats/chark_data_pack.json',
);
const VERSION = '1.3';
const SHA256 =
  '8a33770a99bf430d6970bffbdd4ec677fb5a64482d9fd9ef0b3156e334f1bd46';

test('le pack est le fichier 1.3 de l’équipe Data, à l’octet près', () => {
  const hash = createHash('sha256').update(readFileSync(FILE)).digest('hex');
  assert.equal(hash, SHA256);
});

test('le pack se charge, avec sa version et ses recherches précalculées', () => {
  const pack = dataPack();
  assert.ok(pack);
  assert.equal(pack.pack_version, VERSION);
  assert.equal(pack.changelog.at(-1)?.version, VERSION);
  assert.equal(pack.search_cache.length, 362);
  assert.ok(
    pack.search_cache.every(
      ({ domain }) => domain === 'dairy_aroma' || domain === 'fragrance',
    ),
  );
});
