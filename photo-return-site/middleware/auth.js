// middleware/auth.js
const { get, run } = require('../db');

// 生成唯一分享码
async function generateShareCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let code;
  let exists = true;
  while (exists) {
    code = '';
    for (let i = 0; i < 8; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    const existing = await get('SELECT id FROM albums WHERE share_code = ?', [code]);
    exists = !!existing;
  }
  return code;
}

// 管理员认证中间件
function isAuthenticated(req, res, next) {
  if (req.session.user) {
    next();
  } else {
    res.redirect('/admin/login');
  }
}

module.exports = { generateShareCode, isAuthenticated };