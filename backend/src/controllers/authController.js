import RevokedToken from '../models/RevokedToken.js';
import User from '../models/User.js';
import { signAuthToken, hashToken } from '../middleware/authMiddleware.js';
import { recordActivity } from '../services/auditService.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    throw new ApiError(400, 'Email and password are required.');
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

  if (!user) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  if (user.status !== 'active') {
    throw new ApiError(403, 'Your account has been deactivated. Contact Super Admin.');
  }

  const isMatch = await user.comparePassword(String(password));
  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = signAuthToken(user);

  await recordActivity({
    req,
    actor: user,
    action: 'LOGIN',
    details: `${user.name} (${user.role}) logged in.`,
  });

  res.status(200).json({
    success: true,
    token,
    user: user.toJSON(),
  });
});

export const logout = asyncHandler(async (req, res) => {
  if (req.token && req.tokenDecoded?.exp) {
    const tokenHash = hashToken(req.token);
    const expiresAt = new Date(req.tokenDecoded.exp * 1000);
    await RevokedToken.updateOne(
      { tokenHash },
      {
        $setOnInsert: {
          tokenHash,
          userId: req.user._id,
          expiresAt,
        },
      },
      { upsert: true }
    );
  }

  await recordActivity({
    req,
    actor: req.user,
    action: 'LOGOUT',
    details: `${req.user.name} logged out.`,
  });

  res.status(200).json({
    success: true,
    message: 'Logged out successfully.',
  });
});

export const getMe = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    user: req.user.toJSON(),
  });
});
