import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { it } from 'vitest';

const CLIENT_DIR = path.resolve(import.meta.dirname, '../src/client');

/** Единственный файл, которому можно брать картинки предметов у приложения */
const HOST_IMAGE_MODULE = path.join('composables', 'hostItemImage.ts');

/** Именованный импорт картинок предметов из модулей приложения */
const HOST_IMAGE_IMPORT =
  /import\s*\{[^}]*\b(?:ItemImage|ItemImageField|useItemImageUrl)\b[^}]*\}\s*from\s*'@\/shared_ui/;

it('host item images are taken only through the version-aware module', () => {
  const offenders = readdirSync(CLIENT_DIR, { recursive: true })
    .filter((file) => /\.(?:ts|vue)$/.test(file) && file !== HOST_IMAGE_MODULE)
    .filter((file) =>
      HOST_IMAGE_IMPORT.test(readFileSync(path.join(CLIENT_DIR, file), 'utf8')),
    );

  assert.deepEqual(offenders, []);
});
