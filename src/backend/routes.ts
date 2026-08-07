import { Router } from 'express';
import { getDb, saveDb } from './db';
import { SEED_USERS, seedRequests, INITIAL_WORK_GROUPS, DEPARTMENTS } from '../frontend/data/catalog';

const router = Router();

// Get current state
router.get('/state', (req, res) => {
  try {
    const db = getDb();
    res.json({ success: true, data: db });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Update database state
router.post('/state', (req, res) => {
  try {
    const updated = saveDb(req.body);
    res.json({ success: true, data: updated });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Reset database state to seed defaults
router.post('/reset', (req, res) => {
  try {
    const seedData = {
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
    saveDb(seedData);
    res.json({ success: true, data: seedData });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
