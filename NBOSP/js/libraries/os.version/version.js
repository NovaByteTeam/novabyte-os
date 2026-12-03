function parseVersion(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^[v=]?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return {
    core: match.slice(1, 4).map(Number),
    prerelease: match[4] ? match[4].split('.') : null,
  };
}

export function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) return null;

  for (let index = 0; index < a.core.length; index++) {
    if (a.core[index] !== b.core[index]) return a.core[index] > b.core[index] ? 1 : -1;
  }
  if (!a.prerelease || !b.prerelease) {
    if (a.prerelease === b.prerelease) return 0;
    return a.prerelease ? -1 : 1;
  }
  for (let index = 0; index < Math.max(a.prerelease.length, b.prerelease.length); index++) {
    if (a.prerelease[index] === undefined) return -1;
    if (b.prerelease[index] === undefined) return 1;
    if (a.prerelease[index] === b.prerelease[index]) continue;
    const aNumeric = /^\d+$/.test(a.prerelease[index]);
    const bNumeric = /^\d+$/.test(b.prerelease[index]);
    if (aNumeric && bNumeric) return Number(a.prerelease[index]) > Number(b.prerelease[index]) ? 1 : -1;
    if (aNumeric !== bNumeric) return aNumeric ? -1 : 1;
    return a.prerelease[index] > b.prerelease[index] ? 1 : -1;
  }
  return 0;
}

export function getReleaseTrack(app, manifestReleaseNotes = '') {
  const history = Array.isArray(app.versionHistory)
    ? app.versionHistory
    : Array.isArray(app.version_history) ? app.version_history : [];
  const entries = history
    .filter(entry => entry && typeof entry === 'object' && typeof entry.version === 'string')
    .map(entry => ({
      version: entry.version,
      date: typeof entry.date === 'string' ? entry.date : '',
      notes: typeof entry.notes === 'string' ? entry.notes.trim() : '',
    }));
  const currentNotes = [app.releaseNotes, app.release_notes, manifestReleaseNotes]
    .find(notes => typeof notes === 'string' && notes.trim())?.trim() || '';
  const currentIndex = entries.findIndex(entry => entry.version === app.version);

  if (currentIndex !== -1) {
    const [currentEntry] = entries.splice(currentIndex, 1);
    if (currentNotes) currentEntry.notes = currentNotes;
    entries.push(currentEntry);
  } else if (typeof app.version === 'string' && app.version) {
    entries.push({ version: app.version, date: '', notes: currentNotes });
  }

  return {
    entries,
    latest: entries.length ? entries[entries.length - 1] : null,
  };
}

export function getLatestReleaseNotes(app) {
  const currentNotes = [app.releaseNotes, app.release_notes]
    .find(notes => typeof notes === 'string' && notes.trim());
  if (currentNotes) return currentNotes.trim();

  const history = Array.isArray(app.versionHistory)
    ? app.versionHistory
    : Array.isArray(app.version_history) ? app.version_history : [];
  const currentRelease = history.find(entry => entry?.version === app.version);
  return typeof currentRelease?.notes === 'string' ? currentRelease.notes.trim() : '';
}
