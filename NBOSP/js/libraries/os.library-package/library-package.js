'use strict';

const LibraryPackage = (() => {
  const SAFE_PATH = /^[\w@.\/-][\w@. \/-]{0,255}$/;
  const RESERVED_ID = /^os\./;

  function isSafePath(path) {
    return typeof path === 'string'
      && path.length > 0
      && path.length <= 256
      && !path.startsWith('/')
      && !/[\\:\u0000-\u001f\u007f]/.test(path)
      && !path.split('/').some(part => !part || part === '.' || part === '..')
      && SAFE_PATH.test(path);
  }

  function validateUses(uses) {
    const errors = [];
    if (uses === undefined) return errors;
    if (!Array.isArray(uses)) return ['uses must be an array'];
    const seen = new Set();
    uses.forEach((use, index) => {
      const label = `uses[${index}]`;
      if (!use || typeof use !== 'object' || Array.isArray(use)) {
        errors.push(`${label} must be an object`);
        return;
      }
      if (typeof use.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,127}$/.test(use.id)) {
        errors.push(`${label}.id is invalid`);
        return;
      }
      if (seen.has(use.id)) errors.push(`${label}.id "${use.id}" is used more than once`);
      seen.add(use.id);
      if (RESERVED_ID.test(use.id)) {
        if (!Number.isSafeInteger(use.api) || use.api < 1) {
          errors.push(`${label}.api must be a positive integer for a system library`);
        }
        if (use.signer !== undefined || use.sha256 !== undefined) {
          errors.push(`${label} cannot pin a signer or hash for a system library`);
        }
      } else {
        if (typeof use.signer !== 'string' || !use.signer.trim()) {
          errors.push(`${label}.signer is required for a third-party library`);
        }
        if (typeof use.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(use.sha256)) {
          errors.push(`${label}.sha256 must be a lowercase SHA-256 hash for a third-party library`);
        }
        if (use.api !== undefined) errors.push(`${label}.api is only valid for a system library`);
      }
    });
    return errors;
  }

  function validateLibraryManifest(manifest, files) {
    const errors = [];
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
      return ['Library manifest is missing or not an object'];
    }
    if (manifest.kind !== 'library') errors.push('manifest.kind must be "library"');
    if (typeof manifest.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,127}$/.test(manifest.id)) {
      errors.push('Library id is invalid');
    }
    if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(manifest.version)) {
      errors.push('Library version must be semantic versioning');
    }
    if (typeof manifest.entry !== 'string' || !manifest.entry.endsWith('.js') || !isSafePath(manifest.entry)) {
      errors.push('Library entry must be a safe .js file path');
    }
    if (!Array.isArray(manifest.exports) || manifest.exports.length === 0) {
      errors.push('Library exports must be a non-empty array');
    } else {
      const exported = new Set();
      manifest.exports.forEach((name, index) => {
        if (typeof name !== 'string' || !/^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(name)) {
          errors.push(`Library exports[${index}] is invalid`);
        } else if (exported.has(name)) {
          errors.push(`Library export "${name}" is duplicated`);
        } else {
          exported.add(name);
        }
      });
    }
    for (const forbidden of ['can', 'units', 'background', 'backgrounds', 'workers', 'permissions', 'optionalPermissions', 'run']) {
      if (Object.hasOwn(manifest, forbidden)) errors.push(`Libraries cannot declare "${forbidden}"`);
    }
    if (manifest.systemOnly !== undefined && typeof manifest.systemOnly !== 'boolean') {
      errors.push('Library systemOnly must be a boolean');
    }
    const reservedId = typeof manifest.id === 'string' && RESERVED_ID.test(manifest.id);
    if (!reservedId && manifest.systemOnly === true) {
      errors.push('Only system libraries may be restricted to system apps');
    }
    if (reservedId && (!Number.isSafeInteger(manifest.api) || manifest.api < 1)) {
      errors.push('System libraries must declare a positive integer api');
    }
    if (!reservedId && manifest.api !== undefined) {
      errors.push('Third-party libraries cannot declare a system api');
    }
    errors.push(...validateUses(manifest.uses));

    const packagedFiles = files && typeof files === 'object' ? files : {};
    const declaredStyles = new Set(Array.isArray(manifest.styles) ? manifest.styles : []);
    for (const [file, encoded] of Object.entries(packagedFiles)) {
      if (file === 'manifest.json') continue;
      if (!isSafePath(file)) {
        errors.push(`Invalid library file path "${file}"`);
        continue;
      }
      if (!file.endsWith('.js') && !file.endsWith('.css')) {
        errors.push(`Libraries only support JavaScript and CSS files: "${file}"`);
      }
      if (file.endsWith('.js') && file !== manifest.entry) {
        errors.push(`Library JavaScript must be bundled into its entry file: "${file}"`);
      }
      if (file.endsWith('.css') && !declaredStyles.has(file)) {
        errors.push(`Library CSS file "${file}" is not listed in styles`);
      }
      if (typeof encoded !== 'string') errors.push(`Library file "${file}" is not base64 encoded`);
    }
    if (typeof packagedFiles[manifest.entry] !== 'string') {
      errors.push(`Library entry "${manifest.entry}" is missing`);
    }
    if (manifest.styles !== undefined) {
      if (!Array.isArray(manifest.styles)) {
        errors.push('Library styles must be an array');
      } else {
        const styles = new Set();
        manifest.styles.forEach((file, index) => {
          if (typeof file !== 'string' || !file.endsWith('.css') || !isSafePath(file)) {
            errors.push(`Library styles[${index}] must be a safe .css file path`);
          } else if (styles.has(file)) {
            errors.push(`Library style "${file}" is duplicated`);
          } else {
            styles.add(file);
            if (typeof packagedFiles[file] !== 'string') errors.push(`Library style "${file}" is missing`);
          }
        });
      }
    }
    return errors;
  }

  function decodePackageFile(encoded) {
    const binary = atob(encoded);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return { bytes, text: new TextDecoder().decode(bytes) };
  }

  return Object.freeze({ validateUses, validateLibraryManifest, decodePackageFile });
})();

if (typeof module !== 'undefined' && module.exports) module.exports = LibraryPackage;
if (typeof window !== 'undefined') window.LibraryPackage = LibraryPackage;

// above is unchanged; the export below re-exposes the top-level
// bindings so the entry serves module importers and the classic
// page identically (evalEntries strips exactly the export statement).

export { LibraryPackage };
