const express = require('express');
const userController = require('../controllers/user.controller');

const router = express.Router();

// Get all users (Admin only)
router.get('/', userController.getUsers);

// Search users
router.get('/search', userController.searchUsers);

// Get user stats
router.get('/:id/stats', userController.getUserStats);

// Get a single user
router.get('/:id', userController.getUser);

// Update user (Admin only)
router.put('/:id', userController.updateUser);

// Deactivate user (Admin only)
router.patch('/:id/deactivate', userController.deactivateUser);

// Activate user (Admin only)
router.patch('/:id/activate', userController.activateUser);

// Get user connections (Authenticated users)
router.get('/:id/connections', userController.getConnections);

module.exports = router;
