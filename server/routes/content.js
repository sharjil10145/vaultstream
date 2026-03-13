const express  = require('express');
const multer   = require('multer');
const path     = require('path');
const fs       = require('fs');
const { v4: uuidv4 } = require('uuid');
const db       = require('../db');
const { auth, adminAuth } = require('../middleware');

const router = express.Router();

const UPLOADS = process.env.DATA_DIR
  ? path.join(process.env.DATA_DIR, 'uploads')
  : path.join(__dirname, '..', '..', 'uploads');
['videos','pdfs'].forEach(d => fs.mkdirSync(path.join(UPLOADS, d), { recursive: true }));

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(UPLOADS, file.mimetype.startsWith('video/') ? 'videos' : 'pdfs'));
  },
  filename: (req, file, cb) => cb(null, uuidv4() + path.extname(file.originalname))
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ['video/mp4','video/webm','video/ogg','video/quicktime','video/x-msvideo','application/pdf'];
    ok.includes(file.mimetype) ? cb(null, true) : cb(new Error('Unsupported file type'));
  }
});

// POST /api/content/upload
router.post('/upload', adminAuth, upload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const { title, description } = req.body;
    if (!title) return res.status(400).json({ error: 'Title required' });
    const isVideo = req.file.mimetype.startsWith('video/');
    const item = {
      id: uuidv4(), type: isVideo ? 'video' : 'pdf',
      title, description: description || '',
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size, mimetype: req.file.mimetype,
      uploadedBy: req.user.id, createdAt: new Date().toISOString()
    };
    db.update(data => data.content.push(item));
    return res.json({ message: 'Uploaded successfully', content: item });
  } catch (e) {
    console.error('upload error', e);
    return res.status(500).json({ error: 'Upload failed' });
  }
});

// GET /api/content
router.get('/', auth, (req, res) => {
  const data = db.read();
  const isAdmin = req.user.role === 'admin';
  const now = new Date();
  const items = data.content.map(item => {
    const unlocked = isAdmin || !!data.access.find(a =>
      a.userId === req.user.id && a.contentId === item.id &&
      (!a.expiresAt || new Date(a.expiresAt) > now)
    );
    return { ...item, unlocked };
  });
  return res.json(items);
});

// GET /api/content/:id
router.get('/:id', auth, (req, res) => {
  const data = db.read();
  const item = data.content.find(c => c.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });
  const now = new Date();
  const unlocked = req.user.role === 'admin' || !!data.access.find(a =>
    a.userId === req.user.id && a.contentId === item.id &&
    (!a.expiresAt || new Date(a.expiresAt) > now)
  );
  return res.json({ ...item, unlocked });
});

// GET /api/content/:id/stream  (also accepts ?token= for <video> elements)
router.get('/:id/stream', (req, res, next) => {
  if (req.query.token && !req.headers.authorization)
    req.headers.authorization = `Bearer ${req.query.token}`;
  next();
}, auth, (req, res) => {
  const data = db.read();
  const item = data.content.find(c => c.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });

  const now = new Date();
  const allowed = req.user.role === 'admin' || !!data.access.find(a =>
    a.userId === req.user.id && a.contentId === item.id &&
    (!a.expiresAt || new Date(a.expiresAt) > now)
  );
  if (!allowed) return res.status(403).json({ error: 'Content locked. Enter your unlock code first.' });

  const subDir   = item.type === 'video' ? 'videos' : 'pdfs';
  const filePath = path.join(UPLOADS, subDir, item.filename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File missing on server' });

  const stat     = fs.statSync(filePath);
  const fileSize = stat.size;

  if (item.type === 'video') {
    const range = req.headers.range;
    if (range) {
      const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
      const start = parseInt(startStr, 10);
      const end   = endStr ? parseInt(endStr, 10) : Math.min(start + 1024 * 1024, fileSize - 1);
      res.writeHead(206, {
        'Content-Range':  `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges':  'bytes',
        'Content-Length': end - start + 1,
        'Content-Type':   item.mimetype,
        'Cache-Control':  'no-store'
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type':   item.mimetype,
        'Accept-Ranges':  'bytes',
        'Cache-Control':  'no-store'
      });
      fs.createReadStream(filePath).pipe(res);
    }
  } else {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', fileSize);
    res.setHeader('Cache-Control', 'no-store');
    fs.createReadStream(filePath).pipe(res);
  }
});

// POST /api/content/:id/progress
router.post('/:id/progress', auth, (req, res) => {
  const { position } = req.body;
  db.update(data => {
    const i = data.progress.findIndex(p => p.userId === req.user.id && p.contentId === req.params.id);
    const entry = { userId: req.user.id, contentId: req.params.id, position, updatedAt: new Date().toISOString() };
    if (i >= 0) data.progress[i] = entry; else data.progress.push(entry);
  });
  return res.json({ saved: true });
});

// GET /api/content/:id/progress
router.get('/:id/progress', auth, (req, res) => {
  const data  = db.read();
  const entry = data.progress.find(p => p.userId === req.user.id && p.contentId === req.params.id);
  return res.json({ position: entry ? entry.position : 0 });
});

// DELETE /api/content/:id
router.delete('/:id', adminAuth, (req, res) => {
  const data = db.read();
  const item = data.content.find(c => c.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });

  // Delete file from disk
  const subDir   = item.type === 'video' ? 'videos' : 'pdfs';
  const filePath = path.join(UPLOADS, subDir, item.filename);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

  db.update(data => {
    data.content  = data.content.filter(c => c.id !== req.params.id);
    data.codes    = data.codes.filter(c => c.contentId !== req.params.id);
    data.access   = data.access.filter(a => a.contentId !== req.params.id);
    data.progress = data.progress.filter(p => p.contentId !== req.params.id);
  });
  return res.json({ message: 'Deleted' });
});

module.exports = router;
