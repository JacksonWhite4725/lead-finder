/**
 * SQLite Database Layer (using sql.js - pure JavaScript)
 *
 * Handles:
 * - Lead storage and deduplication
 * - Search history
 * - Export tracking
 */

import initSqlJs from 'sql.js';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let db = null;
let SQL = null;
let dbPath = null;

/**
 * Initialize the database
 * @param {string} customDbPath - Path to database file
 * @returns {Promise<Object>} SQLite database instance
 */
export async function initDatabase(customDbPath = null) {
  if (db) return db;

  // Initialize SQL.js
  if (!SQL) {
    SQL = await initSqlJs();
  }

  dbPath = customDbPath || process.env.DATABASE_PATH || path.join(__dirname, '../../data/leads.db');

  // Ensure directory exists
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // Load existing database or create new one
  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  // Create tables
  db.run(`
    -- Main leads table
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      external_id TEXT,
      name TEXT NOT NULL,
      address TEXT,
      city TEXT,
      state TEXT,
      zip_code TEXT,
      phone TEXT,
      email TEXT,
      website TEXT,
      category TEXT,
      entity_type TEXT,
      date_registered TEXT,
      status TEXT DEFAULT 'new',
      has_website INTEGER DEFAULT 0,
      discovered_website TEXT,
      raw_data TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      exported_at TEXT,
      UNIQUE(source, external_id)
    )
  `);

  db.run(`CREATE INDEX IF NOT EXISTS idx_leads_state ON leads(state)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_leads_city ON leads(city)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_leads_has_website ON leads(has_website)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads(created_at)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_leads_source ON leads(source)`);

  db.run(`
    CREATE TABLE IF NOT EXISTS search_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      search_type TEXT NOT NULL,
      parameters TEXT NOT NULL,
      results_count INTEGER DEFAULT 0,
      new_leads_count INTEGER DEFAULT 0,
      executed_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS export_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      leads_count INTEGER NOT NULL,
      filters TEXT,
      exported_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Save to disk
  saveDatabase();

  return db;
}

/**
 * Save database to disk
 */
function saveDatabase() {
  if (db && dbPath) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
  }
}

/**
 * Get database instance
 * @returns {Promise<Object>} SQLite database instance
 */
export async function getDatabase() {
  if (!db) {
    await initDatabase();
  }
  return db;
}

/**
 * Close database connection
 */
export function closeDatabase() {
  if (db) {
    saveDatabase();
    db.close();
    db = null;
  }
}

/**
 * Insert or update a lead
 * @param {Object} lead - Lead object
 * @returns {Object} Insert result
 */
export function upsertLead(lead) {
  if (!db) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }

  const externalId = lead.externalId || `${lead.source}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

  try {
    // Check if exists
    const existing = db.exec(`SELECT id FROM leads WHERE source = '${escapeStr(lead.source)}' AND external_id = '${escapeStr(externalId)}'`);

    if (existing.length > 0 && existing[0].values.length > 0) {
      // Update
      db.run(`
        UPDATE leads SET
          name = '${escapeStr(lead.name)}',
          address = ${nullOrStr(lead.address)},
          city = ${nullOrStr(lead.city)},
          state = ${nullOrStr(lead.state)},
          zip_code = ${nullOrStr(lead.zipCode)},
          phone = ${nullOrStr(lead.phone)},
          email = ${nullOrStr(lead.email)},
          website = ${nullOrStr(lead.website)},
          category = ${nullOrStr(lead.category)},
          has_website = ${lead.hasWebsite ? 1 : 0},
          discovered_website = ${nullOrStr(lead.discoveredWebsite)},
          updated_at = CURRENT_TIMESTAMP
        WHERE source = '${escapeStr(lead.source)}' AND external_id = '${escapeStr(externalId)}'
      `);
      saveDatabase();
      return { success: true, changes: 0, updated: true };
    } else {
      // Insert
      db.run(`
        INSERT INTO leads (
          source, external_id, name, address, city, state, zip_code,
          phone, email, website, category, entity_type, date_registered,
          status, has_website, discovered_website, raw_data
        ) VALUES (
          '${escapeStr(lead.source)}',
          '${escapeStr(externalId)}',
          '${escapeStr(lead.name)}',
          ${nullOrStr(lead.address)},
          ${nullOrStr(lead.city)},
          ${nullOrStr(lead.state)},
          ${nullOrStr(lead.zipCode)},
          ${nullOrStr(lead.phone)},
          ${nullOrStr(lead.email)},
          ${nullOrStr(lead.website)},
          ${nullOrStr(lead.category)},
          ${nullOrStr(lead.entityType)},
          ${nullOrStr(lead.dateRegistered)},
          'new',
          ${lead.hasWebsite ? 1 : 0},
          ${nullOrStr(lead.discoveredWebsite)},
          ${nullOrStr(lead.rawData ? JSON.stringify(lead.rawData) : null)}
        )
      `);
      saveDatabase();
      return { success: true, changes: 1, inserted: true };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// Helper to escape strings for SQL
function escapeStr(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/'/g, "''");
}

// Helper to return NULL or quoted string
function nullOrStr(val) {
  if (val === null || val === undefined || val === '') return 'NULL';
  return `'${escapeStr(val)}'`;
}

/**
 * Insert multiple leads
 * @param {Array<Object>} leads - Array of leads
 * @returns {Object} Bulk insert result
 */
export function bulkInsertLeads(leads) {
  let inserted = 0;
  let updated = 0;
  let errors = 0;

  for (const lead of leads) {
    const result = upsertLead(lead);
    if (result.success) {
      if (result.inserted) {
        inserted++;
      } else {
        updated++;
      }
    } else {
      errors++;
    }
  }

  saveDatabase();
  return { inserted, updated, errors, total: leads.length };
}

/**
 * Get leads with filters
 * @param {Object} filters - Query filters
 * @returns {Array<Object>} Filtered leads
 */
export function getLeads(filters = {}) {
  if (!db) {
    throw new Error('Database not initialized');
  }

  let query = 'SELECT * FROM leads WHERE 1=1';

  if (filters.state) {
    query += ` AND state = '${escapeStr(filters.state.toUpperCase())}'`;
  }

  if (filters.city) {
    query += ` AND UPPER(city) = '${escapeStr(filters.city.toUpperCase())}'`;
  }

  if (filters.zipCode) {
    query += ` AND zip_code = '${escapeStr(filters.zipCode)}'`;
  }

  if (filters.source) {
    query += ` AND source = '${escapeStr(filters.source)}'`;
  }

  if (filters.category) {
    query += ` AND UPPER(category) LIKE '%${escapeStr(filters.category.toUpperCase())}%'`;
  }

  if (filters.hasWebsite !== undefined) {
    query += ` AND has_website = ${filters.hasWebsite ? 1 : 0}`;
  }

  if (filters.withoutWebsite) {
    query += ' AND has_website = 0';
  }

  if (filters.notExported) {
    query += ' AND exported_at IS NULL';
  }

  if (filters.sinceDate) {
    query += ` AND created_at >= '${escapeStr(filters.sinceDate)}'`;
  }

  if (filters.search) {
    query += ` AND (UPPER(name) LIKE '%${escapeStr(filters.search.toUpperCase())}%' OR UPPER(address) LIKE '%${escapeStr(filters.search.toUpperCase())}%')`;
  }

  query += ' ORDER BY created_at DESC';

  if (filters.limit) {
    query += ` LIMIT ${parseInt(filters.limit)}`;
  }

  if (filters.offset) {
    query += ` OFFSET ${parseInt(filters.offset)}`;
  }

  const result = db.exec(query);

  if (result.length === 0) return [];

  const columns = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj;
  });
}

/**
 * Get leads without websites
 * @param {Object} filters - Additional filters
 * @returns {Array<Object>} Leads without websites
 */
export function getLeadsWithoutWebsites(filters = {}) {
  return getLeads({ ...filters, withoutWebsite: true });
}

/**
 * Get lead count by various groupings
 * @returns {Object} Statistics
 */
export function getLeadStats() {
  if (!db) {
    return { total: 0, withoutWebsite: 0, byState: [], bySource: [], lastWeek: 0 };
  }

  const getCount = (query) => {
    const result = db.exec(query);
    if (result.length === 0 || result[0].values.length === 0) return 0;
    return result[0].values[0][0];
  };

  const getGrouped = (query) => {
    const result = db.exec(query);
    if (result.length === 0) return [];
    const columns = result[0].columns;
    return result[0].values.map(row => {
      const obj = {};
      columns.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    });
  };

  return {
    total: getCount('SELECT COUNT(*) as count FROM leads'),
    withoutWebsite: getCount('SELECT COUNT(*) as count FROM leads WHERE has_website = 0'),
    byState: getGrouped('SELECT state, COUNT(*) as count FROM leads GROUP BY state ORDER BY count DESC'),
    bySource: getGrouped('SELECT source, COUNT(*) as count FROM leads GROUP BY source ORDER BY count DESC'),
    lastWeek: getCount("SELECT COUNT(*) as count FROM leads WHERE created_at >= date('now', '-7 days')")
  };
}

/**
 * Mark leads as exported
 * @param {Array<number>} leadIds - Array of lead IDs
 */
export function markAsExported(leadIds) {
  if (!db || !leadIds.length) return;

  const ids = leadIds.join(',');
  db.run(`UPDATE leads SET exported_at = CURRENT_TIMESTAMP WHERE id IN (${ids})`);
  saveDatabase();
}

/**
 * Record a search in history
 * @param {string} searchType - Type of search
 * @param {Object} parameters - Search parameters
 * @param {number} resultsCount - Total results
 * @param {number} newLeadsCount - New leads found
 */
export function recordSearch(searchType, parameters, resultsCount, newLeadsCount) {
  if (!db) return;

  db.run(`
    INSERT INTO search_history (search_type, parameters, results_count, new_leads_count)
    VALUES ('${escapeStr(searchType)}', '${escapeStr(JSON.stringify(parameters))}', ${resultsCount}, ${newLeadsCount})
  `);
  saveDatabase();
}

/**
 * Record an export
 * @param {string} filename - Export filename
 * @param {number} leadsCount - Number of leads exported
 * @param {Object} filters - Export filters used
 */
export function recordExport(filename, leadsCount, filters = {}) {
  if (!db) return;

  db.run(`
    INSERT INTO export_history (filename, leads_count, filters)
    VALUES ('${escapeStr(filename)}', ${leadsCount}, '${escapeStr(JSON.stringify(filters))}')
  `);
  saveDatabase();
}

/**
 * Get search history
 * @param {number} limit - Max records
 * @returns {Array<Object>} Search history
 */
export function getSearchHistory(limit = 50) {
  if (!db) return [];

  const result = db.exec(`SELECT * FROM search_history ORDER BY executed_at DESC LIMIT ${limit}`);
  if (result.length === 0) return [];

  const columns = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj;
  });
}

/**
 * Check if a lead already exists
 * @param {string} source - Lead source
 * @param {string} externalId - External ID
 * @returns {boolean} True if exists
 */
export function leadExists(source, externalId) {
  if (!db) return false;

  const result = db.exec(`SELECT 1 FROM leads WHERE source = '${escapeStr(source)}' AND external_id = '${escapeStr(externalId)}'`);
  return result.length > 0 && result[0].values.length > 0;
}

/**
 * Delete old leads
 * @param {number} daysOld - Delete leads older than this
 * @returns {number} Number deleted
 */
export function cleanupOldLeads(daysOld = 90) {
  if (!db) return 0;

  const before = getLeadStats().total;
  db.run(`
    DELETE FROM leads
    WHERE created_at < date('now', '-${daysOld} days')
    AND exported_at IS NOT NULL
  `);
  saveDatabase();
  const after = getLeadStats().total;
  return before - after;
}

export default {
  initDatabase,
  getDatabase,
  closeDatabase,
  upsertLead,
  bulkInsertLeads,
  getLeads,
  getLeadsWithoutWebsites,
  getLeadStats,
  markAsExported,
  recordSearch,
  recordExport,
  getSearchHistory,
  leadExists,
  cleanupOldLeads
};
