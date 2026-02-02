const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { pool } = require("../db");
const { JWT_SECRET } = require("../config");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();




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


// --- CRUD DE EVENTOS (ADMIN) ---

// Crear evento
router.post("/eventos", requireAuth, async (req, res, next) => {
  try {
    const { titulo, lugar, tematica, horario, sitiosDisponibles, material, orador, imagen_url } = req.body;
    const [result] = await pool.execute(
      `INSERT INTO eventos (titulo, lugar, tematica, horario, sitiosDisponibles, material, orador, imagen_url) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [titulo, lugar, tematica, horario, sitiosDisponibles, material, orador, imagen_url]
    );
    res.status(201).json({ id: result.insertId, message: "Evento creado" });
  } catch (e) { next(e); }
});

// Cancelar evento (Admin)
router.patch("/eventos/:id/cancelar", requireAuth, async (req, res, next) => {
  try {
    await pool.execute('UPDATE eventos SET estado = "cancelado" WHERE id = ?', [req.params.id]);
    res.json({ message: "Evento cancelado exitosamente" });
  } catch (e) { next(e); }
});

// --- INSCRIPCIONES (PÚBLICO) ---


// Inscribirse (Sin sesión)
router.post("/eventos/:id/inscribir", async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const { nombre, email } = req.body;
    const eventoId = req.params.id;

    await connection.beginTransaction();

    // Bloquear fila para evitar sobrecupo
    const [ev] = await connection.execute('SELECT sitiosDisponibles, estado FROM eventos WHERE id = ? FOR UPDATE', [eventoId]);

    if (!ev.length || ev[0].estado !== 'activo') throw new Error("Evento no disponible");
    if (ev[0].sitiosDisponibles <= 0) throw new Error("No hay cupos");

    await connection.execute(
      'INSERT INTO inscripciones (evento_id, nombre_usuario, email_usuario) VALUES (?, ?, ?)',
      [eventoId, nombre, email]
    );

    await connection.execute('UPDATE eventos SET sitiosDisponibles = sitiosDisponibles - 1 WHERE id = ?', [eventoId]);

    await connection.commit();
    res.json({ message: "Inscripción exitosa" });
  } catch (e) {
    await connection.rollback();
    res.status(400).json({ message: e.message });
  } finally {
    connection.release();
  }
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


module.exports = router;
