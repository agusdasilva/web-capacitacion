const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const BLOQUEO_MINUTOS = 5;
const MAX_INTENTOS = 10;

function createAuthRouter({findUserByEmail, jwtSecret}) {
  const router = express.Router();
  const intentosFallidos = new Map();
  const hashFicticio = bcrypt.hashSync('cuenta-no-disponible-para-login', 10);

  router.post('/login', async (req, res) => {
    const {email, password} = req.body || {};
    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      return res.status(400).json({mensaje: 'Email y contraseña obligatorios'});
    }

    const ahora = Date.now();
    const bloqueadoHasta = intentosFallidos.get(email)?.bloqueadoHasta || 0;
    if (bloqueadoHasta > ahora) {
      const espera = Math.ceil((bloqueadoHasta - ahora) / 1000);
      return res.status(429).json({mensaje: `Demasiados intentos fallidos. Esperá ${espera} segundos para volver a intentar.`});
    }

    try {
      const user = await findUserByEmail(email);
      // Comparar también cuando la cuenta no está disponible.
      const passwordCorrecta = await bcrypt.compare(password, user?.activo ? user.password : hashFicticio);
      if (!user?.activo || !passwordCorrecta) {
        const intentos = intentosFallidos.get(email) || {cantidad: 0, bloqueadoHasta: 0};
        intentos.cantidad++;
        intentosFallidos.set(email, intentos);
        if (intentos.cantidad >= MAX_INTENTOS) {
          intentos.bloqueadoHasta = ahora + BLOQUEO_MINUTOS * 60 * 1000;
          intentos.cantidad = 0;
          return res.status(429).json({mensaje: `Demasiados intentos fallidos. Esperá ${BLOQUEO_MINUTOS} minutos para volver a intentar.`});
        }
        return res.status(401).json({mensaje: 'Credenciales inválidas'});
      }

      intentosFallidos.delete(email);
      const usuario = {id: user.id, email: user.email, rol: user.rol, nombre: user.nombre};
      const token = jwt.sign(usuario, jwtSecret, {expiresIn: '2h'});
      return res.json({mensaje: 'Login exitoso', token, usuario});
    } catch (error) {
      return res.status(500).json({mensaje: 'No se pudo verificar la sesión'});
    }
  });

  return router;
}

module.exports = {createAuthRouter};
