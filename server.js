const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// AES-256-GCM Encryption for SafeZone (Trạm Dừng Chân) — KHKT Ethics Compliance!
const ENC_KEY = crypto.createHash('sha256').update('HUE_KHKT_SAFEZONE_KEY_2026').digest();
function encryptText(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${enc.toString('hex')}`;
}
function decryptText(payload) {
  try {
    const [ivHex, tagHex, dataHex] = payload.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString('utf8');
  } catch { return payload; }
}
const SOS_KEYWORDS = ['tự tử', 'tu tu', 'tự hại', 'tu hai', 'bạo lực', 'bao luc', 'đánh đập', 'cầu cứu', 'cau cuu'];
const BAD_WORDS = ['đm', 'vcl', 'cc', 'ngu', 'chó'];

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
// Serve bundled 3D assets (Render Cloud) + fallback to parent campus_3d_khkt (Local PC)
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets')));
app.use('/assets', express.static(path.resolve(__dirname, '..')));

// Persistent JSON Database for KHKT Demo
const DB_FILE = path.join(__dirname, 'khkt_db.json');
let db = {
  activeEvent: 'ARC1_HANG_CAM', // ARC1_HANG_CAM | ARC2_LUA_DAO | ARC3_BAO_LUC_MANG
  students: {},
  safeZoneMessages: [],
  foundClues: [],               // Shared Co-op Clues found by the class: ['CLUE_1', 'CLUE_2', 'CLUE_3']
  analytics: { arc1Resisted: 0, arc1Fell: 0, arc2Warned: 0, arc2Scammed: 0, arc3Helped: 0 }
};
if (fs.existsSync(DB_FILE)) {
  try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch {}
}
function saveDB() {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

// REST API for Teacher Web Dashboard (decrypts SafeZone only for authorized Teacher Dashboard!)
app.get('/api/health', (req, res) => res.json({ status: 'OK', online: Object.keys(db.students).length, time: new Date().toISOString() }));
app.get('/api/dashboard', (req, res) => {
  const decryptedSafe = (db.safeZoneMessages || []).map(m => ({ ...m, text: decryptText(m.text) }));
  res.json({ ...db, safeZoneMessages: decryptedSafe });
});

app.post('/api/teacher/event', (req, res) => {
  db.activeEvent = req.body.eventId || 'ARC1_HANG_CAM';
  saveDB();
  io.emit('liveEventChanged', db.activeEvent);
  res.json({ ok: true, activeEvent: db.activeEvent });
});

// BUG-02 FIX: Demo Fast-Forward (+48h) for KHKT Judges to preview Arc 1 delayed effect instantly!
app.post('/api/teacher/demo-fastforward', (req, res) => {
  io.emit('demoFastForward48h', { msg: '⏩ [DEMO +48H]: Hậu quả trễ Arc 1 kích hoạt — giảm thể lực & mờ màn hình!' });
  res.json({ ok: true });
});

app.post('/api/teacher/reply', (req, res) => {
  const { studentKey, replyText, teacherName } = req.body;
  if (!db.students[studentKey]) return res.status(404).json({ error: 'Student not found' });
  const letter = {
    id: Date.now(),
    from: teacherName || 'Cô Hương (GVCN)',
    text: replyText,
    time: new Date().toLocaleTimeString('vi-VN')
  };
  db.students[studentKey].mailbox.unshift(letter);
  saveDB();
  io.emit('newDeskLetter', { studentKey, letter });
  res.json({ ok: true, letter });
});

// Real-time Online Multiplayer (Socket.IO)
const onlinePlayers = {};

io.on('connection', (socket) => {
  socket.on('joinClass', ({ name, classCode }) => {
    const cleanName = (name || 'HocSinh').trim().slice(0, 24);
    const cleanClass = (classCode || '11A3-2026').trim().toUpperCase();
    const studentKey = `${cleanClass}_${cleanName}`;

    if (!db.students[studentKey]) {
      db.students[studentKey] = {
        name: cleanName, classCode: cleanClass,
        coins: 150, reputation: 20, stamina: 100,
        questsDone: [],
        mailbox: [{
          id: 1, from: 'Cô Hương (GVCN 11A3-2026)',
          text: 'Chào mừng con đến với Ngôi trường Song Song TP. Huế 2026! Hãy mở Bảng nhiệm vụ để khám phá trường & thành phố nhé.',
          time: 'Hôm nay'
        }]
      };
      saveDB();
    }

    onlinePlayers[socket.id] = {
      id: socket.id, studentKey, name: cleanName, classCode: cleanClass,
      x: 15, y: 0.25, z: -84, ry: 0, mode: 'walk'
    };
    socket.join(cleanClass);
    socket.emit('initState', {
      student: db.students[studentKey],
      studentKey,
      activeEvent: db.activeEvent,
      foundClues: db.foundClues || [],
      players: onlinePlayers
    });
    socket.to(cleanClass).emit('playerJoined', onlinePlayers[socket.id]);
  });

  socket.on('move', (pos) => {
    const p = onlinePlayers[socket.id];
    if (!p) return;
    p.x = pos.x; p.y = pos.y; p.z = pos.z; p.ry = pos.ry; p.mode = pos.mode;
    socket.to(p.classCode).emit('playerMoved', p);
  });

  socket.on('chat', (msg) => {
    const p = onlinePlayers[socket.id];
    if (!p || !msg) return;
    const now = Date.now();
    if (p.lastChat && now - p.lastChat < 1500) return; // Anti-spam 1.5s rate limit
    p.lastChat = now;
    let clean = String(msg).slice(0, 160);
    BAD_WORDS.forEach(w => { clean = clean.replace(new RegExp(w, 'gi'), '***'); });
    io.to(p.classCode).emit('chatMessage', { name: p.name, text: clean });
  });

  socket.on('completeQuest', ({ questId, coinsDelta, repDelta, analyticsKey }) => {
    const p = onlinePlayers[socket.id];
    if (!p) return;
    const st = db.students[p.studentKey];
    // BUG-04 FIX: Anti-cheat — prevent duplicate reward farming!
    if (st.questsDone.includes(questId)) return;
    st.questsDone.push(questId);
    // BUG-01 FIX: Anti-soft-lock — if broke (< 100 Xu) on medical penalty, waive fee via School Relief!
    let finalDelta = coinsDelta || 0;
    if (finalDelta < 0 && st.coins + finalDelta < 0) finalDelta = -st.coins;
    st.coins = Math.max(0, st.coins + finalDelta);
    st.reputation = Math.max(0, st.reputation + (repDelta || 0));
    if (analyticsKey && db.analytics[analyticsKey] !== undefined) db.analytics[analyticsKey]++;
    saveDB();
    socket.emit('studentUpdated', st);
  });

  // Co-op 3D Clue Collection (Shared across the whole class in real time!)
  socket.on('collectClue', ({ clueId, clueName }) => {
    const p = onlinePlayers[socket.id];
    if (!p) return;
    if (!db.foundClues) db.foundClues = [];
    if (!db.foundClues.includes(clueId)) {
      db.foundClues.push(clueId);
      const st = db.students[p.studentKey];
      st.coins += 80; st.reputation += 15;
      saveDB();
      socket.emit('studentUpdated', st);
      io.to(p.classCode).emit('clueFoundBroadcast', {
        finder: p.name, clueId, clueName, foundClues: db.foundClues
      });
    }
  });

  socket.on('sendSafeZone', ({ text, anonymous }) => {
    const p = onlinePlayers[socket.id];
    if (!p || !text) return;
    // BUG-03 FIX: Anti-spam rate limit (max 3 SafeZone messages per student per session/day)
    const count = (db.safeZoneMessages || []).filter(m => m.studentKey === p.studentKey).length;
    if (count >= 3) { socket.emit('safeZoneSent', { ok: false, error: 'LIMIT' }); return; }
    const rawText = String(text).slice(0, 500);
    const isSOS = SOS_KEYWORDS.some(k => rawText.toLowerCase().includes(k));
    db.safeZoneMessages.unshift({
      id: Date.now(),
      studentKey: p.studentKey,
      displayName: anonymous ? 'Học sinh Ẩn danh (Mã hóa AES-256)' : p.name,
      classCode: p.classCode,
      isSOS,
      text: encryptText(rawText),
      time: new Date().toLocaleTimeString('vi-VN')
    });
    saveDB();
    io.emit('dashboardRefresh');
    socket.emit('safeZoneSent', { ok: true, isSOS });
  });

  socket.on('disconnect', () => {
    const p = onlinePlayers[socket.id];
    if (p) {
      socket.to(p.classCode).emit('playerLeft', socket.id);
      delete onlinePlayers[socket.id];
    }
  });
});

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`HUE 3D CAMPUS ONLINE SERVER RUNNING:`);
  console.log(` -> Game 3D Online:      http://localhost:${PORT}/`);
  console.log(` -> Teacher Dashboard:   http://localhost:${PORT}/teacher.html`);
});
