// src/routes/analytics.routes.js
const express = require('express');
const router = express.Router();

// Example route
router.get('/', (req, res) => {
  res.json({ success: true, message: 'Analytics route working' });
});

module.exports = router;
