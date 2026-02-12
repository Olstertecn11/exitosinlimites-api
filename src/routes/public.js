const express = require("express");
const { pool } = require("../db");
const { createGuestOrder, getOrderByCode } = require("../services/orders.service");
const { sendEventRegistrationEmail } = require("../utils/mailer")

const router = express.Router();

// Categorías activas
router.get("/categories", async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id_category, category
       FROM categories
       WHERE is_active = 1
       ORDER BY category`
    );
    res.json(rows);
  } catch (e) { next(e); }
});

// Productos activos (filtros: category_id, q)
router.get("/products", async (req, res, next) => {
  try {
    const { category_id, q } = req.query;

    const params = [];
    let sql = `SELECT id_product, name, description, price, stock, id_category_fk, image_url
               FROM products
               WHERE is_active = 1`;

    if (category_id) {
      sql += ` AND id_category_fk = ?`;
      params.push(Number(category_id));
    }
    if (q) {
      sql += ` AND (name LIKE ? OR description LIKE ?)`;
      params.push(`%${q}%`, `%${q}%`);
    }

    sql += ` ORDER BY name`;

    const [rows] = await pool.execute(sql, params);
    res.json(rows);
  } catch (e) { next(e); }
});

// Crear pedido (guest)
router.post("/orders", async (req, res, next) => {
  try {
    const result = await createGuestOrder(req.body);
    res.status(201).json(result);
  } catch (e) { next(e); }
});

// Consultar pedido por código
router.get("/orders/:code", async (req, res, next) => {
  try {
    const order = await getOrderByCode(req.params.code);
    if (!order) return res.status(404).json({ message: "Pedido no encontrado" });
    res.json(order);
  } catch (e) { next(e); }
});



// POST: Crear producto
router.post("/products", async (req, res, next) => {
  try {
    const data = ProductSchema.parse(req.body);
    const [result] = await pool.execute(
      `INSERT INTO products (name, description, image_url, price, stock, id_category_fk, is_active) 
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [data.name, data.description, data.image_url, data.price, data.stock, data.id_category_fk, data.is_active]
    );
    res.status(201).json({ id: result.insertId, ...data });
  } catch (e) {
    if (e instanceof z.ZodError) return res.status(400).json(e.errors);
    next(e);
  }
});

// PUT: Actualizar producto
router.put("/products/:id", async (req, res, next) => {
  try {
    const data = ProductSchema.parse(req.body);
    await pool.execute(
      `UPDATE products SET name=?, description=?, image_url=?, price=?, stock=?, id_category_fk=?, is_active=? 
       WHERE id_product = ?`,
      [data.name, data.description, data.image_url, data.price, data.stock, data.id_category_fk, data.is_active, req.params.id]
    );
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// DELETE: Eliminación lógica (is_active = 0)
router.delete("/products/:id", async (req, res, next) => {
  try {
    await pool.execute("UPDATE products SET is_active = 0 WHERE id_product = ?", [req.params.id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});


router.get("/eventos", async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM event WHERE status = "activo" AND sites_availables > 0');
    res.json(rows);
  } catch (e) { next(e); }
});


router.post("/eventos/:id/inscribir", async (req, res) => {
  const connection = await pool.getConnection();
  try {
    // 1. Extraer los datos (asegúrate de que coincidan con el frontend)
    const { nombre, email, phone, id_user_fk } = req.body;
    const eventoId = req.params.id;

    await connection.beginTransaction();

    // 2. Validar evento
    const [ev] = await connection.execute(
      'SELECT sites_availables, status, title, schedule, location FROM event WHERE id_event = ? FOR UPDATE',
      [eventoId]
    );

    if (!ev.length) throw new Error("Evento no encontrado");
    if (ev[0].status !== 'activo') throw new Error("El evento no está activo");
    if (ev[0].sites_availables <= 0) throw new Error("No hay cupos disponibles");

    // 3. INSERTAR CON TODOS LOS CAMPOS (Incluyendo phone)
    await connection.execute(
      `INSERT INTO event_registration 
      (id_event_fk, id_user_fk, user_fullname, user_email, user_phone) 
      VALUES (?, ?, ?, ?, ?)`,
      [eventoId, id_user_fk || null, nombre, email, phone || null]
    );

    // 4. Actualizar cupos (Tabla 'event', no 'eventos')
    await connection.execute(
      'UPDATE event SET sites_availables = sites_availables - 1 WHERE id_event = ?',
      [eventoId]
    );

    await connection.commit();

    // 5. Envío de correo (opcional, pero no bloquea)
    // await sendEventRegistrationEmail(...);
    await sendEventRegistrationEmail({
      to: email,
      userName: nombre,
      eventName: ev[0].title,
      eventDate: ev[0].schedule,
      eventLocation: ev[0].location
    });

    res.json({ message: "Inscripción exitosa" });

  } catch (e) {
    await connection.rollback();
    console.error("Error en DB:", e.message);
    res.status(400).json({ message: e.message }); // Este es el 400 que estás viendo
  } finally {
    connection.release();
  }
});



// LIBROS

// --- READ: Obtener todos los libros ---
router.get("/books", async (req, res, next) => {
  try {
    const [rows] = await pool.execute("SELECT id_book, name, description, category, price FROM book");
    res.json(rows);
  } catch (e) { next(e); }
});


router.get("/books/:id/image", async (req, res) => {
  try {
    const [rows] = await pool.execute("SELECT image FROM book WHERE id_book = ?", [req.params.id]);

    if (!rows.length || !rows[0].image) return res.status(404).send("No image");

    const base64Data = rows[0].image; // Esto es el string "data:image/png;base64,..."

    // 1. Extraemos solo la parte de los datos (quitamos el prefijo 'data:image/png;base64,')
    const base64Content = base64Data.split(",")[1];

    // 2. Convertimos el string a un Buffer binario
    const imgBuffer = Buffer.from(base64Content, 'base64');

    // 3. Enviamos como archivo real
    res.setHeader('Content-Type', 'image/png'); // O ajusta según tu formato
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(imgBuffer);

  } catch (e) {
    res.status(500).send("Error");
  }
});



module.exports = router;
