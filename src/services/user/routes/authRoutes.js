import express from 'express';
import { pgPool } from '../../../shared/database.js';
import { hashPassword, comparePassword, generateToken } from '../../../shared/auth.js';
import { validateRequest, userSchemas } from '../../../shared/validation.js';
import { publishMessage } from '../../../shared/messageQueue.js';
import logger from '../../../shared/logger.js';

const router = express.Router();

// Register new user
router.post('/register', validateRequest(userSchemas.register), async (req, res) => {
  const client = await pgPool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { email, username, password, firstName, lastName } = req.validatedData;
    
    // Check if user exists
    const existingUser = await client.query(
      'SELECT id FROM users WHERE email = $1 OR username = $2',
      [email, username]
    );
    
    if (existingUser.rows.length > 0) {
      return res.status(409).json({ error: 'User already exists' });
    }
    
    // Create user
    const hashedPassword = await hashPassword(password);
    const userId = uuidv4();
    
    const result = await client.query(`
      INSERT INTO users (
        id, email, username, password_hash, first_name, last_name, 
        role, is_active, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, 'user', true, NOW())
      RETURNING id, email, username, first_name, last_name, role, created_at
    `, [userId, email, username, hashedPassword, firstName, lastName]);
    
    await client.query('COMMIT');
    
    const user = result.rows[0];
    const token = generateToken({
      userId: user.id,
      email: user.email,
      username: user.username,
      role: user.role
    });
    
    // Publish user creation event
    await publishMessage('user.events', 'user.created', {
      userId: user.id,
      email: user.email,
      username: user.username,
      timestamp: new Date().toISOString()
    });
    
    res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        firstName: user.first_name,
        lastName: user.last_name,
        role: user.role,
        createdAt: user.created_at
      },
      token
    });
    
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('User registration failed:', error);
    res.status(500).json({ error: 'Registration failed' });
  } finally {
    client.release();
  }
});

// User login
router.post('/login', validateRequest(userSchemas.login), async (req, res) => {
  try {
    const { email, password } = req.validatedData;
    
    const result = await pgPool.query(`
      SELECT id, email, username, password_hash, first_name, last_name, 
             role, is_active
      FROM users WHERE email = $1
    `, [email]);
    
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    const user = result.rows[0];
    
    if (!user.is_active) {
      return res.status(401).json({ error: 'Account suspended' });
    }
    
    const validPassword = await comparePassword(password, user.password_hash);
    
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    // Update last login
    await pgPool.query(
      'UPDATE users SET last_login = NOW() WHERE id = $1',
      [user.id]
    );
    
    const token = generateToken({
      userId: user.id,
      email: user.email,
      username: user.username,
      role: user.role
    });
    
    // Publish login event
    await publishMessage('user.events', 'user.login', {
      userId: user.id,
      timestamp: new Date().toISOString()
    });
    
    res.json({
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        firstName: user.first_name,
        lastName: user.last_name,
        role: user.role
      },
      token
    });
    
  } catch (error) {
    logger.error('Login failed:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

export default router;