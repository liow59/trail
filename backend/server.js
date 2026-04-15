const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('/var/www/html'));

// Dossiers uploads
const uploadDir = './uploads';
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname);
  }
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

// Base de données SQLite
const db = new sqlite3.Database('./trail.db');

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS inscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    numero TEXT UNIQUE,
    prenom TEXT,
    nom TEXT,
    email TEXT,
    telephone TEXT,
    ddn TEXT,
    sexe TEXT,
    club TEXT,
    course TEXT,
    prix REAL,
    ppe_file TEXT,
    cert_file TEXT,
    date_inscription TEXT DEFAULT CURRENT_TIMESTAMP,
    statut TEXT DEFAULT 'confirmé'
  )`);
});

// Limites par course
const LIMITS = { '7.5': 150, '15': 150, 'enfant': 50 };

// GET — places restantes
app.get('/api/places', (req, res) => {
  db.all(`SELECT course, COUNT(*) as count FROM inscriptions GROUP BY course`, (err, rows) => {
    const result = {};
    Object.keys(LIMITS).forEach(k => result[k] = { max: LIMITS[k], inscrits: 0 });
    if (rows) rows.forEach(r => { if (result[r.course]) result[r.course].inscrits = r.count; });
    res.json(result);
  });
});

// POST — nouvelle inscription
app.post('/api/inscription', upload.fields([
  { name: 'ppe_file', maxCount: 1 },
  { name: 'cert_file', maxCount: 1 }
]), (req, res) => {
  const { prenom, nom, email, telephone, ddn, sexe, club, course, prix } = req.body;

  if (!prenom || !nom || !email || !course) {
    return res.status(400).json({ error: 'Champs obligatoires manquants' });
  }

  // Vérifier places disponibles
  db.get(`SELECT COUNT(*) as count FROM inscriptions WHERE course = ?`, [course], (err, row) => {
    if (row.count >= LIMITS[course]) {
      return res.status(400).json({ error: 'Course complète' });
    }

    const numero = 'TDS-2025-' + Math.floor(10000 + Math.random() * 90000);
    const ppe_file = req.files?.ppe_file?.[0]?.filename || null;
    const cert_file = req.files?.cert_file?.[0]?.filename || null;

    db.run(`INSERT INTO inscriptions 
      (numero, prenom, nom, email, telephone, ddn, sexe, club, course, prix, ppe_file, cert_file)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [numero, prenom, nom, email, telephone, ddn, sexe, club, course, prix, ppe_file, cert_file],
      function(err) {
        if (err) return res.status(500).json({ error: 'Erreur base de données' });
        res.json({ success: true, numero, message: 'Inscription confirmée !' });
      }
    );
  });
});

// GET — liste inscriptions (admin)
app.get('/api/admin/inscriptions', (req, res) => {
  const auth = req.headers.authorization;
  if (auth !== 'Bearer CHANGE_MOI_SECRET') {
    return res.status(401).json({ error: 'Non autorisé' });
  }
  db.all(`SELECT * FROM inscriptions ORDER BY date_inscription DESC`, (err, rows) => {
    res.json(rows || []);
  });
});

app.listen(PORT, () => {
  console.log(`✅ Trail server démarré sur le port ${PORT}`);
});
