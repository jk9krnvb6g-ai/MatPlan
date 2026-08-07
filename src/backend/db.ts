import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { RequestItem, User, Department, WorkGroup } from '../frontend/types';
import { SEED_USERS, seedRequests, INITIAL_WORK_GROUPS, DEPARTMENTS } from '../frontend/data/catalog';

interface DbSchema {
  requests: RequestItem[];
  users: User[];
  departments: Department[];
  workGroups: WorkGroup[];
  customItems: Record<string, string[]>;
  itemPrices: Record<string, number>;
  materialActive: Record<string, boolean>;
  isPlanFrozen: boolean;
  fiscalYear: string;
  isCatalogCleared?: boolean;
}

const DB_FILE_PATH = path.join(process.cwd(), 'src', 'backend', 'db.json');

// Helper to ensure db.json exists with seed data
function initializeDb(): DbSchema {
  try {
    if (fs.existsSync(DB_FILE_PATH)) {
      const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.error('Error reading DB, re-initializing...', err);
  }

  // Create default state
  const defaultState: DbSchema = {
    requests: seedRequests(),
    users: SEED_USERS,
    departments: DEPARTMENTS,
    workGroups: INITIAL_WORK_GROUPS,
    customItems: {},
    itemPrices: {},
    materialActive: {},
    isPlanFrozen: false,
    fiscalYear: '2569'
  };

  // Ensure directories exist
  const dir = path.dirname(DB_FILE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(DB_FILE_PATH, JSON.stringify(defaultState, null, 2), 'utf-8');
  return defaultState;
}

let dbCache: DbSchema = initializeDb();

// MySQL Configuration & Initialization
let mysqlPool: mysql.Pool | null = null;
const DB_HOST = process.env.DB_HOST;
const DB_USER = process.env.DB_USER;
const DB_PASSWORD = process.env.DB_PASSWORD;
const DB_NAME = process.env.DB_NAME || 'MatPlan';

if (DB_HOST && DB_USER) {
  console.log(`[MySQL] Configuring connection pool for host: ${DB_HOST}, database: ${DB_NAME}`);
  mysqlPool = mysql.createPool({
    host: DB_HOST,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 10000
  });

  // Setup MySQL table and load state
  setupMySQLTable().catch(err => {
    console.error('[MySQL] Setup / Load error:', err);
  });
} else {
  console.log('[MySQL] DB_HOST or DB_USER not set. Using local file-based db.json storage.');
}

async function setupMySQLTable() {
  if (!mysqlPool) return;
  try {
    // 1. Create table if not exists
    await mysqlPool.query(`
      CREATE TABLE IF NOT EXISTS system_state (
        id INT PRIMARY KEY DEFAULT 1,
        state_data LONGTEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // 2. Load state from table
    const [rows]: any = await mysqlPool.query('SELECT state_data FROM system_state WHERE id = 1');
    if (rows && rows.length > 0) {
      console.log('[MySQL] Successfully loaded state from MySQL database!');
      dbCache = JSON.parse(rows[0].state_data);
    } else {
      console.log('[MySQL] No state found in MySQL. Seeding default state...');
      await mysqlPool.query(
        'INSERT INTO system_state (id, state_data) VALUES (1, ?) ON DUPLICATE KEY UPDATE state_data = ?',
        [JSON.stringify(dbCache), JSON.stringify(dbCache)]
      );
    }
  } catch (err) {
    console.error('[MySQL] Failed to setup MySQL database table:', err);
  }
}

export function getDb(): DbSchema {
  return dbCache;
}

export function saveDb(data: Partial<DbSchema>): DbSchema {
  dbCache = { ...dbCache, ...data };
  
  // 1. Save locally to db.json
  try {
    const dir = path.dirname(DB_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DB_FILE_PATH, JSON.stringify(dbCache, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save to db.json:', err);
  }

  // 2. Save asynchronously to MySQL if active
  if (mysqlPool) {
    mysqlPool.query(
      'INSERT INTO system_state (id, state_data) VALUES (1, ?) ON DUPLICATE KEY UPDATE state_data = ?',
      [JSON.stringify(dbCache), JSON.stringify(dbCache)]
    ).then(() => {
      console.log('[MySQL] Successfully updated system state in database.');
    }).catch(err => {
      console.error('[MySQL] Failed to write state update to database:', err);
    });
  }

  return dbCache;
}
