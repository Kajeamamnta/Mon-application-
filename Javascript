// ============================================================
// 🌍 LE BA BEMBE - BACKEND CORRIGÉ POUR GITHUB + RENDER
// ============================================================
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);

// ✅ CORS Socket.IO configuré pour Render
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// ============================================================
// CONFIGURATION
// ============================================================
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const PUBLIC_DIR = path.join(__dirname, 'public');

[DATA_DIR, UPLOAD_DIR, path.join(UPLOAD_DIR, 'images'), 
 path.join(UPLOAD_DIR, 'videos'), path.join(UPLOAD_DIR, 'documents'), PUBLIC_DIR]
  .forEach(dir => { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); });

const SECRET_FILE = path.join(DATA_DIR, 'secret.key');
if (!process.env.JWT_SECRET && !fs.existsSync(SECRET_FILE)) {
  fs.writeFileSync(SECRET_FILE, crypto.randomBytes(48).toString('hex'));
}
const JWT_SECRET = process.env.JWT_SECRET || fs.readFileSync(SECRET_FILE, 'utf8').trim();

const publicUser = u => ({ ...u, password: undefined });
const pick = (obj, keys) => Object.fromEntries(
  keys.filter(k => typeof obj?.[k] === 'string').map(k => [k, obj[k]])
);

// ============================================================
// MIDDLEWARES
// ============================================================
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(PUBLIC_DIR));

// ============================================================
// BASE DE DONNÉES
// ============================================================
const db = {
  users: [], posts: [], messages: [], genealogy: [], media: [],
  settings: { 
    siteName: 'Le Ba Bembe', contactEmail: 'contact@babembe.com', 
    language: 'fr', registrationsOpen: true 
  }
};

function loadDB() {
  const dbFile = path.join(DATA_DIR, 'database.json');
  if (fs.existsSync(dbFile)) {
    Object.assign(db, JSON.parse(fs.readFileSync(dbFile, 'utf8')));
    console.log('📂 Base chargée :', db.users.length, 'utilisateurs');
  } else {
    // ✅ COMPTES PAR DÉFAUT AVEC VOS IDENTIFIANTS EXACTS
    db.users = [
      {
        id: 'super-1',
        firstName: 'Administrateur', lastName: 'Principal',
        email: 'adminprincipal@babembe.com',
        password: bcrypt.hashSync('Motema01', 10),
        phone: '+243000000000', village: 'Lubumbashi',
        clan: 'Ba Bembe', location: 'Lubumbashi',
        role: 'super-admin', isActive: true, createdAt: new Date()
      },
      {
        id: 'admin-1',
        firstName: 'Jean', lastName: 'Mulonda',
        email: 'admin@babembe.com',
        password: bcrypt.hashSync('admin123', 10),
        phone: '+243000000001', village: 'Lubumbashi',
        clan: 'Mulonda', role: 'admin', isActive: true, createdAt: new Date()
      },
      {
        id: 'admin-2',
        firstName: 'Marie', lastName: 'Kashala',
        email: 'admin2@babembe.com',
        password: bcrypt.hashSync('admin123', 10),
        phone: '+243000000002', village: 'Kalemie',
        clan: 'Kashala', role: 'admin', isActive: true, createdAt: new Date()
      }
    ];
    db.posts = [
      { id: '1', title: 'Cérémonie traditionnelle ce weekend', 
        content: 'Les anciens organisent une cérémonie de rappel des ancêtres.', 
        category: 'culture', author: 'Jean Mulonda', type: 'ai-generated', createdAt: new Date() },
      { id: '2', title: 'Rencontre de la diaspora à Paris 2027', 
        content: 'Save the date ! Mars 2027.', 
        category: 'événement', author: 'Marie Kashala', type: 'ai-generated', createdAt: new Date() }
    ];
    saveDB();
    console.log('\n✅ Base initialisée !');
    console.log('👑 Super-Admin : adminprincipal@babembe.com / Motema01');
    console.log('⚙️  Admin 1    : admin@babembe.com / admin123');
    console.log('⚙️  Admin 2    : admin2@babembe.com / admin123\n');
  }
}

function saveDB() {
  fs.writeFileSync(path.join(DATA_DIR, 'database.json'), JSON.stringify(db, null, 2));
}

loadDB();

// ============================================================
// AUTHENTIFICATION
// ============================================================
const authenticate = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ success: false, message: 'Non authentifié' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = db.users.find(u => u.id === decoded.id);
    if (!req.user || !req.user.isActive) 
      return res.status(401).json({ success: false, message: 'Utilisateur non trouvé' });
    next();
  } catch (e) { res.status(401).json({ success: false, message: 'Token invalide' }); }
};

const requireAdmin = (req, res, next) => {
  if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'super-admin'))
    return res.status(403).json({ success: false, message: 'Accès admin requis' });
  next();
};

const requireSuperAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'super-admin')
    return res.status(403).json({ success: false, message: 'Accès Super-Admin requis' });
  next();
};

// ============================================================
// ROUTES API
// ============================================================
app.get('/api/health', (req, res) => 
  res.json({ status: 'ok', users: db.users.length, posts: db.posts.length }));

app.post('/api/auth/register', (req, res) => {
  if (!db.settings.registrationsOpen) 
    return res.status(403).json({ success: false, message: 'Inscriptions fermées' });
  const f = pick(req.body, ['firstName', 'lastName', 'email', 'password', 'phone', 'village', 'clan', 'location']);
  const email = (f.email || '').trim().toLowerCase();
  if (!f.firstName || !email || !f.password || f.password.length < 6)
    return res.status(400).json({ success: false, message: 'Champs requis manquants' });
  if (db.users.find(u => u.email === email))
    return res.status(400).json({ success: false, message: 'Email déjà utilisé' });
  const newUser = {
    id: crypto.randomUUID(),
    firstName: f.firstName, lastName: f.lastName || '', email,
    password: bcrypt.hashSync(f.password, 10),
    phone: f.phone || '', village: f.village || '', clan: f.clan || '',
    location: f.location || '', role: 'member', isActive: true, createdAt: new Date()
  };
  db.users.push(newUser); saveDB();
  const token = jwt.sign({ id: newUser.id }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ success: true, token, user: publicUser(newUser) });
});

app.post('/api/auth/login', (req, res) => {
  const f = pick(req.body, ['email', 'password']);
  const email = (f.email || '').trim().toLowerCase();
  console.log('🔐 Connexion:', email);
  const user = db.users.find(u => u.email === email);
  if (!user || !bcrypt.compareSync(f.password || '', user.password))
    return res.status(401).json({ success: false, message: 'Email ou mot de passe incorrect' });
  if (!user.isActive) 
    return res.status(403).json({ success: false, message: 'Compte désactivé' });
  const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
  console.log('✅ Connecté:', user.email, user.role);
  res.json({ success: true, token, user: publicUser(user) });
});

app.get('/api/auth/me', authenticate, (req, res) => 
  res.json({ success: true, user: publicUser(req.user) }));

app.get('/api/users', authenticate, (req, res) => 
  res.json({ success: true, users: db.users.map(u => publicUser(u)) }));

app.put('/api/users/:id', authenticate, (req, res) => {
  const user = db.users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ success: false, message: 'Utilisateur non trouvé' });
  if (req.user.id !== user.id && req.user.role !== 'admin' && req.user.role !== 'super-admin')
    return res.status(403).json({ success: false, message: 'Non autorisé' });
  Object.assign(user, pick(req.body, ['firstName', 'lastName', 'phone', 'village', 'clan', 'location']));
  if (req.user.role === 'admin' || req.user.role === 'super-admin') {
    if (['admin', 'member', 'super-admin'].includes(req.body.role)) user.role = req.body.role;
    if (typeof req.body.isActive === 'boolean') user.isActive = req.body.isActive;
  }
  saveDB();
  res.json({ success: true, user: publicUser(user) });
});

app.delete('/api/users/:id', authenticate, requireSuperAdmin, (req, res) => {
  db.users = db.users.filter(u => u.id !== req.params.id);
  saveDB();
  res.json({ success: true, message: 'Utilisateur supprimé' });
});

app.get('/api/posts', (req, res) => {
  const { category, type } = req.query;
  let posts = db.posts;
  if (category) posts = posts.filter(p => p.category === category);
  if (type) posts = posts.filter(p => p.type === type);
  res.json({ success: true, posts: posts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)) });
});

app.post('/api/posts', authenticate, (req, res) => {
  const post = { 
    ...pick(req.body, ['title', 'content', 'category']), 
    id: crypto.randomUUID(), type: 'member',
    author: req.user.firstName + ' ' + req.user.lastName, createdAt: new Date() 
  };
  db.posts.push(post); saveDB();
  res.json({ success: true, post });
});

app.delete('/api/posts/:id', authenticate, requireAdmin, (req, res) => {
  db.posts = db.posts.filter(p => p.id !== req.params.id);
  saveDB();
  res.json({ success: true, message: 'Post supprimé' });
});

app.get('/api/genealogy', authenticate, (req, res) => 
  res.json({ success: true, families: db.genealogy }));

app.post('/api/genealogy', authenticate, (req, res) => {
  const family = { ...req.body, id: crypto.randomUUID(), createdBy: req.user.id, createdAt: new Date() };
  db.genealogy.push(family); saveDB();
  res.json({ success: true, family });
});

const ALLOWED = { 
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 
  'image/gif': '.gif', 'video/mp4': '.mp4', 'application/pdf': '.pdf' 
};
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const type = file.mimetype.startsWith('image/') ? 'images' 
               : file.mimetype.startsWith('video/') ? 'videos' : 'documents';
    cb(null, path.join(UPLOAD_DIR, type));
  },
  filename: (req, file, cb) => cb(null, crypto.randomUUID() + (ALLOWED[file.mimetype] || '.bin'))
});
const upload = multer({ 
  storage, limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Object.hasOwn(ALLOWED, file.mimetype)) 
});

app.post('/api/media/upload', authenticate, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'Aucun fichier' });
  const media = {
    id: Date.now().toString(), filename: req.file.filename,
    originalName: req.file.originalname,
    url: '/uploads/' + (req.file.mimetype.startsWith('image/') ? 'images' 
        : req.file.mimetype.startsWith('video/') ? 'videos' : 'documents') + '/' + req.file.filename,
    type: req.file.mimetype, size: req.file.size,
    uploadedBy: req.user.id, createdAt: new Date()
  };
  db.media.push(media); saveDB();
  res.json({ success: true, media });
});

app.get('/api/media', authenticate, (req, res) => 
  res.json({ success: true, media: db.media }));

app.get('/api/settings', authenticate, requireAdmin, (req, res) => 
  res.json({ success: true, settings: db.settings }));

app.put('/api/settings', authenticate, requireAdmin, (req, res) => {
  Object.assign(db.settings, req.body); saveDB();
  res.json({ success: true, settings: db.settings });
});

app.post('/api/ai/generate-news', authenticate, requireAdmin, (req, res) => {
  const topics = ['Culture', 'Famille', 'Événement', 'Histoire', 'Solidarité'];
  const newPost = {
    id: Date.now().toString(),
    title: `Actualité IA - ${topics[Math.floor(Math.random() * topics.length)]}`,
    content: 'Sélectionnée automatiquement par notre système IA.',
    category: 'culture', author: '🤖 Assistant IA',
    type: 'ai-generated', createdAt: new Date()
  };
  db.posts.unshift(newPost); saveDB();
  res.json({ success: true, post: newPost });
});

// ============================================================
// SOCKET.IO - CHAT TEMPS RÉEL
// ============================================================
const onlineUsers = new Map();
io.use((socket, next) => {
  try {
    const { id } = jwt.verify(socket.handshake.auth?.token, JWT_SECRET);
    socket.user = db.users.find(u => u.id === id && u.isActive);
    next(socket.user ? undefined : new Error('Non autorisé'));
  } catch (e) { next(new Error('Non autorisé')); }
});

io.on('connection', (socket) => {
  console.log('💬 Connecté:', socket.user.email);
  onlineUsers.set(socket.user.id, socket.id);
  io.emit('users-online', Array.from(onlineUsers.keys()));
  socket.emit('history', db.messages.slice(-50));
  
  socket.on('send-message', (data) => {
    const text = typeof data?.text === 'string' ? data.text.trim().slice(0, 1000) : '';
    if (!text) return;
    const message = {
      id: crypto.randomUUID(), userId: socket.user.id,
      author: `${socket.user.firstName} ${socket.user.lastName}`.trim(),
      text, timestamp: new Date()
    };
    db.messages.push(message);
    if (db.messages.length > 1000) db.messages = db.messages.slice(-1000);
    saveDB();
    io.emit('new-message', message);
  });
  
  socket.on('disconnect', () => {
    for (let [userId, sockId] of onlineUsers) {
      if (sockId === socket.id) { onlineUsers.delete(userId); break; }
    }
    io.emit('users-online', Array.from(onlineUsers.keys()));
    console.log('❌ Déconnecté:', socket.user.email);
  });
});

// ✅ CORRECTION : index.html (avec le "l")
app.get('/', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

server.listen(PORT, () => {
  console.log('\n╔══════════════════════════════════════════╗');
  console.log('║   🌍 LE BA BEMBE - SERVEUR DÉMARRÉ      ║');
  console.log(`║   📡 Port: ${PORT}                        ║`);
  console.log(`║   🔗 URL: http://localhost:${PORT}        ║`);
  console.log(`║   📊 API: http://localhost:${PORT}/api    ║`);
  console.log('║   💬 Socket.IO: Actif                    ║');
  console.log(`║   👥 Utilisateurs: ${db.users.length}              ║`);
  console.log(`║   📰 Posts: ${db.posts.length}                    ║`);
  console.log('╚══════════════════════════════════════════╝\n');
});
