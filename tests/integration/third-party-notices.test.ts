import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

it.each(['yellow-core', 'yellow-docs', 'yellow-review'])(
  '%s attribution tables point to shipped files',
  (plugin) => {
    const root = join(__dirname, '../../plugins', plugin);
    const notice = readFileSync(join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');
    const rows = [...notice.matchAll(/^\|\s*`([^`]+)`\s*\|/gm)];
    expect(rows.length).toBeGreaterThan(0);
    for (const [, file] of rows) {
      expect(statSync(join(root, file)).isFile(), file).toBe(true);
    }
  }
);
