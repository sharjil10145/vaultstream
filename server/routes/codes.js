const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db      = require('../db');
const { auth, adminAuth } = require('../middleware');

const router = express.Router();

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 12; i++) {
    if (i > 0 && i % 4 === 0) code += '-';
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code; // XXXX-XXXX-XXXX
}

// POST /api/codes/generate  (admin only)
router.post('/generate', adminAuth, (req, res) => {
  const { contentId, count = 1, expiresInDays, note } = req.body;
  if (!contentId) return res.status(400).json({ error: 'contentId required' });

  const data = db.read();
  const content = data.content.find(c => c.id === contentId);
  if (!content) return res.status(404).json({ error: 'Content not found' });

  const qty      = Math.min(Math.max(1, parseInt(count) || 1), 100);
  const expiresAt = expiresInDays
    ? new Date(Date.now() + parseInt(expiresInDays) * 86400000).toISOString()
    : null;

  const newCodes = [];
  db.update(data => {
    for (let i = 0; i < qty; i++) {
      let code, attempts = 0;
      do { code = generateCode(); attempts++; }
      while (data.codes.find(c => c.code === code) && attempts < 200);
      const entry = {
        id: uuidv4(), code, contentId,
        createdBy: req.user.id, note: note || '',
        expiresAt, usedBy: null, usedAt: null,
        createdAt: new Date().toISOString()
      };
      data.codes.push(entry);
      newCodes.push(entry);
    }
  });
  return res.json({ codes: newCodes });
});

// POST /api/codes/redeem
router.post('/redeem', auth, (req, res) => {
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'Code required' });
  const normalized = code.trim().toUpperCase();

  let result = null, errStatus = null, errMsg = null;
  db.update(data => {
    const entry = data.codes.find(c => c.code === normalized);
    if (!entry) { errStatus = 404; errMsg = 'Invalid code'; return; }

    const now = new Date();
    if (entry.expiresAt && new Date(entry.expiresAt) < now)
      { errStatus = 410; errMsg = 'This code has expired'; return; }

    if (entry.usedBy) {
      errStatus = 409;
      errMsg = entry.usedBy === req.user.id
        ? 'You have already used this code'
        : 'This code has already been used';
      return;
    }

    const hasAccess = data.access.find(a =>
      a.userId === req.user.id && a.contentId === entry.contentId &&
      (!a.expiresAt || new Date(a.expiresAt) > now)
    );
    if (hasAccess) { errStatus = 409; errMsg = 'You already have access to this content'; return; }

    // Mark code used & grant access
    entry.usedBy = req.user.id;
    entry.usedAt = now.toISOString();
    data.access.push({
      id: uuidv4(), userId: req.user.id,
      contentId: entry.contentId, codeId: entry.id,
      expiresAt: entry.expiresAt, grantedAt: now.toISOString()
    });

    const content = data.content.find(c => c.id === entry.contentId);
    result = {
      message: `"${content ? content.title : 'Content'}" has been unlocked for you!`,
      contentId: entry.contentId,
      contentTitle: content ? content.title : '',
      contentType:  content ? content.type  : ''
    };
  });

  if (errStatus) return res.status(errStatus).json({ error: errMsg });
  return res.json(result);
});

// GET /api/codes  (admin only)
router.get('/', adminAuth, (req, res) => {
  const data = db.read();
  const codes = data.codes.map(c => {
    const content    = data.content.find(x => x.id === c.contentId);
    const usedByUser = c.usedBy ? data.users.find(u => u.id === c.usedBy) : null;
    return {
      ...c,
      contentTitle: content ? content.title : '[Deleted]',
      contentType:  content ? content.type  : '',
      usedByName:  usedByUser ? usedByUser.name  : null,
      usedByEmail: usedByUser ? usedByUser.email : null
    };
  });
  return res.json(codes);
});

// DELETE /api/codes/:id  (admin only)
router.delete('/:id', adminAuth, (req, res) => {
  const data = db.read();
  const idx  = data.codes.findIndex(c => c.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Code not found' });
  db.update(data => data.codes.splice(data.codes.findIndex(c => c.id === req.params.id), 1));
  return res.json({ message: 'Code revoked' });
});

// DELETE /api/codes/access/:contentId/:userId  (admin only)
router.delete('/access/:contentId/:userId', adminAuth, (req, res) => {
  db.update(data => {
    data.access = data.access.filter(a =>
      !(a.contentId === req.params.contentId && a.userId === req.params.userId)
    );
  });
  return res.json({ message: 'Access revoked' });
});

module.exports = router;
