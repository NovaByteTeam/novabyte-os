#!/usr/bin/env node

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PackagePacker = require('./js/platform/core/package-packer.js');
// library-package moved verbatim into the os.library-package NovaLib library
// (phase I whole-file conversion); the flat path is now a composed ESM module,
// so require(esm) returns the module namespace — take the named binding.
const { LibraryPackage } = require('./js/platform/core/library-package.js');
const projectRoot = path.dirname(fileURLToPath(import.meta.url));

function usage() {
  return [
    'Usage:',
    '  nxf pack <directory> [--output <package-file>] [--key <private-jwk-file> --signer <publisher-name>]',
    '  nxf info <package-file>',
    '  nxf verify <package-file> --public-key <public-jwk-file>',
  ].join('\n');
}

function parseOptions(args, allowed) {
  const positional = [];
  const options = {};
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const name = arg.slice(2);
    if (!allowed.includes(name)) throw new Error(`Unknown option: ${arg}`);
    if (options[name] !== undefined) throw new Error(`Option ${arg} may only be specified once`);
    const value = args[++index];
    if (!value || value.startsWith('--')) throw new Error(`Option ${arg} requires a value`);
    options[name] = value;
  }
  return { positional, options };
}

async function pack(args) {
  const { positional, options } = parseOptions(args, ['output', 'key', 'signer']);
  if (positional.length !== 1) throw new Error(usage());
  const customKey = Boolean(options.key);
  if (customKey && (!options.signer || !options.signer.trim())) {
    throw new Error('--signer is required when using a custom signing key');
  }
  if (options.signer && !customKey) {
    throw new Error('--signer requires a custom --key');
  }
  if (options.signer && (options.signer.trim() !== options.signer || options.signer.length > 128)) {
    throw new Error('--signer must be a trimmed name of at most 128 characters');
  }
  const sourceDir = path.resolve(positional[0]);
  const pkg = await PackagePacker.packageDirectory(sourceDir);
  if (pkg.manifest.kind === 'library') {
    const errors = LibraryPackage.validateLibraryManifest(pkg.manifest, pkg.files);
    if (errors.length) throw new Error(`Invalid library manifest: ${errors.join('; ')}`);
  }
  const id = pkg.manifest?.id;
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) || id.includes('..')) {
    throw new Error(`Invalid package id: ${JSON.stringify(id)}`);
  }
  const signing = await PackagePacker.loadSigningKey({
    defaultKeyPath: path.join(projectRoot, 'keys', 'test-system-key.json'),
    env: options.key
      ? { ...process.env, NBOSP_SYSTEM_SIGNING_KEY_PATH: path.resolve(options.key) }
      : process.env,
  });
  PackagePacker.signPackage(pkg, signing, options.signer || 'NovaByte System');
  const extension = pkg.manifest.kind === 'library' ? '.novalib' : '.novaapp';
  const output = path.resolve(options.output || `${id}${extension}`);
  await PackagePacker.writePackage(output, pkg);
  console.log(output);
}

async function info(args) {
  const { positional, options } = parseOptions(args, []);
  if (positional.length !== 1 || Object.keys(options).length) throw new Error(usage());
  const pkg = await PackagePacker.readPackage(path.resolve(positional[0]));
  console.log(JSON.stringify(PackagePacker.inspectPackage(pkg), null, 2));
}

async function verify(args) {
  const { positional, options } = parseOptions(args, ['public-key']);
  if (positional.length !== 1 || !options['public-key']) throw new Error(usage());
  const pkg = await PackagePacker.readPackage(path.resolve(positional[0]));
  let publicKey;
  try {
    publicKey = JSON.parse(await readFile(path.resolve(options['public-key']), 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read public key ${options['public-key']}: ${error.message}`);
  }
  const signatureValid = await PackagePacker.verifyPackageSignature(pkg, publicKey);
  const integrityValid = await PackagePacker.verifyPackageIntegrity(pkg);
  const result = {
    signature: signatureValid ? 'valid' : 'invalid',
    integrity: integrityValid === null ? 'not present' : integrityValid ? 'valid' : 'invalid',
  };
  console.log(JSON.stringify(result, null, 2));
  if (!signatureValid || integrityValid === false) process.exitCode = 1;
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'pack') return pack(args);
  if (command === 'info') return info(args);
  if (command === 'verify') return verify(args);
  throw new Error(usage());
}

main().catch(error => {
  console.error(`nxf: ${error.message}`);
  process.exitCode = 1;
});
