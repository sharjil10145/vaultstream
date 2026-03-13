const express = require('express');
const db      = require('../db');
const { adminAuth } = require('../middleware');

const router = express.Router();

// GET /api/admin/users
router.get('/users', adminAuth, (req, res) => {
  const data = db.read();
  const users = data.users
    .filter(u => u.id !== req.user.id || true)   // include all
    .map(u => ({
      id: u.id, name: u.name, email: u.email,
      role: u.role, createdAt: u.createdAt,
      accessCount: data.access.filter(a => a.userId === u.id).length
    }));
  return res.json(users);
});

// DELETE /api/admin/users/:id
router.delete('/users/:id', adminAuth, (req, res) => {
  if (req.params.id === req.user.id)
    return res.status(400).json({ error: 'Cannot delete yourself' });
  db.update(data => {
    data.users  = data.users.filter(u => u.id !== req.params.id);
    data.access = data.access.filter(a => a.userId !== req.params.id);
    data.codes  = data.codes.map(c => c.usedBy === req.params.id
      ? { ...c, usedBy: null, usedAt: null } : c
    );
    data.progress = data.progress.filter(p => p.userId !== req.params.id);
  });
  return res.json({ message: 'User deleted' });
});

// POST /api/admin/users/:id/promote
router.post('/users/:id/promote', adminAuth, (req, res) => {
  let found = false;
  db.update(data => {
    const user = data.users.find(u => u.id === req.params.id);
    if (user) { user.role = 'admin'; found = true; }
  });
  if (!found) return res.status(404).json({ error: 'User not found' });
  return res.json({ message: 'User promoted to admin' });
});

// GET /api/admin/analytics
router.get('/analytics', adminAuth, (req, res) => {
  const data  = db.read();
  const now   = new Date();
  const last30 = new Date(now - 30 * 86400000);

  const totalContent = data.content.length;
  const totalVideos  = data.content.filter(c => c.type === 'video').length;
  const totalPdfs    = data.content.filter(c => c.type === 'pdf').length;
  const totalUsers   = data.users.filter(u => u.role !== 'admin').length;
  const totalCodes   = data.codes.length;
  const usedCodes    = data.codes.filter(c => c.usedBy).length;
  const totalAccess  = data.access.length;
  const recentUsers  = data.users.filter(u => new Date(u.createdAt) > last30).length;
  const recentCodes  = data.codes.filter(c => c.usedAt && new Date(c.usedAt) > last30).length;

  const accessByContent = {};
  data.access.forEach(a => { accessByContent[a.contentId] = (accessByContent[a.contentId] || 0) + 1; });
  const topContent = Object.entries(accessByContent)
    .sort(([,a],[,b]) => b - a).slice(0, 5)
    .map(([id, count]) => {
      const c = data.content.find(x => x.id === id);
      return { id, title: c ? c.title : '[Deleted]', type: c ? c.type : '', count };
    });

  return res.json({
    totalContent, totalVideos, totalPdfs,
    totalUsers, totalCodes, usedCodes, totalAccess,
    recentUsers, recentCodes, topContent,
    codeRedemptionRate: totalCodes > 0 ? Math.round((usedCodes / totalCodes) * 100) : 0
  });
});

// GET /api/admin/access
router.get('/access', adminAuth, (req, res) => {
  const data    = db.read();
  const records = data.access.map(a => {
    const user    = data.users.find(u => u.id === a.userId);
    const content = data.content.find(c => c.id === a.contentId);
    return {
      ...a,
      userName:     user    ? user.name    : '[Deleted]',
      userEmail:    user    ? user.email   : '',
      contentTitle: content ? content.title: '[Deleted]',
      contentType:  content ? content.type : ''
    };
  });
  return res.json(records);
});

module.exports = router;
