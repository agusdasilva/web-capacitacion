const jwt = require('jsonwebtoken');
const db = require('../db');

const verificarToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  const bearer = typeof authHeader === 'string' && /^Bearer (\S+)$/i.exec(authHeader);
  if (!bearer) {
    return res.status(401).json({ mensaje: 'Token no enviado' });
  }

  const token = bearer[1];

  jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }, (err, decoded) => {
    if (err || !decoded || !Number.isSafeInteger(decoded.id) || decoded.id <= 0) {
      return res.status(401).json({ mensaje: 'Token inválido' });
    }

    // Consultar la cuenta vigente revoca el acceso al desactivarla y aplica cambios de rol.
    db.query('SELECT id, nombre, email, rol, activo FROM usuarios WHERE id = ?', [decoded.id], (error, usuarios) => {
      if (error) return res.status(503).json({ mensaje: 'No se pudo verificar la sesión' });
      const usuario = usuarios[0];
      if (!usuario || !usuario.activo) {
        return res.status(401).json({ mensaje: 'Sesión no disponible' });
      }
      req.usuario = usuario;
      next();
    });
  });
};

const soloAdmins = (req, res, next) => {
  if (req.usuario?.rol !== 'admin') {
    return res.status(403).json({ mensaje: 'Acceso solo para administradores' });
  }
  next();
};

module.exports = { verificarToken, soloAdmins };
