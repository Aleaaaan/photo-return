// routes/api.js
const express = require('express');
const path = require('path');
const fs = require('fs');
const { get } = require('../db');

const router = express.Router();

// 下载原图（需要分享码验证）
router.get('/download/:photoId', async (req, res) => {
  const photoId = req.params.photoId;
  const shareCode = req.query.code;
  
  if (!shareCode) {
    return res.status(403).send('缺少分享码验证');
  }
  
  try {
    // 查询照片并验证所属相册的分享码
    const photo = await get(`
      SELECT p.*, a.share_code 
      FROM photos p 
      JOIN albums a ON p.album_id = a.id 
      WHERE p.id = ?
    `, [photoId]);
    
    if (!photo || photo.share_code !== shareCode) {
      return res.status(403).send('无效的访问权限');
    }
    
    // 检查原图文件是否存在
    if (!fs.existsSync(photo.storage_path)) {
      return res.status(404).send('图片文件已丢失');
    }
    
    // 设置下载头
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(photo.original_name)}"`);
    res.setHeader('Content-Type', 'image/jpeg');
    const fileStream = fs.createReadStream(photo.storage_path);
    fileStream.pipe(res);
  } catch (err) {
    console.error(err);
    res.status(500).send('下载失败');
  }
});

module.exports = router;