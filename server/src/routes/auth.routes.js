import express from 'express';
import {
  getCurrentUser,
  login,
  logout,
  signup,
} from '../controllers/auth.controller.js';
import { verifyAuthOrigin } from '../middleware/csrfOrigin.js';
import { authLoginRateLimit, authSignupRateLimit } from '../middleware/rateLimit.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = express.Router();

router.post('/signup', verifyAuthOrigin, authSignupRateLimit, signup);
router.post('/login', verifyAuthOrigin, authLoginRateLimit, login);
router.post('/logout', verifyAuthOrigin, logout);
router.get('/me', requireAuth, getCurrentUser);

export default router;
