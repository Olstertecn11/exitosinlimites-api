const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { pool } = require("../db");
const { JWT_SECRET } = require("../config");
const { requireAuth } = require("../middleware/auth");
const multer = require("multer");

const router = express.Router();

const storage = multer.memoryStorage();
const upload = multer({ storage });






// Login admin
router.post("/auth/login", async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ message: "email y password requeridos" });

    const [rows] = await pool.execute(
      `SELECT id_user, email, password_hash, is_active
       FROM users
       WHERE email = ?
       LIMIT 1`,
      [email]
    );

    if (!rows.length) return res.status(401).json({ message: "Credenciales inválidas" });
    const u = rows[0];
    if (Number(u.is_active) !== 1) return res.status(403).json({ message: "Usuario inactivo" });

    const ok = await bcrypt.compare(password, u.password_hash);
    if (!ok) return res.status(401).json({ message: "Credenciales inválidas" });

    const token = jwt.sign({ id_user: u.id_user, email: u.email }, JWT_SECRET, { expiresIn: "8h" });
    res.json({ token });
  } catch (e) { next(e); }
});





// Cancelar Inscripción (Regla de las 24 horas)
router.delete("/inscripciones/:id", async (req, res, next) => {
  try {
    const [ins] = await pool.execute(
      `SELECT i.*, e.horario 
       FROM inscripciones i 
       JOIN eventos e ON i.evento_id = e.id 
       WHERE i.id = ?`, [req.params.id]
    );

    if (!ins.length) return res.status(404).json({ message: "Inscripción no encontrada" });

    const fechaEvento = new Date(ins[0].horario);
    const ahora = new Date();
    const diferenciaHoras = (fechaEvento - ahora) / (1000 * 60 * 60);

    if (diferenciaHoras < 24) {
      return res.status(400).json({
        message: "No puedes cancelar, faltan menos de 24 horas para el evento."
      });
    }

    // Devolver el cupo al cancelar
    await pool.execute('UPDATE eventos SET sitiosDisponibles = sitiosDisponibles + 1 WHERE id = ?', [ins[0].evento_id]);
    await pool.execute('DELETE FROM inscripciones WHERE id = ?', [req.params.id]);

    res.json({ message: "Inscripción cancelada y cupo liberado" });
  } catch (e) { next(e); }
});

// Obtener participantes de un evento específico
router.get("/eventos/:id/participantes", async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id_event_registration, user_fullname, user_email, user_phone, created_at 
       FROM event_registration 
       WHERE id_event_fk = ? 
       ORDER BY created_at DESC`,
      [req.params.id]
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ message: "Error al obtener participantes" });
  }
});

// Crear un nuevo evento (Ajustado a tus nombres de columna)
router.post("/eventos", async (req, res) => {
  try {
    const { title, location, tematic, schedule, sites_availables, material, speaker, url_image } = req.body;
    await pool.execute(
      `INSERT INTO event (title, location, tematic, schedule, sites_availables, material, speaker, url_image, status) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'activo')`,
      [title, location, tematic, schedule, sites_availables, material, speaker, url_image]
    );
    res.json({ message: "Evento creado con éxito" });
  } catch (e) {
    console.error(e);
    res.status(400).json({ message: "Error al crear evento" });
  }
});

// Cancelar evento
router.patch("/eventos/:id/cancelar", async (req, res) => {
  try {
    // check before if have registrations
    if (pool.execute('SELECT COUNT(*) AS count FROM event_registration WHERE id_event_fk = ?', [req.params.id])[0][0].count > 0) {
      return res.status(400).json({ message: "No se puede cancelar el evento con inscripciones" });
    }
    await pool.execute('UPDATE event SET estado = "cancelado" WHERE id_event = ?', [req.params.id]);
    res.json({ message: "Evento cancelado" });
  } catch (e) {
    res.status(400).json({ message: "No se pudo cancelar" });
  }
});



// Libros
router.post("/books", requireAuth, upload.single("image"), async (req, res) => {
  const { name, description, category, price } = req.body;

  // Convertimos el Buffer a un string Base64 con el prefijo de imagen
  const base64Image = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;

  await pool.execute(
    "INSERT INTO book (name, description, category, price, image) VALUES (?, ?, ?, ?, ?)",
    [name, description, category, price, base64Image]
  );
  res.json({ message: "Guardado como Base64" });
});


// --- UPDATE: Editar libro ---
router.put("/books/:id", requireAuth, upload.single("image"), async (req, res, next) => {
  try {
    const { name, description, category, price } = req.body;
    const { id } = req.params;

    if (req.file) {
      // Si sube una nueva imagen
      await pool.execute(
        "UPDATE book SET name=?, description=?, category=?, price=?, image=? WHERE id_book=?",
        [name, description, category, price, req.file.buffer, id]
      );
    } else {
      // Si solo actualiza datos de texto
      await pool.execute(
        "UPDATE book SET name=?, description=?, category=?, price=? WHERE id_book=?",
        [name, description, category, price, id]
      );
    }
    res.json({ message: "Libro actualizado" });
  } catch (e) { next(e); }
});

// --- DELETE: Eliminar libro ---
router.delete("/books/:id", requireAuth, async (req, res, next) => {
  try {
    await pool.execute("DELETE FROM book WHERE id_book = ?", [req.params.id]);
    res.json({ message: "Libro eliminado" });
  } catch (e) { next(e); }
});





module.exports = router;
