import { describe, expect, it, vi } from 'vitest';
import {
  compareVersions,
  getLatestReleaseNotes,
  getReleaseTrack,
} from '../../../js/libraries/os.version/version.js';
import { queryAllFiles } from '../../../js/libraries/os.media/media.js';

describe('os.version', () => {
  it('preserves prerelease ordering and rejects malformed versions', () => {
    expect(compareVersions('v1.2.3-rc.2+build', '1.2.3-rc.10')).toBe(-1);
    expect(compareVersions('1.2.3-rc', '1.2.3')).toBe(-1);
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0);
    expect(compareVersions('1.2', '1.2.0')).toBeNull();
  });

  it('normalizes and promotes the current release while preserving release-note fallback', () => {
    const app = {
      version: '2.0.0',
      version_history: [
        { version: '1.0.0', date: '2024-01-01', notes: ' older ' },
        { version: '2.0.0', notes: ' history ' },
        { version: 3, notes: 'ignored' },
      ],
    };
    expect(getReleaseTrack(app, ' manifest notes ').latest).toEqual({
      version: '2.0.0',
      date: '',
      notes: 'manifest notes',
    });
    expect(getLatestReleaseNotes({
      version: '2.0.0',
      versionHistory: [{ version: '2.0.0', notes: ' history ' }],
    })).toBe('history');
  });
});

describe('os.media', () => {
  it('pages to the first short result and hydrates records with filesystem data', () => {
    const mediaItems = Array.from({ length: 501 }, (_, index) => ({ id: `m${index}` }));
    const query = vi.fn(({ offset, limit }) => mediaItems.slice(offset, offset + limit));
    const fullRecord = { id: 'm0', name: 'full.png', content: new Uint8Array([1]) };
    const files = new Map([[fullRecord.id, fullRecord]]);

    const results = queryAllFiles('image', { query }, files);

    expect(query.mock.calls.map(([args]) => args)).toEqual([
      { type: 'image', limit: 500, offset: 0 },
      { type: 'image', limit: 500, offset: 500 },
    ]);
    expect(results).toHaveLength(501);
    expect(results[0]).toBe(fullRecord);
    expect(results[1]).toMatchObject({
      id: 'm1',
      type: 'file',
      content: null,
      parentId: null,
    });
  });

  it('caps scans at 5000 entries and fails clearly for missing or malformed stores', () => {
    const query = vi.fn(({ limit }) => Array.from({ length: limit }, (_, index) => ({ id: index })));
    expect(queryAllFiles('audio', { query })).toHaveLength(5000);
    expect(query).toHaveBeenCalledTimes(10);
    expect(() => queryAllFiles('audio', null)).toThrow('NovaByte MediaStore is unavailable');
    expect(() => queryAllFiles('audio', { query: () => ({}) })).toThrow('invalid page');
  });
});
