// routes/gallery.js
const express = require('express');
const { get, all } = require('../db');

const router = express.Router();

// 顾客通过分享码查看相册（首页输入框跳转）
router.post('/guest/lookup', (req, res) => {
  const { shareCode } = req.body;
  if (!shareCode) return res.redirect('/?error=请输入分享码');
  res.redirect(`/gallery/${shareCode}`);
});

// 顾客相册展示页
router.get('/gallery/:shareCode', async (req, res) => {
  const shareCode = req.params.shareCode;
  try {
    const album = await get('SELECT * FROM albums WHERE share_code = ?', [shareCode]);
    if (!album) {
      return res.status(404).render('index', { error: '分享码无效或相册不存在', user: null });
    }
    const photos = await all('SELECT * FROM photos WHERE album_id = ? ORDER BY uploaded_at DESC', [album.id]);
    // 为每张照片生成下载链接（带分享码验证）
    const photosWithUrl = photos.map(photo => ({
      ...photo,
      downloadUrl: `/api/download/${photo.id}?code=${shareCode}`,
      thumbUrl: photo.thumb_path ? `/${photo.thumb_path.replace(/\\/g, '/')}` : null
    }));
    res.render('gallery/show', { album, photos: photosWithUrl });
  } catch (err) {
    res.status(500).send('服务器错误');
  }
});

module.exports = router;