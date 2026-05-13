// routes/admin.js
const express = require('express');
const bcrypt = require('bcrypt');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const { run, get, all } = require('../db');
const { generateShareCode, isAuthenticated } = require('../middleware/auth');
const { uploadPhotos } = require('../middleware/upload');

const router = express.Router();

// 注册页面
router.get('/admin/register', (req, res) => {
  if (req.session.user) return res.redirect('/admin/dashboard');
  res.render('admin/register', { error: null });
});

// 注册处理
router.post('/admin/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.render('admin/register', { error: '用户名和密码不能为空' });
  }
  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    await run('INSERT INTO users (username, password_hash) VALUES (?, ?)', [username, hashedPassword]);
    res.redirect('/admin/login');
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      res.render('admin/register', { error: '用户名已存在' });
    } else {
      res.render('admin/register', { error: '注册失败，请重试' });
    }
  }
});

// 登录页面
router.get('/admin/login', (req, res) => {
  if (req.session.user) return res.redirect('/admin/dashboard');
  res.render('admin/login', { error: null });
});

// 登录处理
router.post('/admin/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const user = await get('SELECT * FROM users WHERE username = ?', [username]);
    if (user && await bcrypt.compare(password, user.password_hash)) {
      req.session.user = { id: user.id, username: user.username };
      res.redirect('/admin/dashboard');
    } else {
      res.render('admin/login', { error: '用户名或密码错误' });
    }
  } catch (err) {
    res.render('admin/login', { error: '登录失败' });
  }
});

// 登出
router.get('/admin/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

// 管理员后台首页（相册列表）
router.get('/admin/dashboard', isAuthenticated, async (req, res) => {
  try {
    const albums = await all('SELECT * FROM albums WHERE user_id = ? ORDER BY created_at DESC', [req.session.user.id]);
    res.render('admin/dashboard', { albums, user: req.session.user });
  } catch (err) {
    res.status(500).send('服务器错误');
  }
});

// 创建相册
router.post('/admin/albums', isAuthenticated, async (req, res) => {
  const { title, customCode } = req.body;
  if (!title) {
    return res.redirect('/admin/dashboard?error=相册标题不能为空');
  }
  let shareCode = customCode?.trim();
  if (shareCode) {
    // 验证自定义分享码格式
    if (!/^[a-zA-Z0-9]{4,16}$/.test(shareCode)) {
      return res.redirect('/admin/dashboard?error=分享码必须为4-16位字母或数字');
    }
    // 检查唯一性
    const existing = await get('SELECT id FROM albums WHERE share_code = ?', [shareCode]);
    if (existing) {
      return res.redirect('/admin/dashboard?error=分享码已被使用');
    }
  } else {
    shareCode = await generateShareCode();
  }
  
  try {
    await run('INSERT INTO albums (user_id, share_code, title) VALUES (?, ?, ?)', 
      [req.session.user.id, shareCode, title]);
    res.redirect('/admin/dashboard');
  } catch (err) {
    res.redirect('/admin/dashboard?error=创建失败');
  }
});

// 删除相册
router.post('/admin/albums/:albumId/delete', isAuthenticated, async (req, res) => {
  const albumId = req.params.albumId;
  // 验证权限并获取相册信息
  const album = await get('SELECT * FROM albums WHERE id = ? AND user_id = ?', [albumId, req.session.user.id]);
  if (!album) return res.status(404).send('相册不存在或无权限');
  
  // 删除相册下的所有照片文件
  const photos = await all('SELECT storage_path, thumb_path FROM photos WHERE album_id = ?', [albumId]);
  for (const photo of photos) {
    if (fs.existsSync(photo.storage_path)) fs.unlinkSync(photo.storage_path);
    if (fs.existsSync(photo.thumb_path)) fs.unlinkSync(photo.thumb_path);
  }
  // 删除相册（级联删除照片记录）
  await run('DELETE FROM albums WHERE id = ?', [albumId]);
  res.redirect('/admin/dashboard');
});

// 相册详情页（管理照片）
router.get('/admin/albums/:albumId', isAuthenticated, async (req, res) => {
  const albumId = req.params.albumId;
  const album = await get('SELECT * FROM albums WHERE id = ? AND user_id = ?', [albumId, req.session.user.id]);
  if (!album) return res.status(404).send('相册不存在');
  
  const photos = await all('SELECT * FROM photos WHERE album_id = ? ORDER BY uploaded_at DESC', [albumId]);
  const shareLink = `${req.protocol}://${req.get('host')}/gallery/${album.share_code}`;
  res.render('admin/album', { album, photos, shareLink, user: req.session.user });
});

// 上传照片
router.post('/admin/albums/:albumId/photos', isAuthenticated, uploadPhotos.array('photos', 30), async (req, res) => {
  const albumId = req.params.albumId;
  // 验证相册所有权
  const album = await get('SELECT id FROM albums WHERE id = ? AND user_id = ?', [albumId, req.session.user.id]);
  if (!album) return res.status(403).send('无权限');
  
  const files = req.files;
  if (!files || files.length === 0) {
    return res.redirect(`/admin/albums/${albumId}?error=请选择图片`);
  }
  
  // 创建相册专属目录
  const albumDir = path.join(__dirname, '../uploads/album_' + albumId);
  const originDir = path.join(albumDir, 'origin');
  const thumbDir = path.join(albumDir, 'thumb');
  if (!fs.existsSync(originDir)) fs.mkdirSync(originDir, { recursive: true });
  if (!fs.existsSync(thumbDir)) fs.mkdirSync(thumbDir, { recursive: true });
  
  for (const file of files) {
    const ext = path.extname(file.originalname);
    const fileName = Date.now() + '-' + Math.round(Math.random() * 1e9) + ext;
    const originPath = path.join(originDir, fileName);
    const thumbPath = path.join(thumbDir, fileName);
    
    // 移动原图
    fs.renameSync(file.path, originPath);
    // 生成缩略图 (宽度600，保持比例)
    await sharp(originPath).resize(600, null, { withoutEnlargement: true }).toFile(thumbPath);
    
    await run(
      'INSERT INTO photos (album_id, original_name, storage_path, thumb_path, file_size) VALUES (?, ?, ?, ?, ?)',
      [albumId, file.originalname, originPath, thumbPath, file.size]
    );
  }
  res.redirect(`/admin/albums/${albumId}`);
});

// 删除照片
router.post('/admin/photos/:photoId/delete', isAuthenticated, async (req, res) => {
  const photoId = req.params.photoId;
  const photo = await get('SELECT p.*, a.user_id FROM photos p JOIN albums a ON p.album_id = a.id WHERE p.id = ?', [photoId]);
  if (!photo || photo.user_id !== req.session.user.id) {
    return res.status(403).send('无权限');
  }
  // 删除文件
  if (fs.existsSync(photo.storage_path)) fs.unlinkSync(photo.storage_path);
  if (fs.existsSync(photo.thumb_path)) fs.unlinkSync(photo.thumb_path);
  await run('DELETE FROM photos WHERE id = ?', [photoId]);
  res.redirect('back');
});

module.exports = router;