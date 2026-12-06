import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HtmlValidate } from 'html-validate';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const DOCS_DIR = path.join(REPO_ROOT, 'docs');
const DOC_FILES = [
  'api-reference.md',
  'examples.md',
  'build.md',
  'guide.md',
  'README.md',
  'index.md',
  'nxf.md',
  'permissions.md',
];
const SUPPORTED_FENCES = new Set([
  'js', 'json', 'html', 'text', 'bash', 'sh', 'powershell',
]);
const HTML_VALIDATOR = new HtmlValidate({
  rules: {
    'no-dup-attr': 'error',
    'no-dup-id': 'error',
    'element-permitted-parent': 'error',
    'element-required-content': 'error',
  },
});

function readDoc(name) {
  return readFileSync(path.join(DOCS_DIR, name), 'utf8');
}

function readFences(source) {
  const fences = [];
  const pattern = /^```([^\r\n`]*)\r?\n([\s\S]*?)^```\s*$/gm;
  for (const match of source.matchAll(pattern)) {
    fences.push({
      language: match[1].trim().toLowerCase(),
      source: match[2].trim(),
    });
  }
  return fences;
}

function normalizeJavaScript(source) {
  return source.replace(
    /^\s*export\s+(?=(?:async\s+)?function|const|let|class)\s*/gm,
    '',
  );
}

function sorted(values) {
  return [...values].sort();
}

describe('developer documentation examples', () => {
  const documents = new Map(DOC_FILES.map(name => [name, readDoc(name)]));

  it('includes the repository docs index', () => {
    expect(documents.has('index.md')).toBe(true);
    expect(documents.has('README.md')).toBe(true);
    expect(documents.get('README.md')).toContain('[`index.md`](index.md)');
    expect(readDoc('guide.md')).toContain(
      'supported app runtime is the NovaByte OS Linux ISO running Chromium',
    );
  });

  it('documents window-size defaults and validation limits from the runtime', () => {
    const registration = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.app-registration', 'registration.js'),
      'utf8',
    );
    expect(registration).toMatch(/defaultSize: \[800, 600\], minSize: \[400, 300\], maxSize: null/);
    expect(readDoc('guide.md')).toContain(
      'Defaults are `defaultSize: [800, 600]`, `minSize: [400, 300]`, and `maxSize: null`',
    );
    const validation = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.package-validation', 'validation.js'),
      'utf8',
    );
    expect(validation).toContain('manifest.defaultSize.length !== 2');
    expect(validation).toContain('manifest.minSize.length !== 2');
    expect(validation).toContain('manifest.maxSize.length !== 2');
  });

  it('documents the NXF push-unit deadline and push mailbox bounds', () => {
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    expect(ipc).toContain('const PUSH_UNIT_DEADLINE_MS = 10 * 1000;');
    expect(ipc).toContain('const PUSH_QUEUE_MAX = 8;');
    expect(ipc).toContain('sharedTextEncoder.encode(encoded).byteLength <= PUSH_DATA_MAX_BYTES');
    expect(readDoc('api-reference.md')).toContain('serialized `data` ≤ **4096 UTF-8 bytes**');
    expect(readDoc('nxf.md')).toMatch(/destroyed after\s+\*\*10 seconds\*\*/);
    expect(readDoc('api-reference.md')).toContain(
      '`PUSH_UNIT_DEADLINE_MS`), then the sandbox is destroyed',
    );
    expect(readDoc('permissions.md')).toContain('server pending mailbox 64/token for seven days');

    const pushBus = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'server', 'core', 'push-bus.js'),
      'utf8',
    );
    expect(pushBus).toContain('const BACKLOG_MAX = 64;');
    expect(pushBus).toContain('const BACKLOG_TTL_MS = 7 * 24 * 60 * 60 * 1000;');
    expect(readDoc('examples.md')).toContain('100 requests per 15 minutes by default');
    const middleware = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'server', 'middleware.js'),
      'utf8',
    );
    expect(middleware).toContain('process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000');
    expect(middleware).toContain('process.env.RATE_LIMIT_MAX_REQUESTS) || 100');
  });

  for (const [file, markdown] of documents) {
    const fences = readFences(markdown);
    describe(file, () => {
      it('contains at least one fenced example where applicable', () => {
        if (file === 'README.md' || file === 'index.md') {
          expect(fences).toHaveLength(0);
        } else {
          expect(fences.length).toBeGreaterThan(0);
        }
      });

      fences.forEach(({ language, source }, index) => {
        it(`validates example ${index + 1} (${language || 'unlabeled'})`, async () => {
          expect(language, 'every example fence must declare a language').not.toBe('');
          expect(SUPPORTED_FENCES.has(language), `unsupported fence language: ${language}`).toBe(true);
          expect(source, 'example must not be empty').not.toBe('');

          if (language === 'js') {
            expect(() => new vm.Script(`(async () => {\n${normalizeJavaScript(source)}\n});`))
              .not.toThrow();
          } else if (language === 'json') {
            expect(() => JSON.parse(source)).not.toThrow();
          } else if (language === 'html') {
            const report = await HTML_VALIDATOR.validateString(source);
            const errors = report.results.flatMap(result => result.messages)
              .filter(message => message.severity === 2);
            expect(errors, errors.map(error => error.message).join('\n')).toEqual([]);
          }
        });
      });
    });
  }
});

describe('documented runtime inventories', () => {
  it('documents every registered raw IPC channel or explicitly marks it internal', () => {
    const runtime = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const handlerBlock = runtime.match(
      /const API_HANDLERS = \{([\s\S]*?)\n  \};/,
    )?.[1];
    expect(handlerBlock).toBeTruthy();

    const runtimeChannels = new Set([...handlerBlock.matchAll(
      /^\s*(?:get\s+)?'([^']+)'\s*[:(]/gm,
    )].map(([, channel]) => channel));
    const section = readDoc('api-reference.md')
      .split('## 5. Raw channel reference', 2)[1]
      .split('## 6. Pushed events', 1)[0];
    const tableChannels = new Set();
    for (const line of section.split(/\r?\n/)) {
      if (!line.startsWith('| `nova:')) continue;
      for (const [, channel] of line.split('|')[1].matchAll(/`(nova:[^`]+)`/g)) {
        tableChannels.add(channel);
      }
    }

    const internalOnly = new Set(['nova:audit:eval']);
    expect([...runtimeChannels].filter(channel => !tableChannels.has(channel)).sort())
      .toEqual([...internalOnly]);
    expect(section).toContain('`nova:audit:eval`');
    expect(section).toContain('internal');
  });

  it('lists every literal IPC runtime error code in §8', () => {
    const librariesDir = path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries');
    const runtimeFiles = [];
    const visit = directory => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) visit(entryPath);
        else if (entry.isFile() && entry.name.endsWith('.js')) runtimeFiles.push(entryPath);
      }
    };
    visit(librariesDir);

    const runtimeCodes = new Set();
    for (const file of runtimeFiles) {
      const source = readFileSync(file, 'utf8');
      for (const [, code] of source.matchAll(
        /respondError\([^,\n]+,\s*(?:[^,\n]+),\s*requestId,\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
      )) runtimeCodes.add(code);
      for (const [, code] of source.matchAll(
        /failure\.code\s*=\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
      )) runtimeCodes.add(code);
    }

    const apiReference = readDoc('api-reference.md');
    const errorStart = apiReference.indexOf('## 8. Error codes');
    const nextSection = apiReference.indexOf('\n## 9.', errorStart);
    const errorSection = apiReference.slice(
      errorStart,
      nextSection === -1 ? undefined : nextSection,
    );
    const documentedCodes = new Set([...errorSection.matchAll(
      /^\| `([A-Z][A-Z0-9_]+)` \|/gm,
    )].map(([, code]) => code));

    expect([...runtimeCodes].filter(code => !documentedCodes.has(code)).sort()).toEqual([]);
  });

  it('documents the host-only data-clear channel outside the public channel table', () => {
    const runtime = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const forbiddenBlock = runtime.match(
      /const GUEST_FORBIDDEN_IPC_APIS = new Set\(\[([\s\S]*?)\n  \]\);/,
    )?.[1];
    expect(forbiddenBlock).toContain("'nova:system:data:clear'");

    const apiReference = readDoc('api-reference.md');
    const unavailable = apiReference.split('### Unavailable host APIs', 2)[1]
      ?.split('\n---', 1)[0];
    expect(unavailable).toContain('`nova:system:data:clear`');
    expect(unavailable).toContain('`WIPE_ERROR`');
    expect(apiReference).toContain(
      '`nova:system:data:clear` (host-only; see §5 Unavailable host APIs)',
    );
  });

  it('lists every readable settings key from the runtime allowlist', () => {
    const runtime = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const sourceBlock = runtime.match(
      /const SETTINGS_READABLE_KEYS = new Set\(\[([\s\S]*?)\n  \]\);/,
    )?.[1];
    expect(sourceBlock).toBeTruthy();
    const runtimeKeys = [...sourceBlock.matchAll(/'([^']+)'/g)]
      .map(([, key]) => key);
    const settingsSection = readDoc('api-reference.md').match(
      /### 4\.12 `settings`[\s\S]*?(?=\n### 4\.13)/,
    )?.[0];
    expect(settingsSection).toBeTruthy();
    const keyList = settingsSection
      .split('Readable settings keys (29, case-sensitive):', 2)[1]
      ?.split('\n\n', 1)[0];
    expect(keyList).toBeTruthy();
    const documentedKeys = [...keyList.matchAll(/`([^`]+)`/g)]
      .map(([, key]) => key);

    expect(runtimeKeys).toHaveLength(29);
    expect(sorted(documentedKeys)).toEqual(sorted(runtimeKeys));
  });

  it('matches the 53 permission names and risk levels in the runtime catalog', () => {
    const runtime = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.app-permission-manager', 'app-permission-manager.js'),
      'utf8',
    );
    const sourceBlock = runtime.match(
      /const PERMISSION_CATEGORIES = Object\.freeze\(\{([\s\S]*?)\n  \}\);/,
    )?.[1];
    expect(sourceBlock).toBeTruthy();

    const runtimePermissions = [...sourceBlock.matchAll(
      /'([^']+)'\s*:\s*\{\s*category:\s*'[^']+'\s*,\s*risk:\s*'([^']+)'/g,
    )].map(([, name, risk]) => `${name}:${risk}`);
    const docPermissions = [...readDoc('permissions.md').matchAll(
      /^### `([^`]+)` — Risk: (low|medium|high|critical) — Category:/gm,
    )].map(([, name, risk]) => `${name}:${risk}`);

    expect(runtimePermissions).toHaveLength(53);
    expect(sorted(docPermissions)).toEqual(sorted(runtimePermissions));
  });

  it('matches the OS-bus event names in the runtime allowlist', () => {
    const runtime = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const sourceBlock = runtime.match(
      /const ALLOWED_EVENT_NAMES = new Set\(\[([\s\S]*?)\n  \]\);/,
    )?.[1];
    expect(sourceBlock).toBeTruthy();

    const uncommentedSource = sourceBlock
      .split(/\r?\n/)
      .map(line => line.replace(/\/\/.*$/, ''))
      .join('\n');
    const runtimeEvents = [...uncommentedSource.matchAll(/'([^']+)'/g)]
      .map(([, name]) => name);
    const apiReference = readDoc('api-reference.md');
    const section = apiReference.match(
      /### 6\.2 Subscribable OS-bus events[\s\S]*?(?=\n## |\s*$)/,
    )?.[0];
    expect(section).toBeTruthy();

    const docEvents = section.split(/\r?\n/)
      .filter(line => line.startsWith('| `'))
      .flatMap(line => [...line.split('|')[1].matchAll(/`([^`]+)`/g)].map(([, name]) => name));

    expect(runtimeEvents).toHaveLength(18);
    expect(sorted(docEvents)).toEqual(sorted(runtimeEvents));
  });
});
