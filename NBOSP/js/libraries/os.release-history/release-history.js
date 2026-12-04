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
