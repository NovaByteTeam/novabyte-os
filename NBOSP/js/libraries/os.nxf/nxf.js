'use strict';

// NXF lets an app split itself into units (a window, a background worker, a
// push handler) and give each unit only the permissions it needs.
//
// Units live inside the manifest on purpose. The package signature already
// covers the manifest, so units are signed with no new crypto. Runtimes that
// have never heard of NXF ignore the extra manifest keys and run the app as a
// normal one, so nothing here can break an older install.

const NXF = (() => {
  const FORMAT = 1;
  const RUN_KINDS = Object.freeze(['window', 'background', 'push']);
  const MAX_UNITS = 16;
  const IMPLICIT_UNIT = 'main';
  const UNIT_NAME_RE = /^[a-z][a-z0-9-]{0,31}$/;

  // Same path rules validateManifest applies to `entry`.
  const SAFE_PATH_RE = /^[\w@.\/-][\w@. \/-]{0,255}$/;
  const FORBIDDEN_PATH_CHARS = /[\u0000-\u001f\u007f\\:]/;

  function isSafePath(value) {
    if (typeof value !== 'string' || value.length === 0) return false;
    if (FORBIDDEN_PATH_CHARS.test(value) || value.startsWith('/')) return false;
    if (value.split('/').some((seg) => seg === '.' || seg === '..' || seg === '')) return false;
    return SAFE_PATH_RE.test(value);
  }

  function isNxfManifest(manifest) {
    return !!manifest && typeof manifest === 'object' && manifest.nxf === FORMAT;
  }

  function declaredPermissions(manifest) {
    const out = new Set();
    for (const key of ['permissions', 'optionalPermissions']) {
      if (!Array.isArray(manifest?.[key])) continue;
      for (const perm of manifest[key]) {
        if (typeof perm === 'string') out.add(perm);
      }
    }
    return out;
  }

  /**
   * The units an app runs as. Old apps, and NXF apps that declare no window
   * unit, get one implicit window unit with `can: null`, which means "no
   * extra limit": it behaves exactly as apps did before units existed.
   * A declared unit with no `can` list gets nothing.
   */
  function unitsOf(manifest) {
    const implicit = {
      name: IMPLICIT_UNIT,
      run: 'window',
      file: manifest?.entry,
      can: null,
      implicit: true,
    };
    if (!isNxfManifest(manifest) || !Array.isArray(manifest.units)) return [implicit];

    const units = [];
    for (const raw of manifest.units) {
      if (!raw || typeof raw !== 'object') continue;
      const can = Array.isArray(raw.can)
        ? [...new Set(raw.can.filter((perm) => typeof perm === 'string'))]
        : [];
      units.push({ name: raw.name, run: raw.run, file: raw.file, can, implicit: false });
    }
    if (!units.some((unit) => unit.run === 'window')) units.unshift(implicit);
    return units;
  }

  function findUnit(manifest, name) {
    return unitsOf(manifest).find((unit) => unit.name === name) || null;
  }

  /**
   * Does this unit's own list allow the permission? This is only one half of
   * the check: the caller must also confirm the app itself holds the grant.
   * `normalise` maps legacy permission names onto their current ones.
   */
  function unitAllows(manifest, unitName, permission, normalise = (perm) => perm) {
    if (manifest?.nxf !== undefined && !isNxfManifest(manifest)) return false;
    const unit = findUnit(manifest, unitName);
    if (!unit) return false;
    if (unit.can === null) return true;
    const wanted = normalise(permission);
    return unit.can.some((perm) => normalise(perm) === wanted);
  }

  function validateManifest(manifest) {
    const errors = [];
    const warnings = [];
    if (!manifest || typeof manifest !== 'object') return { errors, warnings };

    const hasUnits = manifest.units !== undefined;
    if (manifest.nxf === undefined) {
      if (hasUnits) warnings.push('units is ignored because the manifest does not set nxf: 1');
      return { errors, warnings };
    }
    if (manifest.nxf !== FORMAT) {
      errors.push(`Unsupported nxf version ${JSON.stringify(manifest.nxf)}; this runtime understands ${FORMAT}`);
      return { errors, warnings };
    }
    if (!hasUnits) return { errors, warnings };

    if (!Array.isArray(manifest.units) || manifest.units.length === 0) {
      errors.push('units must be a non-empty array');
      return { errors, warnings };
    }
    if (manifest.units.length > MAX_UNITS) {
      errors.push(`units has more than ${MAX_UNITS} entries`);
      return { errors, warnings };
    }

    const declared = declaredPermissions(manifest);
    const names = new Set();
    let windowUnits = 0;

    manifest.units.forEach((unit, i) => {
      const label = `units[${i}]`;
      if (!unit || typeof unit !== 'object' || Array.isArray(unit)) {
        errors.push(`${label} must be an object`);
        return;
      }

      if (typeof unit.name !== 'string' || !UNIT_NAME_RE.test(unit.name)) {
        errors.push(`${label}.name must be lowercase letters, digits and hyphens, starting with a letter (max 32)`);
      } else if (names.has(unit.name)) {
        errors.push(`${label}.name "${unit.name}" is used twice`);
      } else {
        names.add(unit.name);
      }

      if (!RUN_KINDS.includes(unit.run)) {
        errors.push(`${label}.run must be one of: ${RUN_KINDS.join(', ')}`);
      }
      if (unit.name === IMPLICIT_UNIT && unit.run !== 'window') {
        errors.push(`${label}.name "${IMPLICIT_UNIT}" is reserved for the window unit`);
      }

      if (!isSafePath(unit.file)) {
        errors.push(`${label}.file must be a safe relative path inside the package`);
      }

      if (unit.run === 'window') {
        windowUnits += 1;
        if (typeof unit.file === 'string' && unit.file !== manifest.entry) {
          errors.push(`${label} is the window unit, so its file must be the manifest entry "${manifest.entry}"`);
        }
      }

      if (unit.can !== undefined) {
        if (!Array.isArray(unit.can) || unit.can.some((perm) => typeof perm !== 'string')) {
          errors.push(`${label}.can must be an array of permission names`);
        } else {
          for (const perm of unit.can) {
            if (!declared.has(perm)) {
              errors.push(`${label}.can lists "${perm}", which is not in permissions or optionalPermissions`);
            }
          }
        }
      }
    });

    if (windowUnits > 1) errors.push('only one unit may run as a window');
    return { errors, warnings };
  }

  /** Every unit file has to exist in the package, or the unit is dead on arrival. */
  function validatePackageFiles(manifest, files) {
    const errors = [];
    if (!isNxfManifest(manifest) || !Array.isArray(manifest.units)) return errors;
    const present = files && typeof files === 'object' ? files : {};
    for (const unit of manifest.units) {
      if (unit && typeof unit.file === 'string' && typeof present[unit.file] !== 'string') {
        errors.push(`Unit "${unit.name}" file "${unit.file}" is not among the packaged files`);
      }
    }
    return errors;
  }

  return {
    FORMAT,
    RUN_KINDS,
    MAX_UNITS,
    IMPLICIT_UNIT,
    isSafePath,
    isNxfManifest,
    unitsOf,
    findUnit,
    unitAllows,
    validateManifest,
    validatePackageFiles,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = NXF;
if (typeof window !== 'undefined') window.NXF = NXF;

// above is unchanged; the export below re-exposes the top-level
// bindings so the entry serves module importers and the classic
// page identically (evalEntries strips exactly the export statement).

export { NXF };
