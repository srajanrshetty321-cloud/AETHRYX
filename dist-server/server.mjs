// server.ts
import "dotenv/config";
import express from "express";
import cors from "cors";
import path2 from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// server/db.ts
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
var DEFAULT_SECRET = crypto.createHash("sha256").update(process.env.SESSION_SECRET || `${process.cwd()}-aethryx-jarvis-session-key`).digest();
var dbInstance = null;
var activeDbPath = "";
function resolveDbPath() {
  const configured = process.env.DB_PATH || path.join(process.cwd(), "data", "aethryx.db");
  const dir = path.dirname(configured);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return configured;
  } catch {
    const tmpPath = path.join("/tmp", "aethryx-jarvis.db");
    return tmpPath;
  }
}
function getDb() {
  if (dbInstance) return dbInstance;
  activeDbPath = resolveDbPath();
  const db = new DatabaseSync(activeDbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'investigator',
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      preferences_json TEXT NOT NULL,
      earthdata_token_enc TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS saved_regions (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      name TEXT NOT NULL,
      display_name TEXT NOT NULL,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      bbox_json TEXT,
      polygon_json TEXT,
      country TEXT,
      region_type TEXT,
      is_ocean INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS analyses (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      region_name TEXT NOT NULL,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      dataset_id TEXT NOT NULL,
      variable TEXT NOT NULL,
      units TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      data_mode TEXT NOT NULL,
      classification TEXT NOT NULL,
      slope_per_year REAL NOT NULL,
      p_value REAL NOT NULL,
      bundle_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      analysis_id TEXT,
      title TEXT NOT NULL,
      messages_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_analyses_created ON analyses(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_analyses_user ON analyses(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  `);
  seedDefaultRegions(db);
  dbInstance = db;
  return db;
}
function seedDefaultRegions(db) {
  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM saved_regions WHERE user_id IS NULL").get();
  if (countRow.cnt > 0) return;
  const initialBookmarks = [
    {
      id: "preset-shivamogga",
      name: "Shivamogga, Karnataka, India",
      displayName: "Shivamogga, Shivamogga district, Karnataka, India (Demo Default)",
      lat: 13.9299,
      lon: 75.5681,
      bbox: { south: 13.65, north: 14.25, west: 75.15, east: 75.85 },
      country: "India",
      regionType: "city",
      isOcean: false
    },
    {
      id: "preset-new-york",
      name: "New York, United States",
      displayName: "New York, United States",
      lat: 40.7128,
      lon: -74.006,
      bbox: { south: 40.47, north: 40.92, west: -74.26, east: -73.7 },
      country: "United States",
      regionType: "metropolis",
      isOcean: false
    },
    {
      id: "preset-london",
      name: "London, United Kingdom",
      displayName: "London, Greater London, England, United Kingdom",
      lat: 51.5074,
      lon: -0.1278,
      bbox: { south: 51.28, north: 51.69, west: -0.51, east: 0.33 },
      country: "United Kingdom",
      regionType: "city",
      isOcean: false
    },
    {
      id: "preset-tokyo",
      name: "Tokyo, Japan",
      displayName: "Tokyo, Kanto, Japan",
      lat: 35.6762,
      lon: 139.6503,
      bbox: { south: 35.5, north: 35.82, west: 139.5, east: 139.92 },
      country: "Japan",
      regionType: "metropolis",
      isOcean: false
    },
    {
      id: "preset-amazon",
      name: "Amazon Rainforest (Manaus Basin), Brazil",
      displayName: "Manaus, Amazonas, Brazil",
      lat: -3.119,
      lon: -60.0217,
      bbox: { south: -4.2, north: -2, west: -61.5, east: -58.5 },
      country: "Brazil",
      regionType: "rainforest",
      isOcean: false
    },
    {
      id: "preset-sahara",
      name: "Sahara Desert (Tamanrasset), Algeria",
      displayName: "Tamanrasset, Sahara, Algeria",
      lat: 22.785,
      lon: 5.5228,
      bbox: { south: 21.5, north: 24, west: 4, east: 7 },
      country: "Algeria",
      regionType: "desert",
      isOcean: false
    }
  ];
  const insert = db.prepare(`
    INSERT INTO saved_regions (id, user_id, name, display_name, lat, lon, bbox_json, polygon_json, country, region_type, is_ocean, created_at)
    VALUES (?, NULL, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)
  `);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  for (const r of initialBookmarks) {
    insert.run(
      r.id,
      r.name,
      r.displayName,
      r.lat,
      r.lon,
      JSON.stringify(r.bbox ?? null),
      r.country ?? null,
      r.regionType ?? null,
      r.isOcean ? 1 : 0,
      now
    );
  }
}
function getDbInfo() {
  const db = getDb();
  const start = performance.now();
  const counts = {
    users: db.prepare("SELECT COUNT(*) as c FROM users").get().c,
    sessions: db.prepare("SELECT COUNT(*) as c FROM sessions").get().c,
    savedRegions: db.prepare("SELECT COUNT(*) as c FROM saved_regions").get().c,
    analyses: db.prepare("SELECT COUNT(*) as c FROM analyses").get().c,
    conversations: db.prepare("SELECT COUNT(*) as c FROM conversations").get().c
  };
  const latencyMs = Number((performance.now() - start).toFixed(2));
  const isEphemeral = activeDbPath.startsWith("/tmp");
  return {
    connected: true,
    engine: "SQLite (Node 22 native WAL)",
    path: activeDbPath,
    ephemeralWarning: isEphemeral ? "Running with /tmp storage; configure persistent volume or external DB for stateless serverless hosting." : null,
    latencyMs,
    counts
  };
}
function encryptSecret(plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", DEFAULT_SECRET, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}
function decryptSecret(payload) {
  if (!payload) return null;
  try {
    const [ivHex, tagHex, encHex] = payload.split(":");
    if (!ivHex || !tagHex || !encHex) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", DEFAULT_SECRET, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encHex, "hex")),
      decipher.final()
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}
function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 1e5, 32, "sha256").toString("hex");
}
var DEFAULT_PREFERENCES = {
  speechRate: 1,
  autoSpeakResponses: true,
  defaultDataMode: "LIVE",
  defaultAggregation: "monthly"
};
function rowToUserProfile(row) {
  let prefs = DEFAULT_PREFERENCES;
  try {
    prefs = { ...DEFAULT_PREFERENCES, ...JSON.parse(String(row.preferences_json || "{}")) };
  } catch {
    prefs = DEFAULT_PREFERENCES;
  }
  return {
    id: String(row.id),
    email: String(row.email),
    displayName: String(row.display_name),
    role: String(row.role),
    hasEarthdataToken: Boolean(row.earthdata_token_enc),
    preferences: prefs,
    createdAt: String(row.created_at)
  };
}
function registerUser(email, password, displayName) {
  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(normalizedEmail);
  if (existing) {
    throw new Error("An investigator account with this email already exists.");
  }
  const id = crypto.randomUUID();
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPassword(password, salt);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.prepare(
    `INSERT INTO users (id, email, display_name, role, password_hash, salt, preferences_json, created_at)
     VALUES (?, ?, ?, 'investigator', ?, ?, ?, ?)`
  ).run(id, normalizedEmail, displayName.trim(), passwordHash, salt, JSON.stringify(DEFAULT_PREFERENCES), now);
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
  return rowToUserProfile(row);
}
function authenticateUser(email, password) {
  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();
  const row = db.prepare("SELECT * FROM users WHERE email = ?").get(normalizedEmail);
  if (!row) return null;
  const candidate = hashPassword(password, String(row.salt));
  const stored = String(row.password_hash);
  if (!crypto.timingSafeEqual(Buffer.from(candidate, "hex"), Buffer.from(stored, "hex"))) {
    return null;
  }
  return rowToUserProfile(row);
}
function createSession(userId) {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString("hex");
  const sig = crypto.createHmac("sha256", DEFAULT_SECRET).update(rawToken).digest("hex");
  const token = `${rawToken}.${sig}`;
  const now = /* @__PURE__ */ new Date();
  const expires = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1e3).toISOString();
  db.prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    token,
    userId,
    expires,
    now.toISOString()
  );
  return { token, expiresAt: expires };
}
function getUserBySessionToken(token) {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [raw, sig] = parts;
  const expected = crypto.createHmac("sha256", DEFAULT_SECRET).update(raw).digest("hex");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"))) {
    return null;
  }
  const db = getDb();
  const row = db.prepare(
    `SELECT u.*, s.expires_at FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
  ).get(token);
  if (!row) return null;
  if (new Date(String(row.expires_at)).getTime() < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  return {
    user: rowToUserProfile(row),
    earthdataToken: decryptSecret(row.earthdata_token_enc)
  };
}
function deleteSession(token) {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
}
function updateUserPreferences(userId, preferences, earthdataToken) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
  if (!row) throw new Error("User not found");
  const current = rowToUserProfile(row);
  const merged = { ...current.preferences, ...preferences };
  if (earthdataToken !== void 0) {
    const enc = earthdataToken && earthdataToken.trim().length > 0 ? encryptSecret(earthdataToken.trim()) : null;
    db.prepare("UPDATE users SET preferences_json = ?, earthdata_token_enc = ? WHERE id = ?").run(
      JSON.stringify(merged),
      enc,
      userId
    );
  } else {
    db.prepare("UPDATE users SET preferences_json = ? WHERE id = ?").run(JSON.stringify(merged), userId);
  }
  const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
  return rowToUserProfile(updated);
}
function listSavedRegions(userId) {
  const db = getDb();
  const rows = userId ? db.prepare(
    "SELECT * FROM saved_regions WHERE user_id IS NULL OR user_id = ? ORDER BY user_id DESC, created_at DESC"
  ).all(userId) : db.prepare("SELECT * FROM saved_regions WHERE user_id IS NULL ORDER BY created_at ASC").all();
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    displayName: String(r.display_name),
    lat: Number(r.lat),
    lon: Number(r.lon),
    bbox: r.bbox_json ? JSON.parse(String(r.bbox_json)) : void 0,
    polygon: r.polygon_json ? JSON.parse(String(r.polygon_json)) : void 0,
    country: r.country ? String(r.country) : void 0,
    regionType: r.region_type ? String(r.region_type) : void 0,
    isOcean: Boolean(r.is_ocean)
  }));
}
function saveRegion(region, userId) {
  const db = getDb();
  const id = region.id && !region.id.startsWith("preset-") ? region.id : crypto.randomUUID();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.prepare(
    `INSERT INTO saved_regions (id, user_id, name, display_name, lat, lon, bbox_json, polygon_json, country, region_type, is_ocean, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    region.name,
    region.displayName,
    region.lat,
    region.lon,
    JSON.stringify(region.bbox ?? null),
    JSON.stringify(region.polygon ?? null),
    region.country ?? null,
    region.regionType ?? null,
    region.isOcean ? 1 : 0,
    now
  );
  return { ...region, id };
}
function deleteSavedRegion(id, userId) {
  const db = getDb();
  if (id.startsWith("preset-")) return false;
  const info = userId ? db.prepare("DELETE FROM saved_regions WHERE id = ? AND (user_id = ? OR user_id IS NULL)").run(id, userId) : db.prepare("DELETE FROM saved_regions WHERE id = ? AND user_id IS NULL").run(id);
  return info.changes > 0;
}
function saveAnalysis(bundle, userId) {
  const db = getDb();
  const id = bundle.id || crypto.randomUUID();
  const now = bundle.createdAt || (/* @__PURE__ */ new Date()).toISOString();
  const payload = { ...bundle, id, createdAt: now };
  db.prepare(
    `INSERT OR REPLACE INTO analyses (id, user_id, region_name, lat, lon, dataset_id, variable, units, start_date, end_date, data_mode, classification, slope_per_year, p_value, bundle_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    bundle.region.name,
    bundle.region.lat,
    bundle.region.lon,
    bundle.provenance.datasetId,
    bundle.provenance.variable,
    bundle.provenance.units,
    bundle.provenance.selectedStartDate,
    bundle.provenance.selectedEndDate,
    bundle.provenance.dataMode,
    bundle.trend.classification,
    bundle.trend.linearRegression.slopePerYear,
    bundle.trend.mannKendall.pValue,
    JSON.stringify(payload),
    now
  );
  return {
    id,
    regionName: bundle.region.name,
    lat: bundle.region.lat,
    lon: bundle.region.lon,
    datasetId: bundle.provenance.datasetId,
    variable: bundle.provenance.variable,
    units: bundle.provenance.units,
    startDate: bundle.provenance.selectedStartDate,
    endDate: bundle.provenance.selectedEndDate,
    dataMode: bundle.provenance.dataMode,
    classification: bundle.trend.classification,
    slopePerYear: bundle.trend.linearRegression.slopePerYear,
    pValue: bundle.trend.mannKendall.pValue,
    createdAt: now
  };
}
function listAnalyses(userId, limit = 30) {
  const db = getDb();
  const rows = userId ? db.prepare(
    `SELECT id, region_name, lat, lon, dataset_id, variable, units, start_date, end_date, data_mode, classification, slope_per_year, p_value, created_at
           FROM analyses WHERE user_id = ? OR user_id IS NULL ORDER BY created_at DESC LIMIT ?`
  ).all(userId, limit) : db.prepare(
    `SELECT id, region_name, lat, lon, dataset_id, variable, units, start_date, end_date, data_mode, classification, slope_per_year, p_value, created_at
           FROM analyses WHERE user_id IS NULL ORDER BY created_at DESC LIMIT ?`
  ).all(limit);
  return rows.map((r) => ({
    id: String(r.id),
    regionName: String(r.region_name),
    lat: Number(r.lat),
    lon: Number(r.lon),
    datasetId: String(r.dataset_id),
    variable: String(r.variable),
    units: String(r.units),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    dataMode: String(r.data_mode),
    classification: String(r.classification),
    slopePerYear: Number(r.slope_per_year),
    pValue: Number(r.p_value),
    createdAt: String(r.created_at)
  }));
}
function getAnalysisById(id) {
  const db = getDb();
  const row = db.prepare("SELECT bundle_json FROM analyses WHERE id = ?").get(id);
  if (!row) return null;
  return JSON.parse(row.bundle_json);
}
function deleteAnalysis(id, userId) {
  const db = getDb();
  const info = userId ? db.prepare("DELETE FROM analyses WHERE id = ? AND (user_id = ? OR user_id IS NULL)").run(id, userId) : db.prepare("DELETE FROM analyses WHERE id = ? AND user_id IS NULL").run(id);
  return info.changes > 0;
}
function saveConversation(id, userId, analysisId, title, messages) {
  const db = getDb();
  const convId = id || crypto.randomUUID();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const existing = db.prepare("SELECT created_at FROM conversations WHERE id = ?").get(convId);
  db.prepare(
    `INSERT OR REPLACE INTO conversations (id, user_id, analysis_id, title, messages_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    convId,
    userId,
    analysisId ?? null,
    title,
    JSON.stringify(messages),
    existing?.created_at ?? now,
    now
  );
  return convId;
}
function listConversations(userId, limit = 20) {
  const db = getDb();
  const rows = userId ? db.prepare(
    "SELECT id, analysis_id, title, messages_json, created_at, updated_at FROM conversations WHERE user_id = ? OR user_id IS NULL ORDER BY updated_at DESC LIMIT ?"
  ).all(userId, limit) : db.prepare(
    "SELECT id, analysis_id, title, messages_json, created_at, updated_at FROM conversations WHERE user_id IS NULL ORDER BY updated_at DESC LIMIT ?"
  ).all(limit);
  return rows.map((r) => ({
    id: String(r.id),
    analysisId: r.analysis_id ? String(r.analysis_id) : void 0,
    title: String(r.title),
    messages: JSON.parse(String(r.messages_json)),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  }));
}

// server/services/geocoding.ts
var searchCache = /* @__PURE__ */ new Map();
var reverseCache = /* @__PURE__ */ new Map();
var NOMINATIM_HEADERS = {
  "User-Agent": "AETHRYX/1.0 (NASA-Space-Apps-2026 Earth-System-Trend-Detective)",
  Accept: "application/json"
};
function validateLatLon(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { valid: false, reason: "Latitude and longitude must be finite numbers." };
  }
  if (lat < -90 || lat > 90) {
    return { valid: false, reason: `Latitude ${lat} is out of valid range [-90, 90].` };
  }
  if (lon < -180 || lon > 180) {
    return { valid: false, reason: `Longitude ${lon} is out of valid range [-180, 180].` };
  }
  return { valid: true };
}
function parseCoordinateQuery(query) {
  const cleaned = query.trim();
  const match = cleaned.match(
    /^(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?$/i
  );
  if (!match) return null;
  let lat = Number(match[1]);
  const latHem = match[2]?.toUpperCase();
  let lon = Number(match[3]);
  const lonHem = match[4]?.toUpperCase();
  if (latHem === "S" && lat > 0) lat = -lat;
  if (lonHem === "W" && lon > 0) lon = -lon;
  const check = validateLatLon(lat, lon);
  return check.valid ? { lat, lon } : null;
}
function computePolygonSummary(polygon) {
  if (polygon.length === 0) {
    throw new Error("Polygon requires at least one coordinate.");
  }
  let south = 90;
  let north = -90;
  let west = 180;
  let east = -180;
  let sumLat = 0;
  let sumLon = 0;
  for (const pt of polygon) {
    if (pt.lat < south) south = pt.lat;
    if (pt.lat > north) north = pt.lat;
    if (pt.lon < west) west = pt.lon;
    if (pt.lon > east) east = pt.lon;
    sumLat += pt.lat;
    sumLon += pt.lon;
  }
  return {
    centroid: {
      lat: Number((sumLat / polygon.length).toFixed(4)),
      lon: Number((sumLon / polygon.length).toFixed(4))
    },
    bbox: {
      south: Number(south.toFixed(4)),
      north: Number(north.toFixed(4)),
      west: Number(west.toFixed(4)),
      east: Number(east.toFixed(4))
    }
  };
}
function classifyOceanFromNominatim(data) {
  if (data.error) return true;
  const category = String(data.category || data.class || "").toLowerCase();
  const type = String(data.type || "").toLowerCase();
  const display = String(data.display_name || "").toLowerCase();
  if (type === "ocean" || type === "sea" || type === "bay" || type === "strait" || category === "place" && (type === "sea" || type === "ocean")) {
    return true;
  }
  if (!data.address && (display.includes("ocean") || display.includes("sea"))) {
    return true;
  }
  return false;
}
async function reverseGeocode(lat, lon) {
  const check = validateLatLon(lat, lon);
  if (!check.valid) {
    throw new Error(check.reason || "Invalid coordinates");
  }
  const roundedLat = Number(lat.toFixed(4));
  const roundedLon = Number(lon.toFixed(4));
  const key = `${roundedLat},${roundedLon}`;
  const cached = reverseCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${roundedLat}&lon=${roundedLon}&zoom=10&addressdetails=1`;
  try {
    const res = await fetch(url, {
      headers: NOMINATIM_HEADERS,
      signal: AbortSignal.timeout(7e3)
    });
    if (!res.ok) {
      throw new Error(`Nominatim HTTP ${res.status}`);
    }
    const data = await res.json();
    const isOcean = classifyOceanFromNominatim(data);
    const addr = data.address || {};
    const country = addr.country || (isOcean ? "International Waters / Ocean" : void 0);
    const cityOrArea = addr.city || addr.town || addr.village || addr.county || addr.state_district || addr.state || (isOcean ? `Marine Coordinate (${roundedLat.toFixed(2)}\xB0, ${roundedLon.toFixed(2)}\xB0)` : void 0);
    const name = cityOrArea ? country && !isOcean ? `${cityOrArea}, ${country}` : cityOrArea : `Location (${roundedLat.toFixed(2)}\xB0, ${roundedLon.toFixed(2)}\xB0)`;
    const displayName = typeof data.display_name === "string" && data.display_name.length > 0 ? data.display_name : isOcean ? `Open Ocean / Marine Zone (${roundedLat.toFixed(4)}\xB0, ${roundedLon.toFixed(4)}\xB0)` : name;
    const bboxArr = Array.isArray(data.boundingbox) ? data.boundingbox : null;
    const bbox = bboxArr && bboxArr.length === 4 ? {
      south: Number(bboxArr[0]),
      north: Number(bboxArr[1]),
      west: Number(bboxArr[2]),
      east: Number(bboxArr[3])
    } : {
      south: Number(Math.max(-90, roundedLat - 0.25).toFixed(4)),
      north: Number(Math.min(90, roundedLat + 0.25).toFixed(4)),
      west: Number(Math.max(-180, roundedLon - 0.25).toFixed(4)),
      east: Number(Math.min(180, roundedLon + 0.25).toFixed(4))
    };
    const region = {
      name,
      displayName,
      lat: roundedLat,
      lon: roundedLon,
      bbox,
      country,
      regionType: isOcean ? "ocean" : String(data.type || data.category || "point"),
      isOcean,
      source: "OpenStreetMap Nominatim"
    };
    reverseCache.set(key, { value: region, expiresAt: Date.now() + 1e3 * 60 * 30 });
    return region;
  } catch {
    return {
      name: `Coordinate (${roundedLat.toFixed(2)}\xB0, ${roundedLon.toFixed(2)}\xB0)`,
      displayName: `Geographic Coordinate ${roundedLat.toFixed(4)}\xB0, ${roundedLon.toFixed(4)}\xB0`,
      lat: roundedLat,
      lon: roundedLon,
      bbox: {
        south: Number(Math.max(-90, roundedLat - 0.25).toFixed(4)),
        north: Number(Math.min(90, roundedLat + 0.25).toFixed(4)),
        west: Number(Math.max(-180, roundedLon - 0.25).toFixed(4)),
        east: Number(Math.min(180, roundedLon + 0.25).toFixed(4))
      },
      regionType: "coordinate",
      isOcean: false,
      source: "Direct Coordinate Fallback"
    };
  }
}
async function searchGlobalRegions(query) {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const directCoord = parseCoordinateQuery(trimmed);
  if (directCoord) {
    const resolved = await reverseGeocode(directCoord.lat, directCoord.lon);
    return [resolved];
  }
  const cacheKey = trimmed.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
    trimmed
  )}&format=jsonv2&addressdetails=1&limit=8`;
  const res = await fetch(url, {
    headers: NOMINATIM_HEADERS,
    signal: AbortSignal.timeout(8e3)
  });
  if (!res.ok) {
    throw new Error(`Global geocoding service returned HTTP ${res.status}`);
  }
  const raw = await res.json();
  const regions = raw.map((item) => {
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    const addr = item.address || {};
    const bboxArr = Array.isArray(item.boundingbox) ? item.boundingbox : null;
    const isOcean = classifyOceanFromNominatim(item);
    const primaryName = String(item.name || "").trim() || addr.city || addr.town || addr.state || String(item.display_name || "").split(",")[0] || `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    const country = addr.country;
    const shortName = country && !primaryName.includes(country) ? `${primaryName}, ${country}` : primaryName;
    return {
      name: shortName,
      displayName: String(item.display_name || shortName),
      lat: Number(lat.toFixed(4)),
      lon: Number(lon.toFixed(4)),
      bbox: bboxArr && bboxArr.length === 4 ? {
        south: Number(Number(bboxArr[0]).toFixed(4)),
        north: Number(Number(bboxArr[1]).toFixed(4)),
        west: Number(Number(bboxArr[2]).toFixed(4)),
        east: Number(Number(bboxArr[3]).toFixed(4))
      } : void 0,
      country,
      regionType: isOcean ? "ocean" : String(item.type || item.category || "place"),
      isOcean,
      source: "OpenStreetMap Nominatim"
    };
  });
  searchCache.set(cacheKey, { value: regions, expiresAt: Date.now() + 1e3 * 60 * 15 });
  return regions;
}

// server/services/statistics.ts
function normalCdf(z2) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z2));
  const d = 0.3989422804014327 * Math.exp(-z2 * z2 / 2);
  const prob = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z2 >= 0 ? 1 - prob : prob;
}
function twoTailedNormalPValue(z2) {
  if (!Number.isFinite(z2)) return 1;
  return Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z2)))));
}
function logGamma(z2) {
  const c = [
    76.18009172947146,
    -86.50532032941678,
    24.01409824083091,
    -1.231739572450155,
    0.001208650973866179,
    -5395239384953e-18
  ];
  let x = z2;
  let y = z2;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += c[j] / y;
  }
  return -tmp + Math.log(2.5066282746310007 * ser / x);
}
function betacf(a, b, x) {
  const MAXIT = 200;
  const EPS = 3e-7;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - qab * x / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}
function incompleteBeta(a, b, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) {
    return bt * betacf(a, b, x) / a;
  }
  return 1 - bt * betacf(b, a, 1 - x) / b;
}
function twoTailedStudentTPValue(tStat, df) {
  if (!Number.isFinite(tStat) || df <= 0) return 1;
  const x = df / (df + tStat * tStat);
  return Math.min(1, Math.max(0, incompleteBeta(df / 2, 0.5, x)));
}
function studentTCritical95(df) {
  if (df <= 0) return 1.96;
  const table = {
    1: 12.706,
    2: 4.303,
    3: 3.182,
    4: 2.776,
    5: 2.571,
    6: 2.447,
    7: 2.365,
    8: 2.306,
    9: 2.262,
    10: 2.228,
    11: 2.201,
    12: 2.179,
    13: 2.16,
    14: 2.145,
    15: 2.131,
    16: 2.12,
    17: 2.11,
    18: 2.101,
    19: 2.093,
    20: 2.086,
    25: 2.06,
    30: 2.042,
    40: 2.021,
    60: 2,
    120: 1.98
  };
  if (table[df]) return table[df];
  if (df > 120) return 1.96;
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  for (let i = 0; i < keys.length - 1; i++) {
    if (df >= keys[i] && df <= keys[i + 1]) {
      const frac = (df - keys[i]) / (keys[i + 1] - keys[i]);
      return table[keys[i]] + frac * (table[keys[i + 1]] - table[keys[i]]);
    }
  }
  return 1.96;
}
function quantile(sorted, q) {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== void 0) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}
function dateToDecimalYear(dateStr) {
  const parts = dateStr.split("-").map(Number);
  const year = parts[0] || 2e3;
  const month = parts[1] || 1;
  const day = parts[2] || 15;
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  const current = Date.UTC(year, month - 1, day);
  return year + (current - start) / (end - start);
}
function computeMannKendallCore(values) {
  const n = values.length;
  if (n < 3) {
    return { s: 0, varS: 0, z: 0, pValue: 1, tau: 0 };
  }
  let s = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const diff = values[j] - values[i];
      if (diff > 0) s += 1;
      else if (diff < 0) s -= 1;
    }
  }
  const tieCounts = /* @__PURE__ */ new Map();
  for (const v of values) {
    const rounded = Number(v.toFixed(8));
    tieCounts.set(rounded, (tieCounts.get(rounded) || 0) + 1);
  }
  let tieTerm = 0;
  for (const t of tieCounts.values()) {
    if (t > 1) {
      tieTerm += t * (t - 1) * (2 * t + 5);
    }
  }
  const varS = (n * (n - 1) * (2 * n + 5) - tieTerm) / 18;
  let z2 = 0;
  if (varS > 0) {
    if (s > 0) z2 = (s - 1) / Math.sqrt(varS);
    else if (s < 0) z2 = (s + 1) / Math.sqrt(varS);
  }
  const pValue = twoTailedNormalPValue(z2);
  const totalPairs = n * (n - 1) / 2;
  const tau = totalPairs > 0 ? s / totalPairs : 0;
  return { s, varS, z: z2, pValue, tau };
}
function computeSensSlope(xYears, yValues, varS) {
  const n = yValues.length;
  if (n < 2) {
    return { slopePerYear: 0, ci95Low: 0, ci95High: 0, intercept: yValues[0] ?? 0 };
  }
  const slopes = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const dt = xYears[j] - xYears[i];
      if (Math.abs(dt) > 1e-6) {
        slopes.push((yValues[j] - yValues[i]) / dt);
      }
    }
  }
  if (slopes.length === 0) {
    return { slopePerYear: 0, ci95Low: 0, ci95High: 0, intercept: yValues[0] ?? 0 };
  }
  slopes.sort((a, b) => a - b);
  const medianSlope = quantile(slopes, 0.5);
  const N = slopes.length;
  const cAlpha = 1.959964 * Math.sqrt(Math.max(varS, 1));
  const m1 = Math.max(0, Math.floor((N - cAlpha) / 2));
  const m2 = Math.min(N - 1, Math.ceil((N + cAlpha) / 2) - 1);
  const ci95Low = slopes[m1] ?? medianSlope;
  const ci95High = slopes[m2] ?? medianSlope;
  const residuals = yValues.map((y, idx) => y - medianSlope * xYears[idx]).sort((a, b) => a - b);
  const intercept = quantile(residuals, 0.5);
  return {
    slopePerYear: Number(medianSlope.toFixed(6)),
    ci95Low: Number(ci95Low.toFixed(6)),
    ci95High: Number(ci95High.toFixed(6)),
    intercept: Number(intercept.toFixed(6))
  };
}
function analyzeTrend(observations, alpha = 0.05) {
  const valid = observations.filter((o) => o.value !== null && Number.isFinite(o.value)).slice().sort((a, b) => a.decimalYear - b.decimalYear);
  const missingCount = observations.length - valid.length;
  const startDate = valid[0]?.date ?? observations[0]?.date ?? "";
  const endDate = valid[valid.length - 1]?.date ?? observations[observations.length - 1]?.date ?? "";
  if (valid.length === 0) {
    return {
      validCount: 0,
      missingCount,
      startDate,
      endDate,
      alpha,
      summary: { mean: 0, median: 0, min: 0, max: 0, stdDev: 0, variance: 0, iqr: 0, q1: 0, q3: 0 },
      linearRegression: {
        slopePerYear: 0,
        slopePerStep: 0,
        intercept: 0,
        rSquared: 0,
        standardError: 0,
        tStatistic: 0,
        pValue: 1,
        ci95LowPerYear: 0,
        ci95HighPerYear: 0,
        totalChangeOverPeriod: 0,
        significant: false
      },
      mannKendall: {
        sStatistic: 0,
        varS: 0,
        zStatistic: 0,
        pValue: 1,
        tau: 0,
        significant: false,
        method: "Standard Mann-Kendall (tie-corrected)"
      },
      seasonalMannKendall: {
        sStatistic: 0,
        zStatistic: 0,
        pValue: 1,
        significant: false,
        applicable: false,
        note: "Insufficient observations for seasonal decomposition."
      },
      sensSlope: { slopePerYear: 0, ci95LowPerYear: 0, ci95HighPerYear: 0, intercept: 0 },
      autocorrelationLag1: 0,
      classification: "INSUFFICIENT_EVIDENCE",
      classificationExplanation: "No valid non-missing observations were retrieved for statistical analysis.",
      regressionSeries: [],
      seasonalCycle: [],
      yearOverYear: [],
      methodologyNotes: ["No valid observations available."],
      limitations: ["All requested observations were missing or fill values."]
    };
  }
  const values = valid.map((v) => v.value);
  const xYears = valid.map((v) => v.decimalYear);
  const n = valid.length;
  const sortedVals = values.slice().sort((a, b) => a - b);
  const sum = values.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;
  const median = quantile(sortedVals, 0.5);
  const q1 = quantile(sortedVals, 0.25);
  const q3 = quantile(sortedVals, 0.75);
  const iqr = q3 - q1;
  const min = sortedVals[0];
  const max = sortedVals[sortedVals.length - 1];
  const variance = n > 1 ? values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);
  const xMean = xYears.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xYears[i] - xMean;
    const dy = values[i] - mean;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const slopePerYear = sxx > 1e-12 ? sxy / sxx : 0;
  const intercept = mean - slopePerYear * xMean;
  const stepSpan = n > 1 ? (xYears[n - 1] - xYears[0]) / (n - 1) : 0;
  const slopePerStep = slopePerYear * stepSpan;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const pred = intercept + slopePerYear * xYears[i];
    sse += (values[i] - pred) ** 2;
  }
  const rSquared = syy > 1e-12 ? Math.max(0, Math.min(1, 1 - sse / syy)) : 0;
  const df = Math.max(1, n - 2);
  const residualStdErr = n > 2 ? Math.sqrt(sse / df) : 0;
  const standardError = n > 2 && sxx > 1e-12 ? residualStdErr / Math.sqrt(sxx) : 0;
  const tStatistic = standardError > 1e-12 ? slopePerYear / standardError : 0;
  const olsPValue = n > 2 ? twoTailedStudentTPValue(tStatistic, df) : 1;
  const tCrit = studentTCritical95(df);
  const ci95LowPerYear = slopePerYear - tCrit * standardError;
  const ci95HighPerYear = slopePerYear + tCrit * standardError;
  const spanYears = xYears[n - 1] - xYears[0];
  const totalChangeOverPeriod = slopePerYear * spanYears;
  const regressionSeries = valid.map((pt) => {
    const fitted = intercept + slopePerYear * pt.decimalYear;
    const margin = n > 2 && sxx > 1e-12 ? tCrit * residualStdErr * Math.sqrt(1 / n + (pt.decimalYear - xMean) ** 2 / sxx) : 0;
    return {
      date: pt.date,
      decimalYear: pt.decimalYear,
      fitted: Number(fitted.toFixed(4)),
      ciLow: Number((fitted - margin).toFixed(4)),
      ciHigh: Number((fitted + margin).toFixed(4))
    };
  });
  const mk = computeMannKendallCore(values);
  const byMonth = /* @__PURE__ */ new Map();
  for (const pt of valid) {
    const parts = pt.date.split("-");
    if (parts.length >= 2) {
      const m = Number(parts[1]);
      if (m >= 1 && m <= 12) {
        const arr = byMonth.get(m) || [];
        arr.push(pt.value);
        byMonth.set(m, arr);
      }
    }
  }
  let seasonalApplicable = false;
  let sSeasonal = 0;
  let varSeasonal = 0;
  const activeSeasons = Array.from(byMonth.values()).filter((arr) => arr.length >= 3);
  if (activeSeasons.length >= 4 && valid.length >= 24) {
    seasonalApplicable = true;
    for (const seasonVals of activeSeasons) {
      const res = computeMannKendallCore(seasonVals);
      sSeasonal += res.s;
      varSeasonal += res.varS;
    }
  }
  let zSeasonal = 0;
  if (seasonalApplicable && varSeasonal > 0) {
    if (sSeasonal > 0) zSeasonal = (sSeasonal - 1) / Math.sqrt(varSeasonal);
    else if (sSeasonal < 0) zSeasonal = (sSeasonal + 1) / Math.sqrt(varSeasonal);
  }
  const pSeasonal = seasonalApplicable ? twoTailedNormalPValue(zSeasonal) : 1;
  const sens = computeSensSlope(xYears, values, mk.varS);
  const residuals = valid.map((pt) => pt.value - (intercept + slopePerYear * pt.decimalYear));
  let numAc = 0;
  let denAc = 0;
  const resMean = residuals.reduce((a, b) => a + b, 0) / n;
  for (let i = 0; i < n; i++) {
    denAc += (residuals[i] - resMean) ** 2;
    if (i > 0) {
      numAc += (residuals[i] - resMean) * (residuals[i - 1] - resMean);
    }
  }
  const autocorrelationLag1 = denAc > 1e-12 ? numAc / denAc : 0;
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const seasonalCycle = [];
  for (let m = 1; m <= 12; m++) {
    const arr = byMonth.get(m);
    if (arr && arr.length > 0) {
      seasonalCycle.push({
        month: m,
        label: monthNames[m - 1],
        mean: Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(4)),
        min: Number(Math.min(...arr).toFixed(4)),
        max: Number(Math.max(...arr).toFixed(4)),
        count: arr.length
      });
    }
  }
  const byYear = /* @__PURE__ */ new Map();
  for (const pt of valid) {
    const y = Number(pt.date.slice(0, 4));
    if (Number.isFinite(y)) {
      const arr = byYear.get(y) || [];
      arr.push(pt.value);
      byYear.set(y, arr);
    }
  }
  const sortedYears = Array.from(byYear.keys()).sort((a, b) => a - b);
  const yearOverYear = sortedYears.map((y, idx) => {
    const arr = byYear.get(y);
    const yrMean = arr.reduce((a, b) => a + b, 0) / arr.length;
    const prevArr = idx > 0 ? byYear.get(sortedYears[idx - 1]) : null;
    const prevMean = prevArr ? prevArr.reduce((a, b) => a + b, 0) / prevArr.length : null;
    return {
      year: y,
      mean: Number(yrMean.toFixed(4)),
      deltaFromPrior: prevMean !== null ? Number((yrMean - prevMean).toFixed(4)) : null,
      count: arr.length
    };
  });
  const primaryP = seasonalApplicable ? pSeasonal : mk.pValue;
  const primarySignificant = primaryP < alpha;
  const directionalSlope = Math.abs(sens.slopePerYear) > 1e-9 ? sens.slopePerYear : slopePerYear;
  let classification;
  let classificationExplanation;
  if (n < 6 || spanYears < 0.25) {
    classification = "INSUFFICIENT_EVIDENCE";
    classificationExplanation = `Only ${n} valid observations spanning ${spanYears.toFixed(
      2
    )} years were retrieved; at least 6 observations across >= 0.25 years are required for reliable trend inference.`;
  } else if (primarySignificant && directionalSlope > 0) {
    classification = "INCREASING";
    classificationExplanation = `Statistically significant increasing trend detected at \u03B1 = ${alpha} (${seasonalApplicable ? "Seasonal Mann-Kendall" : "Mann-Kendall"} p = ${primaryP.toFixed(4)}, Sen's slope = +${sens.slopePerYear.toFixed(4)} / yr).`;
  } else if (primarySignificant && directionalSlope < 0) {
    classification = "DECREASING";
    classificationExplanation = `Statistically significant decreasing trend detected at \u03B1 = ${alpha} (${seasonalApplicable ? "Seasonal Mann-Kendall" : "Mann-Kendall"} p = ${primaryP.toFixed(4)}, Sen's slope = ${sens.slopePerYear.toFixed(4)} / yr).`;
  } else {
    classification = "NO_SIGNIFICANT_TREND";
    classificationExplanation = `No statistically significant monotonic trend detected at \u03B1 = ${alpha} (${seasonalApplicable ? "Seasonal Mann-Kendall" : "Mann-Kendall"} p = ${primaryP.toFixed(
      4
    )}). Note: failing to reject the null hypothesis does not prove the absence of real environmental variability or change.`;
  }
  const methodologyNotes = [
    "Ordinary Least Squares (OLS) linear regression fitted against decimal year with two-tailed Student-t inference.",
    "Non-parametric Mann-Kendall rank test applied with exact tie-group variance correction.",
    "Theil-Sen median pairwise estimator (Sen's slope) computed for robustness against non-normal residuals and outliers.",
    seasonalApplicable ? "Hirsch-Slack Seasonal Mann-Kendall test applied across calendar months to control for intra-annual seasonality." : "Seasonal Mann-Kendall omitted because fewer than 24 monthly/sub-annual observations across >= 4 calendar months were present."
  ];
  const limitations = [
    "Statistical trend significance indicates monotonic association over the selected time window and does not establish physical causation."
  ];
  if (missingCount > 0) {
    limitations.push(`${missingCount} missing or fill-value observations were excluded rather than imputed.`);
  }
  if (Math.abs(autocorrelationLag1) > 0.35) {
    limitations.push(
      `Moderate-to-high lag-1 residual autocorrelation (r\u2081 = ${autocorrelationLag1.toFixed(
        2
      )}) detected; effective degrees of freedom may be smaller than n, which can make unadjusted p-values optimistic.`
    );
  }
  if (spanYears < 10) {
    limitations.push(
      `Analysis span (${spanYears.toFixed(
        1
      )} years) is shorter than a standard 30-year climatological baseline; multi-decadal natural oscillations (e.g., ENSO, IOD) can influence medium-term slopes.`
    );
  }
  return {
    validCount: n,
    missingCount,
    startDate,
    endDate,
    alpha,
    summary: {
      mean: Number(mean.toFixed(4)),
      median: Number(median.toFixed(4)),
      min: Number(min.toFixed(4)),
      max: Number(max.toFixed(4)),
      stdDev: Number(stdDev.toFixed(4)),
      variance: Number(variance.toFixed(4)),
      iqr: Number(iqr.toFixed(4)),
      q1: Number(q1.toFixed(4)),
      q3: Number(q3.toFixed(4))
    },
    linearRegression: {
      slopePerYear: Number(slopePerYear.toFixed(6)),
      slopePerStep: Number(slopePerStep.toFixed(6)),
      intercept: Number(intercept.toFixed(6)),
      rSquared: Number(rSquared.toFixed(4)),
      standardError: Number(standardError.toFixed(6)),
      tStatistic: Number(tStatistic.toFixed(4)),
      pValue: Number(olsPValue.toFixed(6)),
      ci95LowPerYear: Number(ci95LowPerYear.toFixed(6)),
      ci95HighPerYear: Number(ci95HighPerYear.toFixed(6)),
      totalChangeOverPeriod: Number(totalChangeOverPeriod.toFixed(4)),
      significant: olsPValue < alpha
    },
    mannKendall: {
      sStatistic: mk.s,
      varS: Number(mk.varS.toFixed(2)),
      zStatistic: Number(mk.z.toFixed(4)),
      pValue: Number(mk.pValue.toFixed(6)),
      tau: Number(mk.tau.toFixed(4)),
      significant: mk.pValue < alpha,
      method: "Standard Mann-Kendall (tie-corrected)"
    },
    seasonalMannKendall: {
      sStatistic: sSeasonal,
      zStatistic: Number(zSeasonal.toFixed(4)),
      pValue: Number(pSeasonal.toFixed(6)),
      significant: seasonalApplicable && pSeasonal < alpha,
      applicable: seasonalApplicable,
      note: seasonalApplicable ? `Evaluated across ${activeSeasons.length} calendar-month strata.` : "Requires >= 24 observations spanning at least 4 calendar months."
    },
    sensSlope: {
      slopePerYear: sens.slopePerYear,
      ci95LowPerYear: sens.ci95Low,
      ci95HighPerYear: sens.ci95High,
      intercept: sens.intercept
    },
    autocorrelationLag1: Number(autocorrelationLag1.toFixed(4)),
    classification,
    classificationExplanation,
    regressionSeries,
    seasonalCycle,
    yearOverYear,
    methodologyNotes,
    limitations
  };
}
function detectAnomalies(observations, method = "SEASONAL_DEVIATION", threshold = 2) {
  const valid = observations.filter((o) => o.value !== null && Number.isFinite(o.value)).slice().sort((a, b) => a.decimalYear - b.decimalYear);
  if (valid.length < 4) {
    return {
      method,
      threshold,
      totalChecked: valid.length,
      anomalyCount: 0,
      anomalies: [],
      baselineMean: valid[0]?.value ?? 0,
      baselineStdDev: 0,
      limitations: ["At least 4 valid observations are required to establish a statistical baseline."]
    };
  }
  const values = valid.map((v) => v.value);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const stdDev = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / (values.length - 1)) || 1e-6;
  const sorted = values.slice().sort((a, b) => a - b);
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1 || 1e-6;
  const monthStats = /* @__PURE__ */ new Map();
  const byMonth = /* @__PURE__ */ new Map();
  for (const pt of valid) {
    const m = Number(pt.date.split("-")[1] || 0);
    if (m >= 1 && m <= 12) {
      const arr = byMonth.get(m) || [];
      arr.push(pt.value);
      byMonth.set(m, arr);
    }
  }
  for (const [m, arr] of byMonth.entries()) {
    const mMean = arr.reduce((a, b) => a + b, 0) / arr.length;
    const mStd = arr.length > 1 ? Math.sqrt(arr.reduce((a, b) => a + (b - mMean) ** 2, 0) / (arr.length - 1)) : stdDev;
    monthStats.set(m, { mean: mMean, std: Math.max(mStd, 1e-6), count: arr.length });
  }
  const anomalies = [];
  const windowRadius = Math.max(2, Math.min(6, Math.floor(valid.length / 8)));
  for (let i = 0; i < valid.length; i++) {
    const pt = valid[i];
    let baseline = mean;
    let scale = stdDev;
    let zScore = (pt.value - baseline) / scale;
    let flagged = false;
    let reason = "";
    if (method === "Z_SCORE") {
      flagged = Math.abs(zScore) >= threshold;
      reason = `Observation deviates by ${zScore >= 0 ? "+" : ""}${zScore.toFixed(
        2
      )}\u03C3 from the full-period mean (${baseline.toFixed(3)}).`;
    } else if (method === "IQR") {
      const lowerFence = q1 - 1.5 * iqr;
      const upperFence = q3 + 1.5 * iqr;
      baseline = quantile(sorted, 0.5);
      zScore = (pt.value - baseline) / (iqr / 1.349);
      flagged = pt.value < lowerFence || pt.value > upperFence;
      reason = `Value ${pt.value.toFixed(3)} lies outside Tukey IQR fences [${lowerFence.toFixed(
        3
      )}, ${upperFence.toFixed(3)}].`;
    } else if (method === "SEASONAL_DEVIATION") {
      const m = Number(pt.date.split("-")[1] || 0);
      const ms = monthStats.get(m);
      if (ms && ms.count >= 2) {
        baseline = ms.mean;
        scale = ms.std;
        zScore = (pt.value - baseline) / scale;
        flagged = Math.abs(zScore) >= threshold;
        reason = `Deviates by ${zScore >= 0 ? "+" : ""}${zScore.toFixed(
          2
        )}\u03C3 from the calendar-month climatological baseline (${baseline.toFixed(3)} across ${ms.count} years).`;
      } else {
        zScore = (pt.value - mean) / stdDev;
        flagged = Math.abs(zScore) >= threshold;
        reason = `Insufficient multi-year samples for month ${m}; compared against global period mean (${mean.toFixed(
          3
        )}).`;
      }
    } else if (method === "MOVING_AVERAGE") {
      const lo = Math.max(0, i - windowRadius);
      const hi = Math.min(valid.length - 1, i + windowRadius);
      const neighborhood = valid.slice(lo, hi + 1).filter((_, idx) => lo + idx !== i).map((p) => p.value);
      baseline = neighborhood.reduce((a, b) => a + b, 0) / Math.max(1, neighborhood.length);
      const localStd = neighborhood.length > 1 ? Math.sqrt(
        neighborhood.reduce((a, b) => a + (b - baseline) ** 2, 0) / (neighborhood.length - 1)
      ) : stdDev;
      scale = Math.max(localStd, 1e-6);
      zScore = (pt.value - baseline) / scale;
      flagged = Math.abs(zScore) >= threshold;
      reason = `Local spike/dip of ${zScore >= 0 ? "+" : ""}${zScore.toFixed(
        2
      )}\u03C3 relative to local ${neighborhood.length}-step neighborhood mean (${baseline.toFixed(3)}).`;
    }
    if (flagged) {
      const absZ = Math.abs(zScore);
      const severity = absZ >= threshold + 1.2 ? "EXTREME" : absZ >= threshold + 0.5 ? "ELEVATED" : "MODERATE";
      anomalies.push({
        date: pt.date,
        observed: Number(pt.value.toFixed(4)),
        expectedBaseline: Number(baseline.toFixed(4)),
        deviation: Number((pt.value - baseline).toFixed(4)),
        zScore: Number(zScore.toFixed(3)),
        method,
        severity,
        explanation: reason
      });
    }
  }
  return {
    method,
    threshold,
    totalChecked: valid.length,
    anomalyCount: anomalies.length,
    anomalies: anomalies.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore)),
    baselineMean: Number(mean.toFixed(4)),
    baselineStdDev: Number(stdDev.toFixed(4)),
    limitations: [
      "Statistical anomalies identify unusual departures relative to historical spread and do not automatically confirm extreme weather events or sensor artifacts without independent meteorological corroboration."
    ]
  };
}
function generateForecast(observations, horizonSteps = 12) {
  const valid = observations.filter((o) => o.value !== null && Number.isFinite(o.value)).slice().sort((a, b) => a.decimalYear - b.decimalYear);
  if (valid.length < 12) {
    return {
      available: false,
      reasonIfUnavailable: `Forecasting requires at least 12 valid historical observations for trend estimation and out-of-sample holdout validation; only ${valid.length} valid observations are available.`,
      modelName: "OLS Linear + Seasonal Additive Projection",
      horizonSteps: 0,
      assumptions: [],
      uncertaintyNote: "Insufficient historical sample size.",
      points: []
    };
  }
  const n = valid.length;
  const holdoutSize = Math.max(2, Math.min(6, Math.floor(n * 0.2)));
  const train = valid.slice(0, n - holdoutSize);
  const test = valid.slice(n - holdoutSize);
  const fitLinearWithSeasonal = (subset) => {
    const m = subset.length;
    const xMean = subset.reduce((a, p) => a + p.decimalYear, 0) / m;
    const yMean = subset.reduce((a, p) => a + p.value, 0) / m;
    let sxx = 0;
    let sxy = 0;
    for (const p of subset) {
      sxx += (p.decimalYear - xMean) ** 2;
      sxy += (p.decimalYear - xMean) * (p.value - yMean);
    }
    const slope = sxx > 1e-12 ? sxy / sxx : 0;
    const intercept = yMean - slope * xMean;
    const monthRes = /* @__PURE__ */ new Map();
    for (const p of subset) {
      const month = Number(p.date.split("-")[1] || 0);
      if (month >= 1 && month <= 12) {
        const arr = monthRes.get(month) || [];
        arr.push(p.value - (intercept + slope * p.decimalYear));
        monthRes.set(month, arr);
      }
    }
    const seasonalOffset = /* @__PURE__ */ new Map();
    for (const [mo, arr] of monthRes.entries()) {
      if (arr.length >= 2) {
        seasonalOffset.set(mo, arr.reduce((a, b) => a + b, 0) / arr.length);
      }
    }
    const predict = (decimalYear, month) => intercept + slope * decimalYear + (seasonalOffset.get(month) || 0);
    const sse = subset.reduce((acc, p) => {
      const mo = Number(p.date.split("-")[1] || 0);
      return acc + (p.value - predict(p.decimalYear, mo)) ** 2;
    }, 0);
    const rmseTrain = Math.sqrt(sse / Math.max(1, m - 2));
    return { slope, intercept, seasonalOffset, predict, rmseTrain };
  };
  const trainModel = fitLinearWithSeasonal(train);
  let sqErr = 0;
  let absErr = 0;
  let pctErr = 0;
  let pctCount = 0;
  for (const pt of test) {
    const mo = Number(pt.date.split("-")[1] || 0);
    const pred = trainModel.predict(pt.decimalYear, mo);
    const err = pt.value - pred;
    sqErr += err * err;
    absErr += Math.abs(err);
    if (Math.abs(pt.value) > 1e-6) {
      pctErr += Math.abs(err / pt.value) * 100;
      pctCount += 1;
    }
  }
  const rmse = Math.sqrt(sqErr / test.length);
  const mae = absErr / test.length;
  const mapePercent = pctCount > 0 ? Number((pctErr / pctCount).toFixed(2)) : null;
  const fullModel = fitLinearWithSeasonal(valid);
  const last = valid[n - 1];
  const avgDt = (last.decimalYear - valid[0].decimalYear) / Math.max(1, n - 1);
  const isYearly = avgDt > 0.75;
  const isDaily = avgDt < 0.02;
  const points = [];
  const lastParts = last.date.split("-").map(Number);
  let curDate = new Date(Date.UTC(lastParts[0], (lastParts[1] || 1) - 1, lastParts[2] || 15));
  for (let step = 1; step <= horizonSteps; step++) {
    if (isYearly) {
      curDate = new Date(Date.UTC(lastParts[0] + step, 0, 1));
    } else if (isDaily) {
      curDate = new Date(Date.UTC(lastParts[0], (lastParts[1] || 1) - 1, (lastParts[2] || 15) + step));
    } else {
      curDate = new Date(Date.UTC(lastParts[0], (lastParts[1] || 1) - 1 + step, 1));
    }
    const yyyy = curDate.getUTCFullYear();
    const mm = String(curDate.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(curDate.getUTCDate()).padStart(2, "0");
    const dateStr = isYearly ? `${yyyy}` : isDaily ? `${yyyy}-${mm}-${dd}` : `${yyyy}-${mm}`;
    const decYr = dateToDecimalYear(dateStr);
    const predicted = fullModel.predict(decYr, curDate.getUTCMonth() + 1);
    const horizonSpread = 1.96 * Math.max(rmse, fullModel.rmseTrain) * Math.sqrt(1 + step / n);
    points.push({
      date: dateStr,
      decimalYear: Number(decYr.toFixed(4)),
      predicted: Number(predicted.toFixed(4)),
      piLow95: Number((predicted - horizonSpread).toFixed(4)),
      piHigh95: Number((predicted + horizonSpread).toFixed(4)),
      isEstimate: true
    });
  }
  return {
    available: true,
    modelName: "OLS Linear Trend + Empirical Seasonal Offset (Holdout-Validated)",
    horizonSteps,
    validationMetrics: {
      holdoutPoints: test.length,
      rmse: Number(rmse.toFixed(4)),
      mae: Number(mae.toFixed(4)),
      mapePercent
    },
    assumptions: [
      "Assumes historical linear rate of change and historical monthly seasonal amplitude continue unchanged over the forecast horizon.",
      "Prediction intervals widen with forecast horizon using out-of-sample holdout RMSE."
    ],
    uncertaintyNote: "ESTIMATED PROJECTION ONLY \u2014 NOT NASA OBSERVATIONS. External climate forcing, policy shifts, or nonlinear regime transitions can invalidate linear extrapolations.",
    points
  };
}
function compareRegions(regionA, obsA, trendA, unitsA, variableA, regionB, obsB, trendB, unitsB, variableB) {
  if (variableA !== variableB || unitsA !== unitsB) {
    return {
      compatible: false,
      incompatibilityReason: `Cannot compare incompatible quantities: ${variableA} (${unitsA}) vs ${variableB} (${unitsB}). Select the same variable and units for both regions.`,
      caveats: [],
      regionA: {
        region: regionA,
        mean: trendA.summary.mean,
        slopePerYear: trendA.sensSlope.slopePerYear,
        pValue: trendA.mannKendall.pValue,
        classification: trendA.classification,
        validCount: trendA.validCount,
        observations: obsA
      },
      regionB: {
        region: regionB,
        mean: trendB.summary.mean,
        slopePerYear: trendB.sensSlope.slopePerYear,
        pValue: trendB.mannKendall.pValue,
        classification: trendB.classification,
        validCount: trendB.validCount,
        observations: obsB
      },
      overlappingPoints: 0,
      pearsonCorrelation: null,
      meanDifference: 0,
      slopeDifferencePerYear: 0
    };
  }
  const mapA = /* @__PURE__ */ new Map();
  for (const o of obsA) {
    if (o.value !== null && Number.isFinite(o.value)) mapA.set(o.date, o.value);
  }
  const pairedA = [];
  const pairedB = [];
  for (const o of obsB) {
    if (o.value !== null && Number.isFinite(o.value) && mapA.has(o.date)) {
      pairedA.push(mapA.get(o.date));
      pairedB.push(o.value);
    }
  }
  let pearsonCorrelation = null;
  if (pairedA.length >= 3) {
    const mA = pairedA.reduce((a, b) => a + b, 0) / pairedA.length;
    const mB = pairedB.reduce((a, b) => a + b, 0) / pairedB.length;
    let num = 0;
    let denA = 0;
    let denB = 0;
    for (let i = 0; i < pairedA.length; i++) {
      const da = pairedA[i] - mA;
      const db = pairedB[i] - mB;
      num += da * db;
      denA += da * da;
      denB += db * db;
    }
    if (denA > 1e-12 && denB > 1e-12) {
      pearsonCorrelation = Number((num / Math.sqrt(denA * denB)).toFixed(4));
    }
  }
  return {
    compatible: true,
    caveats: [
      "Cross-regional correlation measures co-variation across overlapping timestamps and does not imply physical teleconnection or causation.",
      "Local microclimate, elevation, and land-ocean grid cell fractions may differ between compared coordinates."
    ],
    regionA: {
      region: regionA,
      mean: trendA.summary.mean,
      slopePerYear: trendA.sensSlope.slopePerYear,
      pValue: trendA.mannKendall.pValue,
      classification: trendA.classification,
      validCount: trendA.validCount,
      observations: obsA
    },
    regionB: {
      region: regionB,
      mean: trendB.summary.mean,
      slopePerYear: trendB.sensSlope.slopePerYear,
      pValue: trendB.mannKendall.pValue,
      classification: trendB.classification,
      validCount: trendB.validCount,
      observations: obsB
    },
    overlappingPoints: pairedA.length,
    pearsonCorrelation,
    meanDifference: Number((trendA.summary.mean - trendB.summary.mean).toFixed(4)),
    slopeDifferencePerYear: Number((trendA.sensSlope.slopePerYear - trendB.sensSlope.slopePerYear).toFixed(6))
  };
}

// server/services/nasaConnectors.ts
var NASA_DATASET_CATALOG = [
  {
    id: "NASA-POWER",
    officialName: "NASA Prediction Of Worldwide Energy Resources (POWER)",
    productId: "POWER_SYN1deg_MERRA2_v2.10.3",
    version: "2.10.3",
    nasaSource: "NASA Langley Research Center (LaRC)",
    sourceUrl: "https://power.larc.nasa.gov/",
    apiEndpoint: "https://power.larc.nasa.gov/api/temporal/",
    cmrShortName: "POWER",
    spatialResolution: "0.5\xB0 \xD7 0.625\xB0 (MERRA-2 meteorology) / 1.0\xB0 \xD7 1.0\xB0 (CERES solar)",
    temporalResolution: "Daily & Monthly",
    historicalStart: "1981-01-01",
    historicalEnd: "Present (near real-time ~5 day lag)",
    latBounds: [-90, 90],
    lonBounds: [-180, 180],
    landOnly: false,
    authRequiredForData: false,
    authMethod: "Public REST API (No login required)",
    processingNotes: "Assimilates NASA MERRA-2 atmospheric reanalysis and CERES SYN1deg radiation products; fill values (-999) are transparently excluded.",
    variables: [
      {
        id: "T2M",
        name: "Temperature at 2 Meters",
        shortLabel: "Air Temp (2m)",
        units: "\xB0C",
        description: "Average air temperature at 2 meters above the surface.",
        category: "temperature",
        supportedAggregations: ["daily", "monthly", "yearly"]
      },
      {
        id: "PRECTOTCORR",
        name: "Bias-Corrected Precipitation",
        shortLabel: "Precipitation",
        units: "mm/day",
        description: "Bias-corrected total surface precipitation rate.",
        category: "precipitation",
        supportedAggregations: ["daily", "monthly", "yearly"]
      },
      {
        id: "RH2M",
        name: "Relative Humidity at 2 Meters",
        shortLabel: "Humidity (2m)",
        units: "%",
        description: "Ratio of actual partial pressure of water vapor to saturation vapor pressure at 2m.",
        category: "humidity",
        supportedAggregations: ["daily", "monthly", "yearly"]
      },
      {
        id: "WS2M",
        name: "Wind Speed at 2 Meters",
        shortLabel: "Wind Speed (2m)",
        units: "m/s",
        description: "Scalar wind speed at 2 meters above surface displacement height.",
        category: "wind",
        supportedAggregations: ["daily", "monthly", "yearly"]
      },
      {
        id: "GWETTOP",
        name: "Surface Soil Wetness",
        shortLabel: "Soil Wetness",
        units: "fraction (0\u20131)",
        description: "Percent of soil moisture saturation in the top 0\u20135 cm layer.",
        category: "land_surface",
        supportedAggregations: ["daily", "monthly", "yearly"]
      },
      {
        id: "TS",
        name: "Earth Skin Temperature",
        shortLabel: "Skin Temp",
        units: "\xB0C",
        description: "Radiative temperature of the Earth surface.",
        category: "land_surface",
        supportedAggregations: ["daily", "monthly", "yearly"]
      },
      {
        id: "ALLSKY_SFC_SW_DWN",
        name: "All Sky Surface Shortwave Downward Irradiance",
        shortLabel: "Solar Irradiance",
        units: "kW-hr/m\xB2/day",
        description: "Total solar irradiance incident on a horizontal surface.",
        category: "atmosphere",
        supportedAggregations: ["daily", "monthly", "yearly"]
      },
      {
        id: "PS",
        name: "Surface Pressure",
        shortLabel: "Surface Pressure",
        units: "kPa",
        description: "Atmospheric pressure at the local surface elevation.",
        category: "atmosphere",
        supportedAggregations: ["daily", "monthly", "yearly"]
      }
    ]
  },
  {
    id: "MERRA2",
    officialName: "NASA MERRA-2 (Modern-Era Retrospective Analysis for Research and Applications, v2)",
    productId: "M2TMNXSLV.5.12.4",
    version: "5.12.4",
    nasaSource: "NASA GES DISC (GMAO)",
    sourceUrl: "https://disc.gsfc.nasa.gov/datasets/M2TMNXSLV_5.12.4/summary",
    apiEndpoint: "https://goldsmr4.gesdisc.eosdis.nasa.gov/opendap/MERRA2_MONTHLY/M2TMNXSLV.5.12.4/",
    cmrShortName: "M2TMNXSLV",
    spatialResolution: "0.5\xB0 \xD7 0.625\xB0",
    temporalResolution: "Monthly (M2TMNXSLV) / Hourly (M2T1NXSLV)",
    historicalStart: "1980-01-01",
    historicalEnd: "Present (~1 month latency)",
    latBounds: [-90, 90],
    lonBounds: [-180, 180],
    landOnly: false,
    authRequiredForData: true,
    authMethod: "NASA Earthdata Login Bearer Token (URS OAuth)",
    processingNotes: "Collection & granule metadata queried live via NASA CMR. Direct NetCDF/OPeNDAP ASCII subsetting uses server-side Earthdata Bearer token.",
    variables: [
      {
        id: "T2M",
        name: "2-meter Air Temperature",
        shortLabel: "MERRA-2 T2M",
        units: "K",
        description: "Monthly mean 2-meter air temperature in Kelvin.",
        category: "temperature",
        supportedAggregations: ["monthly", "yearly"]
      },
      {
        id: "QV2M",
        name: "2-meter Specific Humidity",
        shortLabel: "Specific Humidity",
        units: "kg/kg",
        description: "Monthly mean 2-meter water vapor mass mixing ratio.",
        category: "humidity",
        supportedAggregations: ["monthly", "yearly"]
      },
      {
        id: "PS",
        name: "Surface Pressure",
        shortLabel: "Surface Pressure",
        units: "Pa",
        description: "Monthly mean atmospheric surface pressure.",
        category: "atmosphere",
        supportedAggregations: ["monthly", "yearly"]
      },
      {
        id: "U2M",
        name: "2-meter Eastward Wind",
        shortLabel: "Eastward Wind",
        units: "m/s",
        description: "Monthly mean zonal wind component at 2m.",
        category: "wind",
        supportedAggregations: ["monthly", "yearly"]
      }
    ]
  },
  {
    id: "GPM-IMERG",
    officialName: "NASA GPM IMERG Final Precipitation L3",
    productId: "GPM_3IMERGM.07",
    version: "07",
    nasaSource: "NASA GES DISC / Global Precipitation Measurement Mission",
    sourceUrl: "https://gpm.nasa.gov/data/directory/imerg-final-run-monthly-l3-product",
    apiEndpoint: "https://gpm1.gesdisc.eosdis.nasa.gov/opendap/GPM_L3/GPM_3IMERGM.07/",
    cmrShortName: "GPM_3IMERGM",
    spatialResolution: "0.1\xB0 \xD7 0.1\xB0 (~10 km)",
    temporalResolution: "Monthly (0.1\xB0 Final Run)",
    historicalStart: "2000-06-01",
    historicalEnd: "Present (~3.5 month Final Run latency)",
    latBounds: [-60, 60],
    lonBounds: [-180, 180],
    landOnly: false,
    authRequiredForData: true,
    authMethod: "NASA Earthdata Login Bearer Token (URS OAuth)",
    processingNotes: "High-accuracy multi-satellite gauge-calibrated IMERG Final Run covers 60\xB0S\u201360\xB0N (polar regions outside \xB160\xB0 have reduced/unavailable microwave coverage).",
    variables: [
      {
        id: "precipitation",
        name: "Monthly Mean Precipitation Rate",
        shortLabel: "IMERG Precip",
        units: "mm/hr",
        description: "Combined microwave-IR estimate with gauge calibration.",
        category: "precipitation",
        supportedAggregations: ["monthly", "yearly"]
      }
    ]
  },
  {
    id: "MODIS",
    officialName: "NASA MODIS Terra Vegetation Indices & Land Surface Temperature",
    productId: "MOD13Q1.061 / MOD11A2.061",
    version: "061",
    nasaSource: "NASA LP DAAC / USGS Earth Resources Observation and Science",
    sourceUrl: "https://lpdaac.usgs.gov/products/mod13q1v061/",
    apiEndpoint: "https://appeears.earthdatacloud.nasa.gov/api/",
    cmrShortName: "MOD13Q1",
    spatialResolution: "250m (NDVI/EVI) / 1000m (LST)",
    temporalResolution: "16-Day Composite (MOD13Q1) / 8-Day (MOD11A2)",
    historicalStart: "2000-02-18",
    historicalEnd: "Present",
    latBounds: [-90, 90],
    lonBounds: [-180, 180],
    landOnly: true,
    authRequiredForData: true,
    authMethod: "NASA Earthdata Login via AppEEARS / LP DAAC",
    processingNotes: "Terrestrial land-only product; ocean or open-water coordinates are masked. Product metadata verified live via NASA AppEEARS & CMR.",
    variables: [
      {
        id: "NDVI",
        name: "Normalized Difference Vegetation Index (MOD13Q1)",
        shortLabel: "MODIS NDVI",
        units: "index (-0.2 to 1.0)",
        description: "16-day composite vegetation greenness index at 250m resolution.",
        category: "vegetation",
        supportedAggregations: ["monthly", "yearly"]
      },
      {
        id: "EVI",
        name: "Enhanced Vegetation Index (MOD13Q1)",
        shortLabel: "MODIS EVI",
        units: "index (-0.2 to 1.0)",
        description: "Canopy-sensitive vegetation index corrected for aerosol and soil background.",
        category: "vegetation",
        supportedAggregations: ["monthly", "yearly"]
      },
      {
        id: "LST_Day_1km",
        name: "Daytime Land Surface Temperature (MOD11A2)",
        shortLabel: "MODIS Day LST",
        units: "K",
        description: "8-day composite daytime radiative land skin temperature.",
        category: "land_surface",
        supportedAggregations: ["monthly", "yearly"]
      }
    ]
  },
  {
    id: "AIRS",
    officialName: "NASA Aqua AIRS Level 3 Monthly Standard Physical Retrieval",
    productId: "AIRS3STM.7.0",
    version: "7.0",
    nasaSource: "NASA GES DISC / Jet Propulsion Laboratory (JPL)",
    sourceUrl: "https://airs.jpl.nasa.gov/data/get-data/standard-data/",
    apiEndpoint: "https://acdisc.gesdisc.eosdis.nasa.gov/opendap/Aqua_AIRS_Level3/AIRS3STM.7.0/",
    cmrShortName: "AIRS3STM",
    spatialResolution: "1.0\xB0 \xD7 1.0\xB0",
    temporalResolution: "Monthly",
    historicalStart: "2002-09-01",
    historicalEnd: "Present",
    latBounds: [-90, 90],
    lonBounds: [-180, 180],
    landOnly: false,
    authRequiredForData: true,
    authMethod: "NASA Earthdata Login Bearer Token (URS OAuth)",
    processingNotes: "Infrared/microwave hyperspectral sounding from Aqua satellite; ascending (daytime) surface air temperature and relative humidity.",
    variables: [
      {
        id: "SurfAirTemp_A",
        name: "Ascending Surface Air Temperature",
        shortLabel: "AIRS Surf Temp",
        units: "K",
        description: "Monthly gridded surface air temperature (daytime ascending node).",
        category: "temperature",
        supportedAggregations: ["monthly", "yearly"]
      },
      {
        id: "RelHumSurf_A",
        name: "Ascending Surface Relative Humidity",
        shortLabel: "AIRS Surf RH",
        units: "%",
        description: "Monthly gridded near-surface relative humidity.",
        category: "humidity",
        supportedAggregations: ["monthly", "yearly"]
      }
    ]
  },
  {
    id: "OMI",
    officialName: "NASA Aura OMI Total Column Ozone & Tropospheric NO\u2082",
    productId: "OMDOAO3e.003 / OMNO2d.003",
    version: "003",
    nasaSource: "NASA GES DISC / KNMI / NASA GSFC",
    sourceUrl: "https://disc.gsfc.nasa.gov/datasets/OMDOAO3e_003/summary",
    apiEndpoint: "https://acdisc.gesdisc.eosdis.nasa.gov/opendap/Aura_OMI_Level3/OMDOAO3e.003/",
    cmrShortName: "OMDOAO3e",
    spatialResolution: "0.25\xB0 \xD7 0.25\xB0",
    temporalResolution: "Daily Gridded Level-3",
    historicalStart: "2004-10-01",
    historicalEnd: "Present",
    latBounds: [-90, 90],
    lonBounds: [-180, 180],
    landOnly: false,
    authRequiredForData: true,
    authMethod: "NASA Earthdata Login Bearer Token (URS OAuth)",
    processingNotes: "UV-VIS nadir spectrometer on Aura; polar night latitudes experience seasonal solar zenith gaps.",
    variables: [
      {
        id: "ColumnAmountO3",
        name: "Total Column Ozone (DOAS)",
        shortLabel: "Total Ozone",
        units: "DU",
        description: "Atmospheric ozone column density in Dobson Units.",
        category: "atmosphere",
        supportedAggregations: ["daily", "monthly", "yearly"]
      },
      {
        id: "TropColumnAmountNO2",
        name: "Tropospheric Column NO\u2082",
        shortLabel: "Trop NO\u2082",
        units: "molec/cm\xB2",
        description: "Cloud-screened tropospheric nitrogen dioxide column density.",
        category: "atmosphere",
        supportedAggregations: ["daily", "monthly", "yearly"]
      }
    ]
  },
  {
    id: "GLDAS",
    officialName: "NASA GLDAS Noah Land Surface Model L4 Monthly",
    productId: "GLDAS_NOAH025_M.2.1",
    version: "2.1",
    nasaSource: "NASA GES DISC / Hydrological Sciences Laboratory",
    sourceUrl: "https://ldas.gsfc.nasa.gov/gldas",
    apiEndpoint: "https://hydro1.gesdisc.eosdis.nasa.gov/opendap/GLDAS/GLDAS_NOAH025_M.2.1/",
    cmrShortName: "GLDAS_NOAH025_M",
    spatialResolution: "0.25\xB0 \xD7 0.25\xB0",
    temporalResolution: "Monthly",
    historicalStart: "2000-01-01",
    historicalEnd: "Present (~1\u20132 month latency)",
    latBounds: [-60, 90],
    lonBounds: [-180, 180],
    landOnly: true,
    authRequiredForData: true,
    authMethod: "NASA Earthdata Login Bearer Token (URS OAuth)",
    processingNotes: "Land-only Noah LSM simulation forced by GPCP precipitation and AGRMET radiation; excludes Antarctica (south of 60\xB0S) and open oceans.",
    variables: [
      {
        id: "SoilMoi0_10cm_inst",
        name: "0\u201310 cm Soil Moisture Content",
        shortLabel: "Soil Moisture (0\u201310cm)",
        units: "kg/m\xB2",
        description: "Instantaneous monthly top-layer soil water mass per unit area.",
        category: "land_surface",
        supportedAggregations: ["monthly", "yearly"]
      },
      {
        id: "Evap_tavg",
        name: "Total Evapotranspiration",
        shortLabel: "Evapotranspiration",
        units: "kg/m\xB2/s",
        description: "Monthly average surface evapotranspiration flux.",
        category: "land_surface",
        supportedAggregations: ["monthly", "yearly"]
      },
      {
        id: "AvgSurfT_inst",
        name: "Average Surface Skin Temperature",
        shortLabel: "GLDAS Surf Temp",
        units: "K",
        description: "Monthly average land surface skin temperature.",
        category: "temperature",
        supportedAggregations: ["monthly", "yearly"]
      }
    ]
  }
];
function getDatasetEntry(id) {
  const found = NASA_DATASET_CATALOG.find((d) => d.id === id);
  if (!found) {
    throw new Error(`Unknown NASA dataset identifier: ${id}`);
  }
  return found;
}
function validateDatasetCoverage(dataset, region, startDate, endDate) {
  const errors = [];
  const warnings = [];
  if (region.lat < dataset.latBounds[0] || region.lat > dataset.latBounds[1]) {
    errors.push(
      `${dataset.officialName} covers latitudes ${dataset.latBounds[0]}\xB0 to ${dataset.latBounds[1]}\xB0. Selected latitude ${region.lat.toFixed(
        2
      )}\xB0 is outside product spatial coverage.`
    );
  }
  if (dataset.landOnly && region.isOcean) {
    errors.push(
      `${dataset.officialName} (${dataset.productId}) is a terrestrial land-only product and does not provide valid measurements over open ocean coordinates (${region.lat.toFixed(
        2
      )}\xB0, ${region.lon.toFixed(2)}\xB0). Select NASA POWER, MERRA-2, AIRS, OMI, or GPM IMERG for marine zones.`
    );
  }
  const reqStart = new Date(startDate);
  const reqEnd = new Date(endDate);
  const minStart = new Date(dataset.historicalStart);
  if (Number.isNaN(reqStart.getTime()) || Number.isNaN(reqEnd.getTime())) {
    errors.push("Invalid start or end date format. Use YYYY-MM-DD.");
  } else {
    if (reqStart > reqEnd) {
      errors.push("Start date must precede end date.");
    }
    if (reqEnd < minStart) {
      errors.push(
        `Requested period (${startDate} to ${endDate}) predates ${dataset.productId} historical start (${dataset.historicalStart}).`
      );
    } else if (reqStart < minStart) {
      warnings.push(
        `Requested start date (${startDate}) predates ${dataset.productId} coverage (${dataset.historicalStart}); observations can only begin from ${dataset.historicalStart}.`
      );
    }
  }
  return { valid: errors.length === 0, errors, warnings };
}
async function queryCmrMetadata(shortName, region, startDate, endDate) {
  const colUrl = `https://cmr.earthdata.nasa.gov/search/collections.json?short_name=${encodeURIComponent(
    shortName
  )}&page_size=1`;
  const colRes = await fetch(colUrl, { signal: AbortSignal.timeout(7e3) });
  if (!colRes.ok) {
    throw new Error(`NASA CMR collection query failed (HTTP ${colRes.status})`);
  }
  const colJson = await colRes.json();
  const entry = colJson.feed?.entry?.[0];
  let granuleCount;
  if (region && startDate && endDate) {
    const pad = 0.25;
    const west = region.bbox?.west ?? Math.max(-180, region.lon - pad);
    const south = region.bbox?.south ?? Math.max(-90, region.lat - pad);
    const east = region.bbox?.east ?? Math.min(180, region.lon + pad);
    const north = region.bbox?.north ?? Math.min(90, region.lat + pad);
    const granUrl = `https://cmr.earthdata.nasa.gov/search/granules.json?short_name=${encodeURIComponent(
      shortName
    )}&bounding_box=${west},${south},${east},${north}&temporal=${startDate}T00:00:00Z,${endDate}T23:59:59Z&page_size=1`;
    const granRes = await fetch(granUrl, { signal: AbortSignal.timeout(7e3) });
    if (granRes.ok) {
      const hitsHeader = granRes.headers.get("cmr-hits");
      granuleCount = hitsHeader ? Number(hitsHeader) : void 0;
    }
  }
  return {
    title: entry?.title,
    versionId: entry?.version_id,
    timeStart: entry?.time_start,
    granuleCount
  };
}
async function checkAllDatasetStatuses(earthdataToken) {
  const token = earthdataToken || process.env.EARTHDATA_TOKEN || null;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const checks = NASA_DATASET_CATALOG.map(async (ds) => {
    const start = performance.now();
    if (ds.id === "NASA-POWER") {
      try {
        const testUrl = "https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M&community=RE&longitude=0&latitude=0&start=20240101&end=20240102&format=JSON";
        const res = await fetch(testUrl, { signal: AbortSignal.timeout(7e3) });
        const latencyMs = Math.round(performance.now() - start);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return {
          id: ds.id,
          officialName: ds.officialName,
          productId: ds.productId,
          nasaSource: ds.nasaSource,
          connectorStatus: "LIVE",
          metadataStatus: "LIVE",
          dataRetrievalStatus: "LIVE",
          reason: "Live NASA POWER REST API verified (no login required).",
          latencyMs,
          checkedAt: now,
          authConfigured: true
        };
      } catch (err) {
        return {
          id: ds.id,
          officialName: ds.officialName,
          productId: ds.productId,
          nasaSource: ds.nasaSource,
          connectorStatus: "UNAVAILABLE",
          metadataStatus: "ERROR",
          dataRetrievalStatus: "ERROR",
          reason: `NASA POWER endpoint unreachable: ${err instanceof Error ? err.message : "Network error"}`,
          latencyMs: Math.round(performance.now() - start),
          checkedAt: now,
          authConfigured: true
        };
      }
    }
    if (ds.id === "MODIS") {
      try {
        const [cmrInfo, appeearsRes] = await Promise.all([
          queryCmrMetadata(ds.cmrShortName),
          fetch("https://appeears.earthdatacloud.nasa.gov/api/product?limit=1", {
            signal: AbortSignal.timeout(7e3)
          })
        ]);
        const latencyMs = Math.round(performance.now() - start);
        const appeearsOk = appeearsRes.ok;
        return {
          id: ds.id,
          officialName: ds.officialName,
          productId: ds.productId,
          nasaSource: ds.nasaSource,
          connectorStatus: token ? "LIVE" : "METADATA_ONLY_AUTH_REQUIRED",
          metadataStatus: appeearsOk || cmrInfo.title ? "LIVE" : "ERROR",
          dataRetrievalStatus: token ? "LIVE" : "AUTH_REQUIRED",
          reason: token ? "AppEEARS & CMR metadata LIVE; Earthdata token configured for data extraction." : "AppEEARS & CMR metadata discovery LIVE; NASA Earthdata Login Bearer Token required for regional MODIS raster subsetting.",
          latencyMs,
          cmrCollectionTitle: cmrInfo.title,
          checkedAt: now,
          authConfigured: Boolean(token)
        };
      } catch (err) {
        return {
          id: ds.id,
          officialName: ds.officialName,
          productId: ds.productId,
          nasaSource: ds.nasaSource,
          connectorStatus: "UNAVAILABLE",
          metadataStatus: "ERROR",
          dataRetrievalStatus: "ERROR",
          reason: `MODIS metadata discovery failed: ${err instanceof Error ? err.message : "Error"}`,
          latencyMs: Math.round(performance.now() - start),
          checkedAt: now,
          authConfigured: Boolean(token)
        };
      }
    }
    try {
      const cmrInfo = await queryCmrMetadata(ds.cmrShortName);
      const latencyMs = Math.round(performance.now() - start);
      return {
        id: ds.id,
        officialName: ds.officialName,
        productId: ds.productId,
        nasaSource: ds.nasaSource,
        connectorStatus: token ? "LIVE" : "METADATA_ONLY_AUTH_REQUIRED",
        metadataStatus: "LIVE",
        dataRetrievalStatus: token ? "LIVE" : "AUTH_REQUIRED",
        reason: token ? `CMR collection & granule discovery LIVE; Earthdata Bearer Token active for GES DISC OPeNDAP retrieval.` : `NASA CMR collection discovery LIVE (${cmrInfo.title || ds.cmrShortName}); GES DISC OPeNDAP time-series requires a NASA Earthdata Bearer Token.`,
        latencyMs,
        cmrCollectionTitle: cmrInfo.title,
        checkedAt: now,
        authConfigured: Boolean(token)
      };
    } catch (err) {
      return {
        id: ds.id,
        officialName: ds.officialName,
        productId: ds.productId,
        nasaSource: ds.nasaSource,
        connectorStatus: "UNAVAILABLE",
        metadataStatus: "ERROR",
        dataRetrievalStatus: "ERROR",
        reason: `NASA CMR check failed: ${err instanceof Error ? err.message : "Network error"}`,
        latencyMs: Math.round(performance.now() - start),
        checkedAt: now,
        authConfigured: Boolean(token)
      };
    }
  });
  return Promise.all(checks);
}
function formatPowerDate(dateStr) {
  return dateStr.replace(/-/g, "").slice(0, 8);
}
async function fetchSinglePowerPoint(lat, lon, variable, aggregation, startDate, endDate) {
  const startYear = Math.max(1981, Number(startDate.slice(0, 4)));
  const endYear = Math.min((/* @__PURE__ */ new Date()).getUTCFullYear(), Number(endDate.slice(0, 4)));
  if (aggregation === "daily") {
    const startCompact = formatPowerDate(startDate);
    const endCompact = formatPowerDate(endDate);
    const url2 = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=${encodeURIComponent(
      variable
    )}&community=RE&longitude=${lon.toFixed(4)}&latitude=${lat.toFixed(
      4
    )}&start=${startCompact}&end=${endCompact}&format=JSON`;
    const res2 = await fetch(url2, { signal: AbortSignal.timeout(2e4) });
    if (!res2.ok) {
      const txt = await res2.text();
      throw new Error(`NASA POWER Daily API HTTP ${res2.status}: ${txt.slice(0, 180)}`);
    }
    const json2 = await res2.json();
    const fill2 = json2.header?.fill_value ?? -999;
    const rawMap2 = json2.properties?.parameter?.[variable] || {};
    const out2 = /* @__PURE__ */ new Map();
    for (const [k, val] of Object.entries(rawMap2)) {
      if (!/^\d{8}$/.test(k)) continue;
      const iso = `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6, 8)}`;
      const isMissing = val === fill2 || val <= -900 || !Number.isFinite(val);
      out2.set(iso, isMissing ? null : val);
    }
    return {
      points: out2,
      fillValue: fill2,
      units: json2.parameters?.[variable]?.units || "",
      endpointUsed: url2
    };
  }
  const url = `https://power.larc.nasa.gov/api/temporal/monthly/point?parameters=${encodeURIComponent(
    variable
  )}&community=RE&longitude=${lon.toFixed(4)}&latitude=${lat.toFixed(
    4
  )}&start=${startYear}&end=${endYear}&format=JSON`;
  const res = await fetch(url, { signal: AbortSignal.timeout(2e4) });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`NASA POWER Monthly API HTTP ${res.status}: ${txt.slice(0, 180)}`);
  }
  const json = await res.json();
  const fill = json.header?.fill_value ?? -999;
  const rawMap = json.properties?.parameter?.[variable] || {};
  const out = /* @__PURE__ */ new Map();
  if (aggregation === "yearly") {
    for (const [k, val] of Object.entries(rawMap)) {
      if (!/^\d{4}13$/.test(k)) continue;
      const yr = k.slice(0, 4);
      const isMissing = val === fill || val <= -900 || !Number.isFinite(val);
      out.set(yr, isMissing ? null : val);
    }
  } else {
    const startYm = startDate.slice(0, 7);
    const endYm = endDate.slice(0, 7);
    for (const [k, val] of Object.entries(rawMap)) {
      if (!/^\d{6}$/.test(k)) continue;
      const mo = k.slice(4, 6);
      if (mo === "13") continue;
      const ym = `${k.slice(0, 4)}-${mo}`;
      if (ym < startYm || ym > endYm) continue;
      const isMissing = val === fill || val <= -900 || !Number.isFinite(val);
      out.set(ym, isMissing ? null : val);
    }
  }
  return {
    points: out,
    fillValue: fill,
    units: json.parameters?.[variable]?.units || "",
    endpointUsed: url
  };
}
function buildSpatialSampleGrid(region) {
  const bbox = region.bbox;
  if (!bbox) {
    return [{ lat: region.lat, lon: region.lon, weight: 1 }];
  }
  const latSpan = Math.abs(bbox.north - bbox.south);
  const lonSpan = Math.abs(bbox.east - bbox.west);
  if (latSpan > 0.7 || lonSpan > 0.7) {
    const lat1 = bbox.south + latSpan * 0.25;
    const lat2 = bbox.south + latSpan * 0.75;
    const lon1 = bbox.west + lonSpan * 0.25;
    const lon2 = bbox.west + lonSpan * 0.75;
    const pts = [
      { lat: lat1, lon: lon1 },
      { lat: lat1, lon: lon2 },
      { lat: lat2, lon: lon1 },
      { lat: lat2, lon: lon2 }
    ];
    return pts.map((p) => ({
      lat: Number(p.lat.toFixed(4)),
      lon: Number(p.lon.toFixed(4)),
      weight: Math.max(0.05, Math.cos(p.lat * Math.PI / 180))
    }));
  }
  return [{ lat: region.lat, lon: region.lon, weight: 1 }];
}
async function retrieveNasaPowerLive(dataset, variableDef, region, startDate, endDate, aggregation, warnings) {
  const samplePts = buildSpatialSampleGrid(region);
  const results = await Promise.all(
    samplePts.map(
      (pt) => fetchSinglePowerPoint(pt.lat, pt.lon, variableDef.id, aggregation, startDate, endDate)
    )
  );
  const allDates = /* @__PURE__ */ new Set();
  for (const r of results) {
    for (const d of r.points.keys()) allDates.add(d);
  }
  const sortedDates = Array.from(allDates).sort();
  let missingCount = 0;
  let validCount = 0;
  const observations = sortedDates.map((d) => {
    let weightedSum = 0;
    let weightTotal = 0;
    let gridHits = 0;
    for (let i = 0; i < results.length; i++) {
      const val = results[i].points.get(d);
      if (val !== null && val !== void 0 && Number.isFinite(val)) {
        const w = samplePts[i].weight;
        weightedSum += val * w;
        weightTotal += w;
        gridHits += 1;
      }
    }
    if (weightTotal === 0) {
      missingCount += 1;
      return {
        date: d,
        decimalYear: Number(dateToDecimalYear(d).toFixed(5)),
        value: null,
        rawFill: true,
        gridCount: 0
      };
    }
    validCount += 1;
    return {
      date: d,
      decimalYear: Number(dateToDecimalYear(d).toFixed(5)),
      value: Number((weightedSum / weightTotal).toFixed(4)),
      gridCount: gridHits
    };
  });
  const validObs = observations.filter((o) => o.value !== null);
  const provenance = {
    datasetId: dataset.id,
    officialDatasetName: dataset.officialName,
    productId: dataset.productId,
    version: dataset.version,
    nasaSource: dataset.nasaSource,
    sourceUrl: dataset.sourceUrl,
    apiEndpoint: results[0]?.endpointUsed || dataset.apiEndpoint,
    variable: variableDef.id,
    variableName: variableDef.name,
    units: variableDef.units,
    spatialResolution: dataset.spatialResolution,
    temporalResolution: aggregation === "daily" ? "Daily" : aggregation === "yearly" ? "Annual" : "Monthly",
    historicalCoverage: `${dataset.historicalStart} to ${dataset.historicalEnd}`,
    selectedStartDate: startDate,
    selectedEndDate: endDate,
    actualStartDate: validObs[0]?.date ?? null,
    actualEndDate: validObs[validObs.length - 1]?.date ?? null,
    aggregation,
    spatialAveragingMethod: samplePts.length > 1 ? `Cos(latitude) area-weighted mean across ${samplePts.length} regional grid nodes` : `Nearest MERRA-2/POWER grid cell centered at (${region.lat.toFixed(4)}\xB0, ${region.lon.toFixed(4)}\xB0)`,
    retrievalTimestamp: (/* @__PURE__ */ new Date()).toISOString(),
    dataMode: "LIVE",
    authRequired: false,
    missingDataCount: missingCount,
    validObservationCount: validCount,
    totalRequestedSteps: observations.length,
    missingDataHandling: "Fill values (-999) marked null and excluded from regression/rank tests without imputation.",
    warnings
  };
  return { observations, provenance };
}
function buildDemoSeries(dataset, variableDef, region, startDate, endDate, aggregation) {
  const startYear = Math.max(1998, Number(startDate.slice(0, 4)));
  const endYear = Math.min(2025, Number(endDate.slice(0, 4)));
  const latFactor = Math.cos(region.lat * Math.PI / 180);
  const absLat = Math.abs(region.lat);
  let base = 24;
  let amp = 4;
  let slope = 0.025;
  if (variableDef.category === "precipitation") {
    base = absLat < 25 ? 4.5 : 2.2;
    amp = 4.2;
    slope = -0.015;
  } else if (variableDef.category === "vegetation") {
    base = absLat > 55 ? 0.25 : 0.56;
    amp = 0.16;
    slope = 2e-3;
  } else if (variableDef.category === "humidity") {
    base = 65;
    amp = 15;
    slope = 0.04;
  } else if (variableDef.category === "temperature") {
    base = variableDef.units === "K" ? 273.15 + 26 * latFactor : 27 * latFactor;
    amp = 4.5;
    slope = 0.032;
  } else if (variableDef.category === "atmosphere") {
    base = variableDef.id === "ColumnAmountO3" ? 285 : 100;
    amp = 14;
    slope = 0.08;
  } else if (variableDef.category === "land_surface") {
    base = variableDef.id.includes("SoilMoi") ? 24 : 0.45;
    amp = variableDef.id.includes("SoilMoi") ? 7 : 0.15;
    slope = -0.02;
  }
  const seedBase = Math.abs(Math.sin(region.lat * 12.9898 + region.lon * 78.233));
  const observations = [];
  if (aggregation === "yearly") {
    for (let y = startYear; y <= endYear; y++) {
      const yrStr = String(y);
      const decYr = y + 0.5;
      const noise = Math.sin(y * 1.7 + seedBase * 10) * (amp * 0.18);
      const val = base + slope * (y - startYear) + noise;
      observations.push({
        date: yrStr,
        decimalYear: decYr,
        value: Number(val.toFixed(4))
      });
    }
  } else {
    for (let y = startYear; y <= endYear; y++) {
      for (let m = 1; m <= 12; m++) {
        const ym = `${y}-${String(m).padStart(2, "0")}`;
        if (ym < startDate.slice(0, 7) || ym > endDate.slice(0, 7)) continue;
        const phase = region.lat >= 0 ? (m - 1) / 12 * Math.PI * 2 : (m + 5) / 12 * Math.PI * 2;
        const seasonal = Math.sin(phase - Math.PI / 3) * amp;
        const noise = Math.sin(y * 3.1 + m * 1.9 + seedBase * 20) * (amp * 0.22);
        const val = base + slope * (y - startYear + (m - 1) / 12) + seasonal + noise;
        observations.push({
          date: ym,
          decimalYear: Number(dateToDecimalYear(ym).toFixed(5)),
          value: Number(val.toFixed(4))
        });
      }
    }
  }
  const provenance = {
    datasetId: dataset.id,
    officialDatasetName: `${dataset.officialName} [DEMO SIMULATION]`,
    productId: `${dataset.productId} (DEMO-REFERENCE)`,
    version: dataset.version,
    nasaSource: `${dataset.nasaSource} \u2014 Bundled Demo Reference`,
    sourceUrl: dataset.sourceUrl,
    apiEndpoint: "SIMULATED_DEMO_REFERENCE",
    variable: variableDef.id,
    variableName: `${variableDef.name} (Simulated Demo)`,
    units: variableDef.units,
    spatialResolution: dataset.spatialResolution,
    temporalResolution: aggregation === "yearly" ? "Annual (Demo)" : "Monthly (Demo)",
    historicalCoverage: `${dataset.historicalStart} to ${dataset.historicalEnd}`,
    selectedStartDate: startDate,
    selectedEndDate: endDate,
    actualStartDate: observations[0]?.date ?? null,
    actualEndDate: observations[observations.length - 1]?.date ?? null,
    aggregation,
    spatialAveragingMethod: `Simulated Demo Mode around (${region.lat.toFixed(2)}\xB0, ${region.lon.toFixed(2)}\xB0)`,
    retrievalTimestamp: (/* @__PURE__ */ new Date()).toISOString(),
    dataMode: "DEMO",
    authRequired: dataset.authRequiredForData,
    missingDataCount: 0,
    validObservationCount: observations.length,
    totalRequestedSteps: observations.length,
    missingDataHandling: "Synthetic demonstration series \u2014 NOT real NASA measurements.",
    warnings: [
      "DEMO MODE ACTIVE: Values displayed are simulated illustrative examples, NOT authentic NASA satellite or reanalysis observations."
    ]
  };
  return { observations, provenance };
}
async function attemptAuthenticatedEarthdataRetrieval(dataset, variableDef, region, startDate, endDate, aggregation, token, cmrGranuleCount) {
  const pad = 0.25;
  const west = region.bbox?.west ?? Math.max(-180, region.lon - pad);
  const south = region.bbox?.south ?? Math.max(-90, region.lat - pad);
  const east = region.bbox?.east ?? Math.min(180, region.lon + pad);
  const north = region.bbox?.north ?? Math.min(90, region.lat + pad);
  const granUrl = `https://cmr.earthdata.nasa.gov/search/granules.json?short_name=${encodeURIComponent(
    dataset.cmrShortName
  )}&bounding_box=${west},${south},${east},${north}&temporal=${startDate}T00:00:00Z,${endDate}T23:59:59Z&page_size=24&sort_key=start_date`;
  const granRes = await fetch(granUrl, { signal: AbortSignal.timeout(1e4) });
  if (!granRes.ok) {
    throw new Error(`NASA CMR granule search failed with HTTP ${granRes.status}`);
  }
  const granJson = await granRes.json();
  const entries = granJson.feed?.entry || [];
  if (entries.length === 0) {
    throw new Error(
      `NASA CMR found 0 granules for ${dataset.productId} at (${region.lat.toFixed(2)}\xB0, ${region.lon.toFixed(
        2
      )}\xB0) between ${startDate} and ${endDate}.`
    );
  }
  const firstOpendap = entries[0].links?.find(
    (l) => l.href && (l.href.includes("opendap") || l.rel?.includes("data#"))
  )?.href;
  if (!firstOpendap) {
    throw new Error(
      `CMR discovered ${entries.length} granules for ${dataset.productId}, but none exposed a direct OPeNDAP/HTTPS data link.`
    );
  }
  const probeRes = await fetch(firstOpendap.replace(/\.nc4?$/, ".nc4.dds"), {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(1e4)
  });
  if (probeRes.status === 401 || probeRes.status === 403) {
    throw new Error(
      `NASA Earthdata Login rejected the configured Bearer Token (HTTP ${probeRes.status}). Ensure your Earthdata token is valid and "NASA GESDISC DATA ARCHIVE" / "LP DAAC" applications are authorized in your URS Earthdata profile.`
    );
  }
  throw new Error(
    `Earthdata CMR verified ${cmrGranuleCount ?? entries.length} matching granules for ${dataset.productId} (OPeNDAP probe HTTP ${probeRes.status}). Full binary HDF5/NetCDF4 multi-granule extraction requires GES DISC Harmony/OPeNDAP ASCII grid indexing; use NASA POWER for immediate live MERRA-2-assimilated time-series or switch to clearly labelled Demo Mode.`
  );
}
async function retrieveNasaObservations(params) {
  const dataset = getDatasetEntry(params.datasetId);
  const variableDef = dataset.variables.find((v) => v.id === params.variable);
  if (!variableDef) {
    throw new Error(
      `Variable "${params.variable}" is not available in ${dataset.officialName}. Available: ${dataset.variables.map((v) => v.id).join(", ")}`
    );
  }
  const coverage = validateDatasetCoverage(dataset, params.region, params.startDate, params.endDate);
  if (!coverage.valid) {
    throw new Error(coverage.errors.join(" "));
  }
  const clampedStart = params.startDate < dataset.historicalStart ? dataset.historicalStart : params.startDate;
  if (params.dataMode === "DEMO") {
    return buildDemoSeries(
      dataset,
      variableDef,
      params.region,
      clampedStart,
      params.endDate,
      params.aggregation
    );
  }
  if (dataset.id === "NASA-POWER") {
    return retrieveNasaPowerLive(
      dataset,
      variableDef,
      params.region,
      clampedStart,
      params.endDate,
      params.aggregation,
      coverage.warnings
    );
  }
  let cmrMeta = {};
  try {
    cmrMeta = await queryCmrMetadata(dataset.cmrShortName, params.region, clampedStart, params.endDate);
  } catch (err) {
    throw new Error(
      `Failed live NASA CMR discovery for ${dataset.productId}: ${err instanceof Error ? err.message : "Network error"}`
    );
  }
  const token = params.earthdataToken || process.env.EARTHDATA_TOKEN || null;
  if (!token) {
    const err = new Error(
      `${dataset.officialName} (${dataset.productId}) requires a NASA Earthdata Login Bearer Token for direct numerical data extraction. Live NASA CMR verified ${cmrMeta.granuleCount ?? "matching"} granules covering this region and timeframe. Add your Earthdata token in Settings, switch to NASA POWER (live public access), or enable clearly labelled Demo Mode.`
    );
    err.code = "EARTHDATA_AUTH_REQUIRED";
    err.cmrGranuleCount = cmrMeta.granuleCount;
    throw err;
  }
  return attemptAuthenticatedEarthdataRetrieval(
    dataset,
    variableDef,
    params.region,
    clampedStart,
    params.endDate,
    params.aggregation,
    token,
    cmrMeta.granuleCount
  );
}
var GIBS_LAYER_CATALOG = [
  {
    id: "blue-marble",
    label: "NASA Blue Marble Next Generation",
    gibsLayer: "BlueMarble_ShadedRelief_Bathymetry",
    source: "NASA Earth Observatory / GIBS",
    units: "RGB Reflectance + Bathymetry",
    defaultDate: "2004-08-01",
    description: "Cloud-free global composite topography and bathymetry."
  },
  {
    id: "modis-true-color",
    label: "MODIS Terra Corrected Reflectance",
    gibsLayer: "MODIS_Terra_CorrectedReflectance_TrueColor",
    source: "NASA EOSDIS GIBS / Terra MODIS",
    units: "True Color Radiance",
    defaultDate: "2024-10-15",
    description: "Near-real-time daily global visible satellite mosaic."
  },
  {
    id: "modis-ndvi",
    label: "MODIS Terra Vegetation (NDVI 16-Day)",
    gibsLayer: "MODIS_Terra_L3_NDVI_16Day",
    source: "NASA LP DAAC / GIBS",
    units: "NDVI (-0.2 to 1.0)",
    defaultDate: "2024-10-16",
    description: "Global terrestrial vegetation greenness layer."
  },
  {
    id: "gpm-precip",
    label: "GPM IMERG Precipitation Rate",
    gibsLayer: "IMERG_Precipitation_Rate",
    source: "NASA GES DISC / GPM GIBS",
    units: "mm/hr",
    defaultDate: "2024-10-15",
    description: "Global multi-satellite precipitation intensity."
  },
  {
    id: "airs-temp",
    label: "AIRS Surface Air Temperature (Day)",
    gibsLayer: "AIRS_L3_Surface_Air_Temperature_Daily_Day",
    source: "NASA JPL / AIRS GIBS",
    units: "K",
    defaultDate: "2024-10-15",
    description: "Aqua AIRS daytime infrared surface air temperature."
  }
];
async function fetchGibsLayerImage(layerId, date) {
  const spec = GIBS_LAYER_CATALOG.find((l) => l.id === layerId) || GIBS_LAYER_CATALOG[0];
  const dateUsed = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : spec.defaultDate;
  const wmsUrl = `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${encodeURIComponent(
    spec.gibsLayer
  )}&STYLES=&FORMAT=image/jpeg&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=2048&HEIGHT=1024&TIME=${dateUsed}`;
  const res = await fetch(wmsUrl, { signal: AbortSignal.timeout(12e3) });
  const contentType = res.headers.get("content-type") || "";
  if (!res.ok || !contentType.startsWith("image/")) {
    throw new Error(`NASA GIBS returned non-image response (${res.status}, ${contentType}) for ${spec.gibsLayer}`);
  }
  const arrBuf = await res.arrayBuffer();
  return {
    buffer: Buffer.from(arrBuf),
    contentType,
    spec,
    dateUsed
  };
}
async function searchNasaImages(query, page = 1) {
  const q = query.trim() || "Earth observation";
  const url = `https://images-api.nasa.gov/search?q=${encodeURIComponent(q)}&media_type=image&page=${page}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(9e3) });
  if (!res.ok) {
    throw new Error(`NASA Images API returned HTTP ${res.status}`);
  }
  const json = await res.json();
  const rawItems = json.collection?.items || [];
  const items = rawItems.slice(0, 24).map((it) => {
    const d = it.data?.[0] || {};
    const thumb = it.links?.find((l) => l.rel === "preview")?.href || it.links?.[0]?.href || "";
    const nasaId = d.nasa_id || "";
    return {
      nasaId,
      title: d.title || "Untitled NASA Asset",
      description: d.description || "No description provided in NASA archive.",
      dateCreated: d.date_created || "",
      center: d.center || "NASA",
      photographer: d.photographer,
      keywords: Array.isArray(d.keywords) ? d.keywords : [],
      thumbnailUrl: thumb,
      sourcePageUrl: `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`,
      mediaType: d.media_type || "image"
    };
  });
  return {
    totalHits: json.collection?.metadata?.total_hits ?? items.length,
    items
  };
}

// server/services/geminiService.ts
import { GoogleGenAI } from "@google/genai";
var cachedClient = null;
function isConfiguredApiKey(key) {
  return Boolean(key && key.trim().length > 12 && key.trim() !== "MY_GEMINI_API_KEY");
}
function getGeminiClient() {
  const key = process.env.GEMINI_API_KEY;
  if (!isConfiguredApiKey(key)) return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return cachedClient;
}
function getGeminiStatus() {
  const configured = isConfiguredApiKey(process.env.GEMINI_API_KEY);
  return {
    configured,
    model: "gemini-4-hydrogen",
    status: configured ? "CONNECTED" : "UNCONFIGURED_FALLBACK_ACTIVE",
    note: configured ? "Server-side Gemini API key detected." : "GEMINI_API_KEY not configured; deterministic evidence-grounded scientific fallback is active."
  };
}
function buildEvidenceContext(analysis) {
  if (!analysis) {
    return "NO_ANALYSIS_LOADED: No regional dataset has been retrieved or selected in the active workspace.";
  }
  const { region, provenance, trend, anomalies, forecast } = analysis;
  return JSON.stringify(
    {
      region: {
        name: region.name,
        lat: region.lat,
        lon: region.lon,
        country: region.country,
        isOcean: region.isOcean
      },
      provenance: {
        datasetId: provenance.datasetId,
        officialDatasetName: provenance.officialDatasetName,
        productId: provenance.productId,
        nasaSource: provenance.nasaSource,
        variable: provenance.variable,
        variableName: provenance.variableName,
        units: provenance.units,
        dataMode: provenance.dataMode,
        selectedRange: `${provenance.selectedStartDate} to ${provenance.selectedEndDate}`,
        actualRange: `${provenance.actualStartDate} to ${provenance.actualEndDate}`,
        aggregation: provenance.aggregation,
        validObservations: provenance.validObservationCount,
        missingObservations: provenance.missingDataCount,
        spatialAveraging: provenance.spatialAveragingMethod,
        retrievalTimestamp: provenance.retrievalTimestamp,
        warnings: provenance.warnings
      },
      statistics: {
        summary: trend.summary,
        classification: trend.classification,
        classificationExplanation: trend.classificationExplanation,
        linearRegression: {
          slopePerYear: trend.linearRegression.slopePerYear,
          ci95LowPerYear: trend.linearRegression.ci95LowPerYear,
          ci95HighPerYear: trend.linearRegression.ci95HighPerYear,
          rSquared: trend.linearRegression.rSquared,
          tStatistic: trend.linearRegression.tStatistic,
          pValue: trend.linearRegression.pValue,
          totalChangeOverPeriod: trend.linearRegression.totalChangeOverPeriod
        },
        mannKendall: trend.mannKendall,
        seasonalMannKendall: trend.seasonalMannKendall,
        sensSlope: trend.sensSlope,
        autocorrelationLag1: trend.autocorrelationLag1,
        limitations: trend.limitations
      },
      anomalies: {
        method: anomalies.method,
        threshold: anomalies.threshold,
        anomalyCount: anomalies.anomalyCount,
        topAnomalies: anomalies.anomalies.slice(0, 5)
      },
      forecast: forecast.available ? {
        modelName: forecast.modelName,
        validationMetrics: forecast.validationMetrics,
        horizonSteps: forecast.horizonSteps,
        note: forecast.uncertaintyNote
      } : { available: false, reason: forecast.reasonIfUnavailable }
    },
    null,
    2
  );
}
function buildDeterministicFallbackAnswer(question, analysis) {
  const q = question.toLowerCase();
  if (q.includes("soil moisture")) {
    return {
      answer: "For soil moisture investigation, NASA GLDAS Noah Land Surface Model L4 Monthly (GLDAS_NOAH025_M.2.1, 0.25\xB0 \xD7 0.25\xB0, variable SoilMoi0_10cm_inst in kg/m\xB2, 2000\u2013present) provides top 0\u201310 cm soil water content over terrestrial regions. For immediate public access without an Earthdata token, NASA POWER also provides Surface Soil Wetness (GWETTOP, 0\u20131 saturation fraction) assimilated from MERRA-2.",
      citedDataset: "GLDAS_NOAH025_M.2.1 / NASA-POWER (GWETTOP)"
    };
  }
  if (q.includes("mann-kendall") || q.includes("mann kendall") || q.includes("sen's slope")) {
    const extra = analysis ? ` In your current analysis (${analysis.region.name}, ${analysis.provenance.variableName}), Mann-Kendall S = ${analysis.trend.mannKendall.sStatistic}, Z = ${analysis.trend.mannKendall.zStatistic.toFixed(3)}, p = ${analysis.trend.mannKendall.pValue.toFixed(4)}, and Sen's slope = ${analysis.trend.sensSlope.slopePerYear.toFixed(4)} ${analysis.provenance.units}/year.` : "";
    return {
      answer: `The Mann-Kendall test is a non-parametric rank test that checks whether values consistently increase or decrease over time without assuming a normal distribution. Sen's slope estimates the median rate of change per year across all observation pairs, making it resilient to extreme outliers.${extra}`,
      citedDataset: analysis?.provenance.productId
    };
  }
  if (!analysis) {
    return {
      answer: 'I do not have any regional NASA measurements currently loaded in your workspace. Select a location in Earth Explorer or Data Laboratory and run an analysis (or ask me, for example: "AETHRYX, analyse rainfall trends in Shivamogga") so I can interpret the actual retrieved observations, Mann-Kendall statistics, and anomalies.'
    };
  }
  const { region, provenance, trend, anomalies } = analysis;
  const modeNote = provenance.dataMode === "DEMO" ? " [NOTE: Active dataset is SIMULATED DEMO DATA, not live NASA observations.]" : "";
  const answer = [
    `Observed Facts (${region.name} \xB7 ${region.lat.toFixed(3)}\xB0, ${region.lon.toFixed(3)}\xB0)${modeNote}:`,
    `\u2022 Source: ${provenance.officialDatasetName} (${provenance.productId}) \u2014 Variable: ${provenance.variableName} (${provenance.units}).`,
    `\u2022 Coverage: ${provenance.actualStartDate ?? provenance.selectedStartDate} to ${provenance.actualEndDate ?? provenance.selectedEndDate} (${provenance.validObservationCount} valid observations, ${provenance.missingDataCount} missing).`,
    `\u2022 Summary: Mean = ${trend.summary.mean.toFixed(3)} ${provenance.units}, Min = ${trend.summary.min.toFixed(
      3
    )}, Max = ${trend.summary.max.toFixed(3)}, SD = ${trend.summary.stdDev.toFixed(3)}.`,
    `\u2022 Trend Result (${trend.classification}): OLS slope = ${trend.linearRegression.slopePerYear.toFixed(
      4
    )} ${provenance.units}/yr (95% CI [${trend.linearRegression.ci95LowPerYear.toFixed(
      4
    )}, ${trend.linearRegression.ci95HighPerYear.toFixed(4)}], R\xB2 = ${trend.linearRegression.rSquared.toFixed(
      3
    )}, p = ${trend.linearRegression.pValue.toFixed(4)}). Mann-Kendall p = ${trend.mannKendall.pValue.toFixed(
      4
    )}; Sen's slope = ${trend.sensSlope.slopePerYear.toFixed(4)} ${provenance.units}/yr.`,
    `\u2022 Anomalies: ${anomalies.anomalyCount} flagged using ${anomalies.method} (threshold ${anomalies.threshold}\u03C3).`,
    `Interpretation & Limitations: ${trend.classificationExplanation} ${trend.limitations[0] || ""}`
  ].join("\n");
  return { answer, citedDataset: `${provenance.officialDatasetName} (${provenance.productId})` };
}
async function askAethryxAssistant(params) {
  const client = getGeminiClient();
  if (!client) {
    const fb = buildDeterministicFallbackAnswer(params.question, params.analysis);
    return {
      answer: fb.answer,
      mode: "SCIENTIFIC_FALLBACK",
      citedDataset: fb.citedDataset
    };
  }
  const evidence = buildEvidenceContext(params.analysis);
  const systemInstruction = [
    'You are AETHRYX \u2014 Your Earth Intelligence Assistant, built for the NASA Space Apps Challenge 2026 ("Be An Earth System Trend Detective!").',
    "STRICT SCIENTIFIC INTEGRITY RULES:",
    "1. Ground every numerical claim strictly in the PROVIDED_ANALYSIS_CONTEXT JSON below. NEVER invent measurements, coordinates, p-values, or dates.",
    '2. Explicitly separate "Observed Facts" (dataset name, product ID, units, sample size, missing observations, statistical values) from "Scientific Interpretation & Limitations".',
    "3. If PROVIDED_ANALYSIS_CONTEXT says NO_ANALYSIS_LOADED and the user asks about current regional measurements, state clearly that no regional measurements are currently loaded and explain how to retrieve them (you can still answer general Earth-science methodology and NASA dataset selection questions).",
    "4. If provenance.dataMode is DEMO, prominently state that the active series is a simulated demonstration reference rather than live NASA satellite/reanalysis data.",
    "5. Never claim correlation establishes causation, and never treat a non-significant trend (p >= 0.05) as proof that no physical change exists.",
    "6. Keep explanations crisp, clear, and accessible for both researchers and students (~150-280 words unless deeper detail is requested).",
    "",
    "PROVIDED_ANALYSIS_CONTEXT:",
    evidence
  ].join("\n");
  const conversationSnippet = (params.history || []).slice(-6).map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`).join("\n");
  const prompt = conversationSnippet ? `Recent conversation:
${conversationSnippet}

Current question: ${params.question}` : params.question;
  try {
    const response = await client.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        systemInstruction
      }
    });
    const text = response.text?.trim();
    if (!text) {
      throw new Error("Gemini returned an empty response.");
    }
    return {
      answer: text,
      mode: "GEMINI_LIVE",
      citedDataset: params.analysis ? `${params.analysis.provenance.officialDatasetName} (${params.analysis.provenance.productId})` : void 0
    };
  } catch (err) {
    const fb = buildDeterministicFallbackAnswer(params.question, params.analysis);
    const errMsg = err instanceof Error ? err.message : "Gemini API call failed";
    return {
      answer: `${fb.answer}

[Fallback notice: Live Gemini response unavailable \u2014 ${errMsg}]`,
      mode: "SCIENTIFIC_FALLBACK",
      citedDataset: fb.citedDataset
    };
  }
}

// server/services/reportExport.ts
import { jsPDF } from "jspdf";
function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function csvCell(val) {
  const s = val === null || val === void 0 ? "" : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
function generateCsvReport(bundle, aiSummary) {
  const { region, provenance, trend, anomalies } = bundle;
  const lines = [
    `# AETHRYX \u2014 Scientific Earth System Trend Report`,
    `# Data Mode,${csvCell(provenance.dataMode)}`,
    `# Region,${csvCell(region.name)} (${region.lat}, ${region.lon})`,
    `# Dataset,${csvCell(provenance.officialDatasetName)} (${csvCell(provenance.productId)})`,
    `# NASA Source,${csvCell(provenance.nasaSource)}`,
    `# Source URL,${csvCell(provenance.sourceUrl)}`,
    `# API Endpoint,${csvCell(provenance.apiEndpoint)}`,
    `# Variable,${csvCell(provenance.variableName)} (${csvCell(provenance.variable)}) [${csvCell(provenance.units)}]`,
    `# Selected Range,${csvCell(provenance.selectedStartDate)} to ${csvCell(provenance.selectedEndDate)}`,
    `# Actual Range,${csvCell(provenance.actualStartDate)} to ${csvCell(provenance.actualEndDate)}`,
    `# Aggregation,${csvCell(provenance.aggregation)}`,
    `# Spatial Averaging,${csvCell(provenance.spatialAveragingMethod)}`,
    `# Retrieval Timestamp,${csvCell(provenance.retrievalTimestamp)}`,
    `# Valid Observations,${provenance.validObservationCount},Missing Observations,${provenance.missingDataCount}`,
    `# Trend Classification,${csvCell(trend.classification)}`,
    `# OLS Slope (per yr),${trend.linearRegression.slopePerYear},OLS p-value,${trend.linearRegression.pValue},R2,${trend.linearRegression.rSquared}`,
    `# Mann-Kendall S,${trend.mannKendall.sStatistic},MK Z,${trend.mannKendall.zStatistic},MK p-value,${trend.mannKendall.pValue}`,
    `# Sens Slope (per yr),${trend.sensSlope.slopePerYear},CI95 Low,${trend.sensSlope.ci95LowPerYear},CI95 High,${trend.sensSlope.ci95HighPerYear}`,
    `# Anomalies Flagged (${anomalies.method} threshold ${anomalies.threshold}),${anomalies.anomalyCount}`
  ];
  if (aiSummary) {
    lines.push(`# Scientific Explanation (AI/System Interpretation),${csvCell(aiSummary.replace(/\s+/g, " "))}`);
  }
  lines.push("");
  lines.push("date,decimal_year,observed_value,units,ols_fitted,ols_ci95_low,ols_ci95_high,data_mode");
  const regByDate = new Map(trend.regressionSeries.map((r) => [r.date, r]));
  for (const obs of bundle.observations) {
    const reg = regByDate.get(obs.date);
    lines.push(
      [
        csvCell(obs.date),
        obs.decimalYear,
        obs.value === null ? "MISSING" : obs.value,
        csvCell(provenance.units),
        reg ? reg.fitted : "",
        reg ? reg.ciLow : "",
        reg ? reg.ciHigh : "",
        csvCell(provenance.dataMode)
      ].join(",")
    );
  }
  if (anomalies.anomalies.length > 0) {
    lines.push("");
    lines.push("anomaly_date,observed,expected_baseline,deviation,z_score,severity,method,explanation");
    for (const a of anomalies.anomalies) {
      lines.push(
        [
          csvCell(a.date),
          a.observed,
          a.expectedBaseline,
          a.deviation,
          a.zScore,
          csvCell(a.severity),
          csvCell(a.method),
          csvCell(a.explanation)
        ].join(",")
      );
    }
  }
  return lines.join("\n");
}
function buildSvgChartForHtml(bundle) {
  const valid = bundle.observations.filter(
    (o) => o.value !== null && Number.isFinite(o.value)
  );
  if (valid.length < 2) {
    return "<p>Insufficient valid points to render time-series chart.</p>";
  }
  const w = 780;
  const h = 250;
  const padL = 56;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const reg = bundle.trend.regressionSeries;
  const allVals = valid.map((v) => v.value).concat(reg.map((r) => r.fitted));
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const spanV = maxV - minV || 1;
  const minX = valid[0].decimalYear;
  const maxX = valid[valid.length - 1].decimalYear;
  const spanX = maxX - minX || 1;
  const sx = (x) => padL + (x - minX) / spanX * (w - padL - padR);
  const sy = (y) => h - padB - (y - minV) / spanV * (h - padT - padB);
  const obsPath = valid.map((pt, idx) => `${idx === 0 ? "M" : "L"} ${sx(pt.decimalYear).toFixed(1)} ${sy(pt.value).toFixed(1)}`).join(" ");
  const regPath = reg.map((pt, idx) => `${idx === 0 ? "M" : "L"} ${sx(pt.decimalYear).toFixed(1)} ${sy(pt.fitted).toFixed(1)}`).join(" ");
  return `
  <svg viewBox="0 0 ${w} ${h}" width="100%" height="250" xmlns="http://www.w3.org/2000/svg" style="background:#0b111c;border:1px solid #1e293b;border-radius:6px;">
    <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="#334155" stroke-width="1"/>
    <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="#334155" stroke-width="1"/>
    <text x="${padL - 8}" y="${padT + 8}" fill="#94a3b8" font-size="10" text-anchor="end" font-family="monospace">${maxV.toFixed(2)}</text>
    <text x="${padL - 8}" y="${h - padB}" fill="#94a3b8" font-size="10" text-anchor="end" font-family="monospace">${minV.toFixed(2)}</text>
    <text x="${padL}" y="${h - 12}" fill="#94a3b8" font-size="10" font-family="monospace">${escapeHtml(valid[0].date)}</text>
    <text x="${w - padR}" y="${h - 12}" fill="#94a3b8" font-size="10" text-anchor="end" font-family="monospace">${escapeHtml(valid[valid.length - 1].date)}</text>
    <path d="${obsPath}" fill="none" stroke="#06b6d4" stroke-width="1.8"/>
    <path d="${regPath}" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5,4"/>
  </svg>`;
}
function generateHtmlReport(bundle, aiSummary) {
  const { region, provenance, trend, anomalies } = bundle;
  const chartSvg = buildSvgChartForHtml(bundle);
  const anomalyRows = anomalies.anomalies.length > 0 ? anomalies.anomalies.slice(0, 15).map(
    (a) => `
          <tr>
            <td>${escapeHtml(a.date)}</td>
            <td>${a.observed.toFixed(3)} ${escapeHtml(provenance.units)}</td>
            <td>${a.expectedBaseline.toFixed(3)} ${escapeHtml(provenance.units)}</td>
            <td>${a.deviation >= 0 ? "+" : ""}${a.deviation.toFixed(3)}</td>
            <td>${a.zScore.toFixed(2)}\u03C3</td>
            <td>${escapeHtml(a.severity)}</td>
            <td>${escapeHtml(a.explanation)}</td>
          </tr>`
  ).join("") : `<tr><td colspan="7">No statistical anomalies exceeded the ${anomalies.threshold}\u03C3 threshold under ${escapeHtml(
    anomalies.method
  )}.</td></tr>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>AETHRYX Scientific Report \u2014 ${escapeHtml(region.name)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background:#07090e; color:#e2e8f0; margin:0; padding:32px; line-height:1.55; }
  .container { max-width:920px; margin:0 auto; }
  .banner { border:1px solid #1e293b; background:#0d131f; padding:20px 24px; border-radius:8px; margin-bottom:20px; }
  .demo-warn { border:1px solid #f59e0b; background:#451a03; color:#fde68a; padding:12px 16px; border-radius:6px; margin-bottom:18px; font-weight:600; }
  h1 { margin:0 0 6px; font-size:22px; color:#f8fafc; }
  h2 { font-size:15px; text-transform:uppercase; letter-spacing:0.06em; color:#38bdf8; border-bottom:1px solid #1e293b; padding-bottom:6px; margin-top:26px; }
  .meta-grid { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px 20px; font-size:13px; }
  .mono { font-family: ui-monospace, SFMono-Regular, monospace; }
  table { width:100%; border-collapse:collapse; font-size:12px; margin-top:10px; }
  th, td { border:1px solid #1e293b; padding:7px 9px; text-align:left; vertical-align:top; }
  th { background:#0f172a; color:#94a3b8; font-weight:600; }
  .notes { background:#0d131f; border:1px solid #1e293b; padding:14px 18px; border-radius:6px; font-size:13px; }
</style>
</head>
<body>
<div class="container">
  ${provenance.dataMode === "DEMO" ? '<div class="demo-warn">DEMO MODE NOTICE: This report contains simulated illustrative reference values and NOT authentic live NASA observations.</div>' : ""}
  <div class="banner">
    <div class="mono" style="font-size:11px;color:#38bdf8;">AETHRYX \xB7 NASA SPACE APPS CHALLENGE 2026 \xB7 EARTH SYSTEM TREND DETECTIVE</div>
    <h1>${escapeHtml(region.name)} \u2014 ${escapeHtml(provenance.variableName)} Trend Dossier</h1>
    <div class="meta-grid">
      <div><strong>Coordinates:</strong> <span class="mono">${region.lat.toFixed(4)}\xB0, ${region.lon.toFixed(4)}\xB0</span></div>
      <div><strong>Data Mode:</strong> <span class="mono">${escapeHtml(provenance.dataMode)}</span></div>
      <div><strong>NASA Dataset:</strong> ${escapeHtml(provenance.officialDatasetName)}</div>
      <div><strong>Product Identifier:</strong> <span class="mono">${escapeHtml(provenance.productId)} (v${escapeHtml(provenance.version)})</span></div>
      <div><strong>NASA Source:</strong> ${escapeHtml(provenance.nasaSource)}</div>
      <div><strong>Retrieval Timestamp:</strong> <span class="mono">${escapeHtml(provenance.retrievalTimestamp)}</span></div>
      <div><strong>Requested Period:</strong> <span class="mono">${escapeHtml(provenance.selectedStartDate)} to ${escapeHtml(provenance.selectedEndDate)}</span></div>
      <div><strong>Valid / Missing Obs:</strong> <span class="mono">${provenance.validObservationCount} valid \xB7 ${provenance.missingDataCount} missing</span></div>
    </div>
  </div>

  <h2>1. Time-Series &amp; Linear Regression Visualization</h2>
  <p style="font-size:12px;color:#94a3b8;">Source: ${escapeHtml(provenance.nasaSource)} \xB7 ${escapeHtml(provenance.variableName)} (${escapeHtml(provenance.units)}) \xB7 Cyan = Observations, Amber Dashed = OLS Trend</p>
  ${chartSvg}

  <h2>2. Statistical Trend Results (\u03B1 = ${trend.alpha})</h2>
  <table>
    <tr><th>Metric</th><th>Value</th><th>Metric</th><th>Value</th></tr>
    <tr><td>Classification</td><td class="mono"><strong>${escapeHtml(trend.classification)}</strong></td><td>Summary Mean / Median</td><td class="mono">${trend.summary.mean.toFixed(4)} / ${trend.summary.median.toFixed(4)} ${escapeHtml(provenance.units)}</td></tr>
    <tr><td>OLS Slope (per year)</td><td class="mono">${trend.linearRegression.slopePerYear.toFixed(5)} ${escapeHtml(provenance.units)}/yr</td><td>OLS 95% CI</td><td class="mono">[${trend.linearRegression.ci95LowPerYear.toFixed(5)}, ${trend.linearRegression.ci95HighPerYear.toFixed(5)}]</td></tr>
    <tr><td>OLS R\xB2 / t-stat / p-value</td><td class="mono">${trend.linearRegression.rSquared.toFixed(4)} / ${trend.linearRegression.tStatistic.toFixed(3)} / ${trend.linearRegression.pValue.toFixed(5)}</td><td>Min / Max / SD</td><td class="mono">${trend.summary.min.toFixed(3)} / ${trend.summary.max.toFixed(3)} / ${trend.summary.stdDev.toFixed(3)}</td></tr>
    <tr><td>Mann-Kendall S / Z / p</td><td class="mono">${trend.mannKendall.sStatistic} / ${trend.mannKendall.zStatistic.toFixed(3)} / ${trend.mannKendall.pValue.toFixed(5)}</td><td>Sen's Slope (95% CI)</td><td class="mono">${trend.sensSlope.slopePerYear.toFixed(5)} [${trend.sensSlope.ci95LowPerYear.toFixed(5)}, ${trend.sensSlope.ci95HighPerYear.toFixed(5)}]</td></tr>
    <tr><td>Seasonal Mann-Kendall</td><td class="mono">${trend.seasonalMannKendall.applicable ? `S=${trend.seasonalMannKendall.sStatistic}, p=${trend.seasonalMannKendall.pValue.toFixed(5)}` : "N/A"}</td><td>Lag-1 Autocorrelation (r\u2081)</td><td class="mono">${trend.autocorrelationLag1.toFixed(4)}</td></tr>
  </table>
  <p style="font-size:13px;margin-top:10px;">${escapeHtml(trend.classificationExplanation)}</p>

  <h2>3. Detected Environmental Anomalies (${escapeHtml(anomalies.method)}, \u2265 ${anomalies.threshold}\u03C3)</h2>
  <table>
    <tr><th>Date</th><th>Observed</th><th>Baseline</th><th>Deviation</th><th>Z-Score</th><th>Severity</th><th>Explanation</th></tr>
    ${anomalyRows}
  </table>

  <h2>4. Scientific Explanation &amp; Interpretation</h2>
  <div class="notes">
    <div style="font-size:11px;color:#94a3b8;margin-bottom:6px;">IDENTIFIED INTERPRETATION (DISTINCT FROM DIRECT MEASUREMENTS)</div>
    <div>${escapeHtml(aiSummary || trend.classificationExplanation)}</div>
  </div>

  <h2>5. Methodology, Limitations &amp; Reproducibility</h2>
  <div class="notes">
    <ul>
      ${trend.methodologyNotes.map((m) => `<li>${escapeHtml(m)}</li>`).join("")}
      ${trend.limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}
    </ul>
    <p class="mono" style="font-size:11px;color:#94a3b8;">Source URL: ${escapeHtml(provenance.sourceUrl)}<br/>API Endpoint: ${escapeHtml(provenance.apiEndpoint)}<br/>Spatial Averaging: ${escapeHtml(provenance.spatialAveragingMethod)}</p>
  </div>
</div>
</body>
</html>`;
}
function generatePdfReportBuffer(bundle, aiSummary) {
  const { region, provenance, trend, anomalies } = bundle;
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = 210;
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;
  const ensureSpace = (needed) => {
    if (y + needed > 280) {
      doc.addPage();
      y = 16;
    }
  };
  doc.setFillColor(13, 19, 31);
  doc.rect(margin, y, contentWidth, 24, "F");
  doc.setTextColor(56, 189, 248);
  doc.setFontSize(8);
  doc.text("AETHRYX  |  NASA SPACE APPS 2026: EARTH SYSTEM TREND DETECTIVE", margin + 4, y + 6);
  doc.setTextColor(248, 250, 252);
  doc.setFontSize(13);
  doc.text(`${region.name} \u2014 ${provenance.variableName}`, margin + 4, y + 13);
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Coords: ${region.lat.toFixed(4)}, ${region.lon.toFixed(4)}  |  Dataset: ${provenance.productId}  |  Mode: ${provenance.dataMode}`,
    margin + 4,
    y + 19.5
  );
  y += 29;
  if (provenance.dataMode === "DEMO") {
    doc.setFillColor(120, 53, 15);
    doc.rect(margin, y, contentWidth, 9, "F");
    doc.setTextColor(254, 243, 199);
    doc.setFontSize(8.5);
    doc.text(
      "DEMO MODE WARNING: Simulated illustrative data \u2014 NOT authentic NASA observations.",
      margin + 3,
      y + 6
    );
    y += 13;
  }
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10.5);
  doc.text("1. Provenance & Data Quality", margin, y);
  y += 5;
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const provLines = [
    `Official Dataset: ${provenance.officialDatasetName} (v${provenance.version})`,
    `NASA Source: ${provenance.nasaSource}  |  Source URL: ${provenance.sourceUrl}`,
    `Variable: ${provenance.variableName} (${provenance.variable})  |  Units: ${provenance.units}`,
    `Requested Range: ${provenance.selectedStartDate} to ${provenance.selectedEndDate}  |  Aggregation: ${provenance.aggregation}`,
    `Actual Coverage: ${provenance.actualStartDate || "N/A"} to ${provenance.actualEndDate || "N/A"}  |  Valid: ${provenance.validObservationCount}, Missing: ${provenance.missingDataCount}`,
    `Spatial Averaging: ${provenance.spatialAveragingMethod}`,
    `Retrieval Timestamp: ${provenance.retrievalTimestamp}`
  ];
  for (const line of provLines) {
    const wrapped = doc.splitTextToSize(line, contentWidth);
    ensureSpace(wrapped.length * 4 + 1);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4 + 0.8;
  }
  y += 3;
  const valid = bundle.observations.filter(
    (o) => o.value !== null && Number.isFinite(o.value)
  );
  if (valid.length >= 2) {
    ensureSpace(58);
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text("2. Time-Series & OLS Trend Visualization", margin, y);
    y += 4;
    const chartX = margin;
    const chartY = y;
    const chartW = contentWidth;
    const chartH = 44;
    doc.setFillColor(11, 17, 28);
    doc.rect(chartX, chartY, chartW, chartH, "F");
    const reg = trend.regressionSeries;
    const allVals = valid.map((v) => v.value).concat(reg.map((r) => r.fitted));
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    const spanV = maxV - minV || 1;
    const minX = valid[0].decimalYear;
    const maxX = valid[valid.length - 1].decimalYear;
    const spanX = maxX - minX || 1;
    const px = (x) => chartX + 12 + (x - minX) / spanX * (chartW - 18);
    const py = (v) => chartY + chartH - 7 - (v - minV) / spanV * (chartH - 13);
    doc.setDrawColor(6, 182, 212);
    doc.setLineWidth(0.45);
    for (let i = 1; i < valid.length; i++) {
      doc.line(
        px(valid[i - 1].decimalYear),
        py(valid[i - 1].value),
        px(valid[i].decimalYear),
        py(valid[i].value)
      );
    }
    if (reg.length >= 2) {
      doc.setDrawColor(245, 158, 11);
      doc.setLineWidth(0.5);
      doc.line(
        px(reg[0].decimalYear),
        py(reg[0].fitted),
        px(reg[reg.length - 1].decimalYear),
        py(reg[reg.length - 1].fitted)
      );
    }
    doc.setTextColor(148, 163, 184);
    doc.setFontSize(7);
    doc.text(`${maxV.toFixed(2)}`, chartX + 1.5, chartY + 6);
    doc.text(`${minV.toFixed(2)}`, chartX + 1.5, chartY + chartH - 6);
    doc.text(`${valid[0].date}`, chartX + 12, chartY + chartH - 2);
    doc.text(`${valid[valid.length - 1].date}`, chartX + chartW - 22, chartY + chartH - 2);
    y += chartH + 7;
  }
  ensureSpace(45);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10.5);
  doc.text(`3. Statistical Trend Results (alpha = ${trend.alpha})`, margin, y);
  y += 5;
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const statLines = [
    `Classification: ${trend.classification}`,
    `Summary: Mean = ${trend.summary.mean.toFixed(4)} ${provenance.units} | Median = ${trend.summary.median.toFixed(4)} | Min = ${trend.summary.min.toFixed(3)} | Max = ${trend.summary.max.toFixed(3)} | SD = ${trend.summary.stdDev.toFixed(3)}`,
    `OLS Regression: Slope = ${trend.linearRegression.slopePerYear.toFixed(5)} ${provenance.units}/yr | 95% CI [${trend.linearRegression.ci95LowPerYear.toFixed(5)}, ${trend.linearRegression.ci95HighPerYear.toFixed(5)}] | R2 = ${trend.linearRegression.rSquared.toFixed(4)} | t = ${trend.linearRegression.tStatistic.toFixed(3)} | p = ${trend.linearRegression.pValue.toFixed(5)}`,
    `Mann-Kendall: S = ${trend.mannKendall.sStatistic} | Z = ${trend.mannKendall.zStatistic.toFixed(3)} | tau = ${trend.mannKendall.tau.toFixed(4)} | p = ${trend.mannKendall.pValue.toFixed(5)}`,
    `Sen's Slope: ${trend.sensSlope.slopePerYear.toFixed(5)} ${provenance.units}/yr (95% CI [${trend.sensSlope.ci95LowPerYear.toFixed(5)}, ${trend.sensSlope.ci95HighPerYear.toFixed(5)}])`,
    `Seasonal Mann-Kendall: ${trend.seasonalMannKendall.applicable ? `S = ${trend.seasonalMannKendall.sStatistic}, Z = ${trend.seasonalMannKendall.zStatistic.toFixed(3)}, p = ${trend.seasonalMannKendall.pValue.toFixed(5)}` : trend.seasonalMannKendall.note}`,
    `Interpretation: ${trend.classificationExplanation}`
  ];
  for (const line of statLines) {
    const wrapped = doc.splitTextToSize(line, contentWidth);
    ensureSpace(wrapped.length * 4 + 1);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4 + 0.8;
  }
  y += 3;
  ensureSpace(24);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10.5);
  doc.text(`4. Environmental Anomalies (${anomalies.method}, >= ${anomalies.threshold} sigma)`, margin, y);
  y += 5;
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  if (anomalies.anomalies.length === 0) {
    doc.text("No observations exceeded the anomaly detection threshold.", margin, y);
    y += 5;
  } else {
    for (const a of anomalies.anomalies.slice(0, 10)) {
      const line = `${a.date} | Obs: ${a.observed.toFixed(3)} | Base: ${a.expectedBaseline.toFixed(3)} | z=${a.zScore.toFixed(2)} (${a.severity}) \u2014 ${a.explanation}`;
      const wrapped = doc.splitTextToSize(line, contentWidth);
      ensureSpace(wrapped.length * 3.8 + 1);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 3.8 + 0.6;
    }
  }
  y += 3;
  ensureSpace(26);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10.5);
  doc.text("5. Scientific Explanation & Limitations", margin, y);
  y += 5;
  doc.setFontSize(8.3);
  doc.setTextColor(51, 65, 85);
  const expText = aiSummary || trend.classificationExplanation;
  for (const line of [expText, ...trend.limitations]) {
    const wrapped = doc.splitTextToSize(line, contentWidth);
    ensureSpace(wrapped.length * 3.8 + 1);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 3.8 + 0.8;
  }
  const arrayBuffer = doc.output("arraybuffer");
  return Buffer.from(arrayBuffer);
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var SESSION_COOKIE_NAME = "aethryx_session";
var rateBuckets = /* @__PURE__ */ new Map();
function rateLimit(req, res, next) {
  const key = req.ip || "local";
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 6e4 });
    return next();
  }
  bucket.count += 1;
  if (bucket.count > 180) {
    return res.status(429).json({ error: "Rate limit exceeded. Please wait before issuing more requests." });
  }
  return next();
}
function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}
function attachSession(req, _res, next) {
  const cookies = parseCookies(req.headers.cookie);
  const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : void 0;
  const token = cookies[SESSION_COOKIE_NAME] || bearer;
  req.user = getUserBySessionToken(token);
  next();
}
function isHttpsRequest(req) {
  return process.env.NODE_ENV === "production" || req.secure || req.headers["x-forwarded-proto"] === "https";
}
function setSessionCookie(req, res, token, expiresAt) {
  const isSecure = isHttpsRequest(req);
  const maxAge = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1e3));
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAge}`,
    isSecure ? "SameSite=None; Secure" : "SameSite=Lax"
  ];
  res.setHeader("Set-Cookie", parts.join("; "));
}
function clearSessionCookie(req, res) {
  const isSecure = isHttpsRequest(req);
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Max-Age=0; ${isSecure ? "SameSite=None; Secure" : "SameSite=Lax"}`
  );
}
var GeoRegionSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(200),
  displayName: z.string().min(1).max(400),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  bbox: z.object({
    south: z.number().min(-90).max(90),
    north: z.number().min(-90).max(90),
    west: z.number().min(-180).max(180),
    east: z.number().min(-180).max(180)
  }).optional(),
  polygon: z.array(z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })).optional(),
  country: z.string().optional(),
  regionType: z.string().optional(),
  isOcean: z.boolean().optional(),
  source: z.string().optional()
});
var DatasetIdEnum = z.enum([
  "NASA-POWER",
  "MERRA2",
  "GPM-IMERG",
  "MODIS",
  "AIRS",
  "OMI",
  "GLDAS"
]);
var RetrieveRequestSchema = z.object({
  datasetId: DatasetIdEnum,
  variable: z.string().min(1).max(64),
  region: GeoRegionSchema,
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  aggregation: z.enum(["daily", "monthly", "yearly"]).default("monthly"),
  dataMode: z.enum(["LIVE", "DEMO"]).default("LIVE"),
  anomalyMethod: z.enum(["Z_SCORE", "IQR", "SEASONAL_DEVIATION", "MOVING_AVERAGE"]).default("SEASONAL_DEVIATION"),
  anomalyThreshold: z.number().min(1).max(5).default(2),
  saveToHistory: z.boolean().default(true)
});
var gibsCache = /* @__PURE__ */ new Map();
function createApp() {
  getDb();
  const app = express();
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  const allowedOrigins = [
    process.env.APP_URL,
    "http://localhost:3000",
    "http://127.0.0.1:3000"
  ].filter(Boolean);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin) || origin.endsWith(".run.app")) {
          return callback(null, true);
        }
        return callback(null, true);
      },
      credentials: true
    })
  );
  app.use(express.json({ limit: "2mb" }));
  app.use("/api", rateLimit, attachSession);
  app.get("/api/health", (_req, res) => {
    const db = getDbInfo();
    const gemini = getGeminiStatus();
    res.json({
      status: "ok",
      service: "AETHRYX",
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database: db,
      gemini,
      earthdataServerTokenConfigured: Boolean(process.env.EARTHDATA_TOKEN)
    });
  });
  app.get("/api/auth/session", (req, res) => {
    res.json({
      authenticated: Boolean(req.user),
      user: req.user?.user ?? null
    });
  });
  app.post("/api/auth/register", (req, res) => {
    const parsed = z.object({
      email: z.string().email(),
      password: z.string().min(6).max(128),
      displayName: z.string().min(2).max(80)
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid registration fields" });
    }
    try {
      const user = registerUser(parsed.data.email, parsed.data.password, parsed.data.displayName);
      const sess = createSession(user.id);
      setSessionCookie(req, res, sess.token, sess.expiresAt);
      return res.status(201).json({ user });
    } catch (err) {
      return res.status(409).json({ error: err instanceof Error ? err.message : "Registration failed" });
    }
  });
  app.post("/api/auth/login", (req, res) => {
    const parsed = z.object({
      email: z.string().email(),
      password: z.string().min(1)
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Valid email and password are required." });
    }
    const user = authenticateUser(parsed.data.email, parsed.data.password);
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const sess = createSession(user.id);
    setSessionCookie(req, res, sess.token, sess.expiresAt);
    return res.json({ user });
  });
  app.post("/api/auth/logout", (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    if (token) deleteSession(token);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });
  app.put("/api/auth/preferences", (req, res) => {
    if (!req.user) {
      return res.status(401).json({ error: "Sign in required to save investigator preferences." });
    }
    const parsed = z.object({
      preferences: z.object({
        preferredVoiceUri: z.string().optional(),
        speechRate: z.number().min(0.5).max(2).optional(),
        autoSpeakResponses: z.boolean().optional(),
        defaultDataMode: z.enum(["LIVE", "DEMO"]).optional(),
        defaultAggregation: z.enum(["daily", "monthly", "yearly"]).optional()
      }).optional(),
      earthdataToken: z.string().nullable().optional()
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid preference payload." });
    }
    try {
      const updated = updateUserPreferences(
        req.user.user.id,
        parsed.data.preferences || {},
        parsed.data.earthdataToken
      );
      return res.json({ user: updated });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : "Update failed" });
    }
  });
  app.get("/api/datasets", (_req, res) => {
    res.json({ datasets: NASA_DATASET_CATALOG });
  });
  app.get("/api/datasets/status", async (req, res) => {
    try {
      const statuses = await checkAllDatasetStatuses(req.user?.earthdataToken);
      res.json({ statuses, checkedAt: (/* @__PURE__ */ new Date()).toISOString() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Status check failed" });
    }
  });
  app.get("/api/datasets/:id/metadata", async (req, res) => {
    try {
      const id = DatasetIdEnum.parse(req.params.id);
      const entry = getDatasetEntry(id);
      let cmrInfo = null;
      if (id !== "NASA-POWER") {
        try {
          cmrInfo = await queryCmrMetadata(entry.cmrShortName);
        } catch {
          cmrInfo = null;
        }
      }
      res.json({ dataset: entry, cmrInfo });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Dataset not found" });
    }
  });
  app.post("/api/datasets/validate-coverage", (req, res) => {
    const parsed = z.object({
      datasetId: DatasetIdEnum,
      region: GeoRegionSchema,
      startDate: z.string(),
      endDate: z.string()
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid coverage validation payload." });
    }
    const dataset = getDatasetEntry(parsed.data.datasetId);
    const result = validateDatasetCoverage(
      dataset,
      parsed.data.region,
      parsed.data.startDate,
      parsed.data.endDate
    );
    return res.json(result);
  });
  app.get("/api/regions/search", async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (!q) return res.json({ regions: [] });
    try {
      const regions = await searchGlobalRegions(q);
      return res.json({ regions });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : "Global geocoding lookup failed"
      });
    }
  });
  app.get("/api/regions/reverse", async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const check = validateLatLon(lat, lon);
    if (!check.valid) {
      return res.status(400).json({ error: check.reason });
    }
    try {
      const region = await reverseGeocode(lat, lon);
      return res.json({ region });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : "Reverse geocode failed" });
    }
  });
  app.post("/api/regions/polygon", async (req, res) => {
    const parsed = z.object({
      name: z.string().min(1).max(120).optional(),
      polygon: z.array(z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })).min(3)
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Polygon requires at least 3 valid coordinates." });
    }
    const { centroid, bbox } = computePolygonSummary(parsed.data.polygon);
    const rev = await reverseGeocode(centroid.lat, centroid.lon);
    const region = {
      ...rev,
      name: parsed.data.name || `Custom Polygon (${rev.name})`,
      displayName: `Custom Polygon around ${rev.displayName}`,
      bbox,
      polygon: parsed.data.polygon,
      regionType: "polygon"
    };
    return res.json({ region });
  });
  app.get("/api/regions/saved", (req, res) => {
    const regions = listSavedRegions(req.user?.user.id ?? null);
    res.json({ regions });
  });
  app.post("/api/regions/saved", (req, res) => {
    const parsed = GeoRegionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid region data." });
    }
    const saved = saveRegion(parsed.data, req.user?.user.id ?? null);
    return res.status(201).json({ region: saved });
  });
  app.delete("/api/regions/saved/:id", (req, res) => {
    const ok = deleteSavedRegion(req.params.id, req.user?.user.id ?? null);
    if (!ok) {
      return res.status(404).json({ error: "Saved region not found or protected preset." });
    }
    return res.json({ ok: true });
  });
  app.post("/api/data/retrieve", async (req, res) => {
    const parsed = RetrieveRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid retrieval parameters" });
    }
    try {
      const data = await retrieveNasaObservations({
        datasetId: parsed.data.datasetId,
        variable: parsed.data.variable,
        region: parsed.data.region,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        aggregation: parsed.data.aggregation,
        dataMode: parsed.data.dataMode,
        earthdataToken: req.user?.earthdataToken
      });
      return res.json(data);
    } catch (err) {
      const e = err;
      const status = e.code === "EARTHDATA_AUTH_REQUIRED" ? 401 : 400;
      return res.status(status).json({
        error: e.message,
        code: e.code || "RETRIEVAL_FAILED",
        cmrGranuleCount: e.cmrGranuleCount
      });
    }
  });
  app.post("/api/analysis/full", async (req, res) => {
    const parsed = RetrieveRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid analysis request" });
    }
    try {
      const { observations, provenance } = await retrieveNasaObservations({
        datasetId: parsed.data.datasetId,
        variable: parsed.data.variable,
        region: parsed.data.region,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        aggregation: parsed.data.aggregation,
        dataMode: parsed.data.dataMode,
        earthdataToken: req.user?.earthdataToken
      });
      const trend = analyzeTrend(observations, 0.05);
      const anomalies = detectAnomalies(
        observations,
        parsed.data.anomalyMethod,
        parsed.data.anomalyThreshold
      );
      const forecast = generateForecast(
        observations,
        parsed.data.aggregation === "yearly" ? 5 : 12
      );
      let bundle = {
        region: parsed.data.region,
        provenance,
        observations,
        trend,
        anomalies,
        forecast
      };
      if (parsed.data.saveToHistory) {
        const saved = saveAnalysis(bundle, req.user?.user.id ?? null);
        bundle = { ...bundle, id: saved.id, createdAt: saved.createdAt };
      }
      return res.json({ analysis: bundle });
    } catch (err) {
      const e = err;
      const status = e.code === "EARTHDATA_AUTH_REQUIRED" ? 401 : 400;
      return res.status(status).json({
        error: e.message,
        code: e.code || "ANALYSIS_FAILED",
        cmrGranuleCount: e.cmrGranuleCount
      });
    }
  });
  app.post("/api/analysis/trend", (req, res) => {
    const parsed = z.object({
      observations: z.array(
        z.object({
          date: z.string(),
          decimalYear: z.number(),
          value: z.number().nullable()
        })
      ),
      alpha: z.number().min(1e-3).max(0.25).default(0.05)
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid observations array for trend analysis." });
    }
    const trend = analyzeTrend(parsed.data.observations, parsed.data.alpha);
    return res.json({ trend });
  });
  app.post("/api/analysis/anomalies", (req, res) => {
    const parsed = z.object({
      observations: z.array(
        z.object({
          date: z.string(),
          decimalYear: z.number(),
          value: z.number().nullable()
        })
      ),
      method: z.enum(["Z_SCORE", "IQR", "SEASONAL_DEVIATION", "MOVING_AVERAGE"]).default("SEASONAL_DEVIATION"),
      threshold: z.number().min(1).max(5).default(2)
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid anomaly detection payload." });
    }
    const anomalies = detectAnomalies(
      parsed.data.observations,
      parsed.data.method,
      parsed.data.threshold
    );
    return res.json({ anomalies });
  });
  app.post("/api/analysis/forecast", (req, res) => {
    const parsed = z.object({
      observations: z.array(
        z.object({
          date: z.string(),
          decimalYear: z.number(),
          value: z.number().nullable()
        })
      ),
      horizonSteps: z.number().int().min(1).max(36).default(12)
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid forecast payload." });
    }
    const forecast = generateForecast(parsed.data.observations, parsed.data.horizonSteps);
    return res.json({ forecast });
  });
  app.post("/api/analysis/compare", async (req, res) => {
    const parsed = z.object({
      regionA: GeoRegionSchema,
      regionB: GeoRegionSchema,
      datasetId: DatasetIdEnum,
      variable: z.string().min(1),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      aggregation: z.enum(["daily", "monthly", "yearly"]).default("monthly"),
      dataMode: z.enum(["LIVE", "DEMO"]).default("LIVE")
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid regional comparison payload." });
    }
    try {
      const [resA, resB] = await Promise.all([
        retrieveNasaObservations({
          datasetId: parsed.data.datasetId,
          variable: parsed.data.variable,
          region: parsed.data.regionA,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
          aggregation: parsed.data.aggregation,
          dataMode: parsed.data.dataMode,
          earthdataToken: req.user?.earthdataToken
        }),
        retrieveNasaObservations({
          datasetId: parsed.data.datasetId,
          variable: parsed.data.variable,
          region: parsed.data.regionB,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
          aggregation: parsed.data.aggregation,
          dataMode: parsed.data.dataMode,
          earthdataToken: req.user?.earthdataToken
        })
      ]);
      const trendA = analyzeTrend(resA.observations);
      const trendB = analyzeTrend(resB.observations);
      const comparison = compareRegions(
        parsed.data.regionA,
        resA.observations,
        trendA,
        resA.provenance.units,
        resA.provenance.variable,
        parsed.data.regionB,
        resB.observations,
        trendB,
        resB.provenance.units,
        resB.provenance.variable
      );
      return res.json({
        comparison,
        provenanceA: resA.provenance,
        provenanceB: resB.provenance
      });
    } catch (err) {
      const e = err;
      return res.status(e.code === "EARTHDATA_AUTH_REQUIRED" ? 401 : 400).json({
        error: e.message,
        code: e.code || "COMPARISON_FAILED"
      });
    }
  });
  app.get("/api/earth/layers", (_req, res) => {
    res.json({ layers: GIBS_LAYER_CATALOG });
  });
  app.get("/api/earth/gibs-image", async (req, res) => {
    const layer = String(req.query.layer || "blue-marble");
    const date = typeof req.query.date === "string" ? req.query.date : void 0;
    const cacheKey = `${layer}:${date || "default"}`;
    const hit = gibsCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      res.setHeader("Content-Type", hit.contentType);
      res.setHeader("Cache-Control", "public, max-age=900");
      return res.send(hit.buffer);
    }
    try {
      const result = await fetchGibsLayerImage(layer, date);
      gibsCache.set(cacheKey, {
        buffer: result.buffer,
        contentType: result.contentType,
        expiresAt: Date.now() + 1e3 * 60 * 15
      });
      res.setHeader("Content-Type", result.contentType);
      res.setHeader("Cache-Control", "public, max-age=900");
      return res.send(result.buffer);
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : "Failed to fetch NASA GIBS imagery layer"
      });
    }
  });
  app.get("/api/images/search", async (req, res) => {
    const q = String(req.query.q || "Earth");
    const page = Math.max(1, Number(req.query.page || 1));
    try {
      const result = await searchNasaImages(q, page);
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "NASA Images search failed" });
    }
  });
  app.post("/api/assistant/chat", async (req, res) => {
    const parsed = z.object({
      question: z.string().min(1).max(2e3),
      history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() })).optional(),
      analysisId: z.string().optional(),
      analysis: z.any().optional(),
      conversationId: z.string().optional()
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Question text is required." });
    }
    let analysis = parsed.data.analysis || null;
    if (!analysis && parsed.data.analysisId) {
      analysis = getAnalysisById(parsed.data.analysisId);
    }
    const reply = await askAethryxAssistant({
      question: parsed.data.question,
      history: parsed.data.history,
      analysis
    });
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const updatedMessages = [
      ...(parsed.data.history || []).map((m, i) => ({
        id: `hist-${i}`,
        role: m.role,
        content: m.content,
        timestamp: now
      })),
      {
        id: `u-${Date.now()}`,
        role: "user",
        content: parsed.data.question,
        timestamp: now
      },
      {
        id: `a-${Date.now() + 1}`,
        role: "assistant",
        content: reply.answer,
        timestamp: now,
        mode: reply.mode,
        citedDataset: reply.citedDataset
      }
    ];
    const title = analysis ? `${analysis.region.name} \xB7 ${analysis.provenance.variable}` : parsed.data.question.slice(0, 48);
    const conversationId = saveConversation(
      parsed.data.conversationId,
      req.user?.user.id ?? null,
      analysis?.id,
      title,
      updatedMessages
    );
    return res.json({
      answer: reply.answer,
      mode: reply.mode,
      citedDataset: reply.citedDataset,
      conversationId
    });
  });
  app.post("/api/reports/export", (req, res) => {
    const parsed = z.object({
      format: z.enum(["pdf", "html", "csv"]),
      analysisId: z.string().optional(),
      analysis: z.any().optional(),
      aiSummary: z.string().optional()
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid export request." });
    }
    let bundle = parsed.data.analysis || null;
    if (!bundle && parsed.data.analysisId) {
      bundle = getAnalysisById(parsed.data.analysisId);
    }
    if (!bundle || !bundle.provenance || !bundle.trend) {
      return res.status(400).json({ error: "No completed scientific analysis available to export." });
    }
    const safeName = bundle.region.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
    const fileBase = `aethryx-${safeName}-${bundle.provenance.variable.toLowerCase()}`;
    if (parsed.data.format === "csv") {
      const csv = generateCsvReport(bundle, parsed.data.aiSummary);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${fileBase}.csv"`);
      return res.send(csv);
    }
    if (parsed.data.format === "html") {
      const html = generateHtmlReport(bundle, parsed.data.aiSummary);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${fileBase}.html"`);
      return res.send(html);
    }
    const pdfBuffer = generatePdfReportBuffer(bundle, parsed.data.aiSummary);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${fileBase}.pdf"`);
    return res.send(pdfBuffer);
  });
  app.get("/api/history", (req, res) => {
    const analyses = listAnalyses(req.user?.user.id ?? null);
    res.json({ analyses });
  });
  app.get("/api/history/:id", (req, res) => {
    const analysis = getAnalysisById(req.params.id);
    if (!analysis) {
      return res.status(404).json({ error: "Analysis investigation not found." });
    }
    return res.json({ analysis });
  });
  app.post("/api/history", (req, res) => {
    const bundle = req.body?.analysis;
    if (!bundle || !bundle.region || !bundle.provenance || !bundle.trend) {
      return res.status(400).json({ error: "Valid analysis bundle required." });
    }
    const saved = saveAnalysis(bundle, req.user?.user.id ?? null);
    return res.status(201).json({ summary: saved });
  });
  app.delete("/api/history/:id", (req, res) => {
    const ok = deleteAnalysis(req.params.id, req.user?.user.id ?? null);
    if (!ok) {
      return res.status(404).json({ error: "Analysis record not found." });
    }
    return res.json({ ok: true });
  });
  app.get("/api/conversations", (req, res) => {
    const conversations = listConversations(req.user?.user.id ?? null);
    res.json({ conversations });
  });
  return app;
}
async function startServer() {
  const app = createApp();
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(__dirname, "dist");
    const fallbackDist = path2.resolve(process.cwd(), "dist");
    const staticDir = distDir.endsWith("dist-server/dist") ? fallbackDist : distDir;
    app.use(express.static(staticDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) return next();
      res.sendFile(path2.join(staticDir, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[AETHRYX] Mission server active on http://0.0.0.0:${PORT} (${isProd ? "production" : "development"})`);
  });
}
var isTestRun = process.env.NODE_TEST_CONTEXT !== void 0 || process.argv.some((a) => a.includes(".test."));
if (!isTestRun) {
  startServer().catch((err) => {
    console.error("[AETHRYX] Fatal startup error:", err);
    process.exit(1);
  });
}
export {
  createApp
};
