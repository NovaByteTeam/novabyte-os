'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { getRuntimeDataDir } = require('../../scripts/runtime-data-dir');

const BACKLOG_MAX = 64;
const BACKLOG_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const streams = new Map();
const tokenIndex = new Map();
let database = null;

function isValidDeviceId(deviceId) {
  return typeof deviceId === 'string' && /^[\w-]{8,64}$/.test(deviceId);
}

function isValidPushToken(token) {
  return typeof token === 'string' && /^nps_[0-9a-f]{32}$/.test(token);
}

function isValidAppId(appId) {
  return typeof appId === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(appId);
}

function getDatabase() {
  if (database) return database;
  const defaultPath = path.join(getRuntimeDataDir(path.resolve(__dirname, '../..')), 'data', 'push.db');
  const databasePath = process.env.NBOSP_PUSH_DB_PATH || defaultPath;
  if (databasePath !== ':memory:') fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  database = new Database(databasePath);
  database.pragma('journal_mode = WAL');
  database.exec(`
    CREATE TABLE IF NOT EXISTS push_messages (
      delivery_id TEXT PRIMARY KEY,
      token TEXT NOT NULL,
      device_id TEXT NOT NULL,
      app_id TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS push_messages_device_created
      ON push_messages (device_id, created_at);
    CREATE INDEX IF NOT EXISTS push_messages_token_created
      ON push_messages (token, created_at);
  `);
  return database;
}

function prune(now = Date.now()) {
  const db = getDatabase();
  db.prepare('DELETE FROM push_messages WHERE created_at < ?').run(now - BACKLOG_TTL_MS);
}

function writeEntry(write, row) {
  const frame = `data: ${JSON.stringify({
    ...JSON.parse(row.message),
    appId: row.app_id,
    deliveryId: row.delivery_id,
  })}\n\n`;
  write(frame);
}

function subscribe(deviceId, subscriptions) {
  if (!isValidDeviceId(deviceId) || !Array.isArray(subscriptions)) return 0;
  const entries = subscriptions.filter((entry) => entry
    && isValidPushToken(entry.token) && isValidAppId(entry.appId));
  const nextTokens = new Set(entries.map((entry) => entry.token));
  const previousTokens = [...tokenIndex.entries()]
    .filter(([, mapped]) => mapped.deviceId === deviceId)
    .map(([token]) => token);
  for (const token of previousTokens) tokenIndex.delete(token);
  for (const token of previousTokens) {
    if (!nextTokens.has(token)) getDatabase().prepare('DELETE FROM push_messages WHERE token = ?').run(token);
  }
  const persistedTokens = getDatabase().prepare(
    'SELECT DISTINCT token FROM push_messages WHERE device_id = ?'
  ).all(deviceId).map((row) => row.token);
  for (const token of persistedTokens) {
    if (!nextTokens.has(token)) getDatabase().prepare(
      'DELETE FROM push_messages WHERE device_id = ? AND token = ?'
    ).run(deviceId, token);
  }
  for (const entry of entries) tokenIndex.set(entry.token, { deviceId, appId: entry.appId });
  return entries.length;
}

function attachStream(deviceId, res) {
  streams.set(deviceId, res);
  return () => {
    if (streams.get(deviceId) === res) streams.delete(deviceId);
  };
}

function publish(token, message) {
  if (!isValidPushToken(token)) return { delivered: false, reason: 'invalid-token' };
  const mapping = tokenIndex.get(token);
  if (!mapping) return { delivered: false, reason: 'unknown-token' };

  const now = Date.now();
  prune(now);
  const normalizedMessage = Object.assign({}, message, {
    sentAt: message && message.sentAt ? message.sentAt : new Date(now).toISOString(),
  });
  const deliveryId = crypto.randomUUID();
  const db = getDatabase();
  db.prepare(`
    INSERT INTO push_messages (delivery_id, token, device_id, app_id, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(deliveryId, token, mapping.deviceId, mapping.appId, JSON.stringify(normalizedMessage), now);
  db.prepare(`
    DELETE FROM push_messages
    WHERE delivery_id IN (
      SELECT delivery_id FROM push_messages
      WHERE token = ?
      ORDER BY created_at DESC
      LIMIT -1 OFFSET ?
    )
  `).run(token, BACKLOG_MAX);

  const res = streams.get(mapping.deviceId);
  if (!res || res.writableEnded || res.destroyed) {
    return { delivered: false, reason: 'device-offline' };
  }
  try {
    writeEntry((frame) => res.write(frame), {
      delivery_id: deliveryId,
      app_id: mapping.appId,
      message: JSON.stringify(normalizedMessage),
    });
    return { delivered: true };
  } catch (_) {
    return { delivered: false, reason: 'device-offline' };
  }
}

function drainForDevice(deviceId, write) {
  if (!isValidDeviceId(deviceId) || typeof write !== 'function') return 0;
  const db = getDatabase();
  const now = Date.now();
  prune(now);
  const rows = db.prepare(`
    SELECT delivery_id, app_id, message
    FROM push_messages
    WHERE device_id = ?
    ORDER BY created_at ASC
  `).all(deviceId);
  let sent = 0;
  for (const row of rows) {
    try {
      writeEntry(write, row);
      sent += 1;
    } catch (_) {
      break;
    }
  }
  return sent;
}

function acknowledge(deviceId, deliveryId) {
  if (!isValidDeviceId(deviceId) || typeof deliveryId !== 'string' || deliveryId.length > 64) return false;
  return getDatabase().prepare(
    'DELETE FROM push_messages WHERE device_id = ? AND delivery_id = ?'
  ).run(deviceId, deliveryId).changes === 1;
}

function _reset({ preserveMessages = false } = {}) {
  streams.clear();
  tokenIndex.clear();
  if (database && !preserveMessages) database.exec('DELETE FROM push_messages');
}

module.exports = {
  subscribe,
  attachStream,
  publish,
  drainForDevice,
  acknowledge,
  _reset,
  isValidPushToken,
  isValidAppId,
  isValidDeviceId,
};
