import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pgPool } from '../../../shared/database.js';
import { authenticateRequest } from '../../../shared/auth.js';
import { publishMessage } from '../../../shared/messageQueue.js';
import logger from '../../../shared/logger.js';

const router = express.Router();

// Upload media files
router.post('/upload', authenticateRequest, async (req, res) => {
  const client = await pgPool.connect();
  
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files provided' });
    }
    
    await client.query('BEGIN');
    
    const userId = req.user.userId;
    const uploadedFiles = [];
    
    for (const file of req.files) {
      const mediaId = uuidv4();
      const fileName = `${mediaId}-${file.originalname}`;
      
      // In production, upload to cloud storage (AWS S3, Cloudinary, etc.)
      // For this example, we'll simulate the upload
      const fileUrl = `https://storage.example.com/uploads/${fileName}`;
      const thumbnailUrl = file.mimetype.startsWith('image/') 
        ? `https://storage.example.com/thumbnails/${fileName}` 
        : null;
      
      // Store media metadata
      await client.query(`
        INSERT INTO media (
          id, user_id, original_name, file_name, file_url, thumbnail_url,
          mime_type, file_size, width, height, duration, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
      `, [
        mediaId, userId, file.originalname, fileName, fileUrl, thumbnailUrl,
        file.mimetype, file.size, null, null, null // width, height, duration would be extracted in production
      ]);
      
      uploadedFiles.push({
        id: mediaId,
        originalName: file.originalname,
        fileName,
        fileUrl,
        thumbnailUrl,
        mimeType: file.mimetype,
        fileSize: file.size
      });
    }
    
    await client.query('COMMIT');
    
    // Publish media upload event
    await publishMessage('media.events', 'media.uploaded', {
      userId,
      mediaIds: uploadedFiles.map(f => f.id),
      timestamp: new Date().toISOString()
    });
    
    res.status(201).json({ files: uploadedFiles });
    
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('Media upload failed:', error);
    res.status(500).json({ error: 'Upload failed' });
  } finally {
    client.release();
  }
});

// Get media by ID
router.get('/:id', async (req, res) => {
  try {
    const mediaId = req.params.id;
    
    const result = await pgPool.query(`
      SELECT id, original_name, file_url, thumbnail_url, mime_type, 
             file_size, width, height, duration, created_at
      FROM media WHERE id = $1
    `, [mediaId]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Media not found' });
    }
    
    res.json({ media: result.rows[0] });
    
  } catch (error) {
    logger.error('Get media failed:', error);
    res.status(500).json({ error: 'Failed to fetch media' });
  }
});

// Delete media
router.delete('/:id', authenticateRequest, async (req, res) => {
  try {
    const mediaId = req.params.id;
    const userId = req.user.userId;
    
    const result = await pgPool.query(
      'DELETE FROM media WHERE id = $1 AND user_id = $2 RETURNING id',
      [mediaId, userId]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Media not found or not authorized' });
    }
    
    // In production, also delete from cloud storage
    
    // Publish media deletion event
    await publishMessage('media.events', 'media.deleted', {
      mediaId,
      userId,
      timestamp: new Date().toISOString()
    });
    
    res.json({ message: 'Media deleted successfully' });
    
  } catch (error) {
    logger.error('Delete media failed:', error);
    res.status(500).json({ error: 'Failed to delete media' });
  }
});

export default router;