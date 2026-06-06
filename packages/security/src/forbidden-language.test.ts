import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanForbiddenLanguage } from './index.js';

const uiFiles = [
  'apps/web/src/App.vue',
  'apps/web/src/stores/platform.ts',
  'apps/admin/src/App.vue',
  'apps/admin/src/stores/admin.ts'
];

describe('UI non-advisory language guard', () => {
  it('keeps app surfaces free of forbidden trading language', () => {
    const matches = uiFiles.flatMap((file) => {
      const text = readFileSync(join(process.cwd(), file), 'utf8');
      return scanForbiddenLanguage(text).map((term) => `${file}:${term}`);
    });

    expect(matches).toEqual([]);
  });
});
