// src/utils/fileUpload.js
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const config = require('../config');
const { SecurityUtils } = require('./security');
const logger = require('./logger');

class FileUpload {
  constructor() {
    this.initializeStorage();
    this.initializeUpload();
  }

  initializeStorage() {
    // Ensure upload directories exist
    const directories = [
      'uploads',
      'uploads/avatars',
      'uploads/events',
      'uploads/documents',
      'uploads/materials',
      'uploads/temp'
    ];

    directories.forEach(dir => {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    });

    // Configure storage
    this.storage = multer.diskStorage({
      destination: (req, file, cb) => {
        let folder = 'temp';
        
        if (file.fieldname === 'avatar') {
          folder = 'avatars';
        } else if (file.fieldname === 'eventImage' || file.fieldname === 'bannerImage') {
          folder = 'events';
        } else if (file.fieldname === 'document') {
          folder = 'documents';
        } else if (file.fieldname === 'material') {
          folder = 'materials';
        }

        cb(null, `uploads/${folder}`);
      },
      filename: (req, file, cb) => {
        // Generate unique filename
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const extension = path.extname(file.originalname);
        const filename = file.fieldname + '-' + uniqueSuffix + extension;
        
        cb(null, filename);
      }
    });

    // Memory storage for small files
    this.memoryStorage = multer.memoryStorage();
  }

  initializeUpload() {
    // File filter function
    const fileFilter = (req, file, cb) => {
      const allowedMimeTypes = config.upload.allowedMimeTypes;
      
      if (allowedMimeTypes.includes(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error(`Invalid file type: ${file.mimetype}. Allowed types: ${allowedMimeTypes.join(', ')}`), false);
      }
    };

    // Configure multer instances
    this.upload = multer({
      storage: this.storage,
      fileFilter,
      limits: {
        fileSize: config.upload.maxFileSize,
        files: 10 // Maximum number of files
      }
    });

    this.memoryUpload = multer({
      storage: this.memoryStorage,
      fileFilter,
      limits: {
        fileSize: 5 * 1024 * 1024, // 5MB for memory storage
        files: 1
      }
    });
  }

  // Middleware for different upload types
  single(fieldname) {
    return this.upload.single(fieldname);
  }

  array(fieldname, maxCount) {
    return this.upload.array(fieldname, maxCount);
  }

  fields(fields) {
    return this.upload.fields(fields);
  }

  memorySingle(fieldname) {
    return this.memoryUpload.single(fieldname);
  }

  // File validation methods
  validateImage(file) {
    const imageMimeTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    const maxSize = 10 * 1024 * 1024; // 10MB

    if (!imageMimeTypes.includes(file.mimetype)) {
      throw new Error('Invalid image format. Supported formats: JPEG, PNG, GIF, WebP');
    }

    if (file.size > maxSize) {
      throw new Error('Image size too large. Maximum size: 10MB');
    }

    return true;
  }

  validateDocument(file) {
    const documentMimeTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain'
    ];
    const maxSize = 50 * 1024 * 1024; // 50MB

    if (!documentMimeTypes.includes(file.mimetype)) {
      throw new Error('Invalid document format. Supported formats: PDF, DOC, DOCX, XLS, XLSX, TXT');
    }

    if (file.size > maxSize) {
      throw new Error('Document size too large. Maximum size: 50MB');
    }

    return true;
  }

  validateVideo(file) {
    const videoMimeTypes = [
      'video/mp4',
      'video/mpeg',
      'video/ogg',
      'video/webm',
      'video/quicktime'
    ];
    const maxSize = 500 * 1024 * 1024; // 500MB

    if (!videoMimeTypes.includes(file.mimetype)) {
      throw new Error('Invalid video format. Supported formats: MP4, MPEG, OGG, WebM, MOV');
    }

    if (file.size > maxSize) {
      throw new Error('Video size too large. Maximum size: 500MB');
    }

    return true;
  }

  // File processing methods
  async processImage(file, options = {}) {
    const { width, height, quality } = options;
    
    // In a real implementation, you would use a library like sharp
    // to process the image (resize, compress, etc.)
    
    const processedFile = {
      originalName: file.originalname,
      filename: file.filename,
      path: file.path,
      size: file.size,
      mimetype: file.mimetype,
      dimensions: { width, height }, // Would be extracted from image
      processed: true
    };

    logger.info('Image processed', processedFile);
    return processedFile;
  }

  async generateThumbnail(file, size = { width: 200, height: 200 }) {
    // Generate thumbnail - in real implementation, use sharp or similar
    const thumbnailPath = file.path.replace(/(\.[\w\d_-]+)$/i, '_thumb$1');
    
    // Simulate thumbnail generation
    const thumbnail = {
      originalName: file.originalname,
      filename: path.basename(thumbnailPath),
      path: thumbnailPath,
      size: Math.floor(file.size * 0.1), // Approximate
      mimetype: file.mimetype,
      dimensions: size
    };

    logger.info('Thumbnail generated', thumbnail);
    return thumbnail;
  }

  // Security methods
  scanForMalware(file) {
    // In a real implementation, integrate with virus scanning service
    // For now, just do basic checks
    const dangerousExtensions = ['.exe', '.bat', '.cmd', '.sh', '.php', '.js'];
    const extension = path.extname(file.originalname).toLowerCase();

    if (dangerousExtensions.includes(extension)) {
      throw new Error('Potentially dangerous file type detected');
    }

    // Check for suspicious file signatures
    const suspiciousSignatures = [
      '4D5A', // EXE
      '235C', // BAT
      '2321', // Shell script
      '3C3F'  // PHP
    ];

    // This is a simplified check - real implementation would be more thorough
    return true;
  }

  // File cleanup methods
  async deleteFile(filePath) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        logger.info(`File deleted: ${filePath}`);
        return true;
      }
      return false;
    } catch (error) {
      logger.error(`Error deleting file ${filePath}:`, error);
      return false;
    }
  }

  async cleanupTempFiles(ageInHours = 24) {
    try {
      const tempDir = 'uploads/temp';
      const files = fs.readdirSync(tempDir);
      const cutoffTime = Date.now() - (ageInHours * 60 * 60 * 1000);

      let deletedCount = 0;

      for (const file of files) {
        const filePath = path.join(tempDir, file);
        const stats = fs.statSync(filePath);

        if (stats.mtimeMs < cutoffTime) {
          await this.deleteFile(filePath);
          deletedCount++;
        }
      }

      logger.info(`Cleaned up ${deletedCount} temporary files`);
      return deletedCount;
    } catch (error) {
      logger.error('Error cleaning up temporary files:', error);
      return 0;
    }
  }

  // URL generation
  getFileUrl(filePath, baseUrl = config.baseUrl) {
    if (!filePath) return null;
    
    const relativePath = filePath.replace(/^uploads[\\/]/, '');
    return `${baseUrl}/uploads/${relativePath}`;
  }

  // File info extraction
  getFileInfo(file) {
    return {
      originalName: file.originalname,
      filename: file.filename,
      path: file.path,
      size: file.size,
      mimetype: file.mimetype,
      extension: path.extname(file.originalname),
      url: this.getFileUrl(file.path)
    };
  }

  // Error handling middleware
  handleUploadError(err, req, res, next) {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          error: 'File too large',
          maxSize: `${config.upload.maxFileSize / (1024 * 1024)}MB`
        });
      }

      if (err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({
          success: false,
          error: 'Too many files'
        });
      }

      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({
          success: false,
          error: 'Unexpected file field'
        });
      }
    }

    if (err.message.includes('Invalid file type')) {
      return res.status(400).json({
        success: false,
        error: err.message
      });
    }

    // Pass other errors to the general error handler
    next(err);
  }
}

module.exports = new FileUpload();