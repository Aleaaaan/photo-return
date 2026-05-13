// app.js
const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const { initDb } = require('./db');
const adminRoutes = require('./routes/admin');
const galleryRoutes = require('./routes/gallery');
const apiRoutes = require('./routes/api');

const app = express();
const PORT = process.env.PORT || 3000;

// 确保上传目录存在
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

// 视图引擎设置
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// 中间件
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads'))); // 提供图片访问

// 会话配置
app.use(session({
  secret: 'comic-con-photo-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 } // 24小时
}));

// 挂载路由
app.use('/', adminRoutes);
app.use('/', galleryRoutes);
app.use('/api', apiRoutes);

// 首页
app.get('/', (req, res) => {
  res.render('index', { user: req.session.user });
});

// 初始化数据库并启动服务器
initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`服务器运行在 http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('数据库初始化失败:', err);
  process.exit(1);
});