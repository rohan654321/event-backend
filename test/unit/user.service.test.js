// tests/unit/user.service.test.js
const userService = require('../../src/services/user.service');
const db = require('../../src/config/database');
const { SecurityUtils } = require('../../src/utils/security');

// Mock the database
jest.mock('../../src/config/database');

describe('UserService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createUser', () => {
    it('should create a new user successfully', async () => {
      const userData = {
        email: 'test@example.com',
        password: 'password123',
        firstName: 'John',
        lastName: 'Doe',
        role: 'ATTENDEE'
      };

      const mockUser = {
        id: 'user123',
        ...userData,
        password: 'hashedPassword',
        createdAt: new Date(),
        updatedAt: new Date()
      };

      db.client.user.create.mockResolvedValue(mockUser);

      const result = await userService.createUser(userData);

      expect(result).toEqual(mockUser);
      expect(db.client.user.create).toHaveBeenCalledWith({
        data: {
          ...userData,
          password: expect.any(String) // Should be hashed
        }
      });
    });

    it('should throw error for duplicate email', async () => {
      const userData = {
        email: 'existing@example.com',
        password: 'password123',
        firstName: 'John',
        lastName: 'Doe',
        role: 'ATTENDEE'
      };

      db.client.user.create.mockRejectedValue({
        code: 'P2002', // Prisma unique constraint error
        meta: { target: ['email'] }
      });

      await expect(userService.createUser(userData)).rejects.toThrow();
    });
  });

  describe('findByEmail', () => {
    it('should find user by email', async () => {
      const email = 'test@example.com';
      const mockUser = {
        id: 'user123',
        email,
        firstName: 'John',
        lastName: 'Doe'
      };

      db.client.user.findUnique.mockResolvedValue(mockUser);

      const result = await userService.findByEmail(email);

      expect(result).toEqual(mockUser);
      expect(db.client.user.findUnique).toHaveBeenCalledWith({
        where: { email }
      });
    });

    it('should return null for non-existent email', async () => {
      db.client.user.findUnique.mockResolvedValue(null);

      const result = await userService.findByEmail('nonexistent@example.com');

      expect(result).toBeNull();
    });
  });
});