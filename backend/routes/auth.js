const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Distributor = require('../models/Distributor');
const OTPService = require('../services/otpService');

const router = express.Router();

// User Registration - Step 1 (Send OTP)
router.post('/user/register', async (req, res) => {
  try {
    const { name, aadhaarNumber, phoneNumber, address, familyMembers, cardType, password } = req.body;
    
    // Check if user already exists
    const existingUser = await User.findOne({ 
      $or: [
        { aadhaarNumber },
        { phoneNumber }
      ]
    });

    if (existingUser) {
      if (existingUser.phoneVerified) {
        return res.status(400).json({ message: 'User already exists and is verified' });
      } else {
        // User exists but not verified, allow OTP resend
        const otp = OTPService.generateOTP();
        const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

        existingUser.otpCode = otp;
        existingUser.otpExpiry = otpExpiry;
        existingUser.otpAttempts = 0;
        await existingUser.save();

        // Send OTP
        const smsResult = await OTPService.sendOTP(phoneNumber, otp);

        if (!smsResult.success) {
          return res.status(500).json({ message: 'Failed to send OTP' });
        }

        return res.status(200).json({
          message: 'OTP sent to your mobile number',
          userId: existingUser._id,
          needsVerification: true
        });
      }
    }

    // Create new user (unverified)
    const otp = OTPService.generateOTP();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    const user = new User({
      name, 
      aadhaarNumber, 
      phoneNumber, 
      address, 
      familyMembers, 
      cardType, 
      password,
      otpCode: otp,
      otpExpiry: otpExpiry,
      phoneVerified: false,
      isActive: false,
      otpAttempts: 0
    });

    await user.save();

    // Send OTP
    const smsResult = await OTPService.sendOTP(phoneNumber, otp);

    if (!smsResult.success) {
      return res.status(500).json({ message: 'Failed to send OTP' });
    }

    res.status(201).json({
      message: 'Registration successful! OTP sent to your mobile number',
      userId: user._id,
      needsVerification: true
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Verify OTP
router.post('/user/verify-otp', async (req, res) => {
  try {
    const { userId, otp } = req.body;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check if already verified
    if (user.phoneVerified) {
      return res.status(400).json({ message: 'Phone number already verified' });
    }

    // Check OTP attempts
    if (user.otpAttempts >= 3) {
      return res.status(400).json({ message: 'Too many OTP attempts. Please request a new OTP' });
    }

    // Validate OTP format
    if (!OTPService.isValidOTP(otp)) {
      return res.status(400).json({ message: 'Invalid OTP format' });
    }

    // Check if OTP expired
    if (OTPService.isOTPExpired(user.otpExpiry)) {
      return res.status(400).json({ message: 'OTP has expired. Please request a new one' });
    }

    // Verify OTP
    if (user.otpCode !== otp) {
      user.otpAttempts += 1;
      await user.save();
      return res.status(400).json({ 
        message: 'Invalid OTP', 
        attemptsLeft: 3 - user.otpAttempts 
      });
    }

    // OTP is correct - activate user
    user.phoneVerified = true;
    user.isActive = true;
    user.otpCode = undefined;
    user.otpExpiry = undefined;
    user.otpAttempts = 0;
    await user.save();

    // Generate JWT token
    const token = jwt.sign(
      { userId: user._id, userType: 'user' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Phone number verified successfully! Registration complete.',
      token,
      user: {
        id: user._id,
        name: user.name,
        aadhaarNumber: user.aadhaarNumber,
        phoneNumber: user.phoneNumber,
        phoneVerified: user.phoneVerified
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Resend OTP
router.post('/user/resend-otp', async (req, res) => {
  try {
    const { userId } = req.body;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.phoneVerified) {
      return res.status(400).json({ message: 'Phone number already verified' });
    }

    // Generate new OTP
    const otp = OTPService.generateOTP();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    user.otpCode = otp;
    user.otpExpiry = otpExpiry;
    user.otpAttempts = 0;
    await user.save();

    // Send OTP
    const smsResult = await OTPService.sendOTP(user.phoneNumber, otp);

    if (!smsResult.success) {
      return res.status(500).json({ message: 'Failed to send OTP' });
    }

    res.json({
      message: 'New OTP sent to your mobile number'
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// User Login (only allow verified users)
router.post('/user/login', async (req, res) => {
  try {
    const { aadhaarNumber, password } = req.body;

    const user = await User.findOne({ aadhaarNumber });
    if (!user) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    if (!user.phoneVerified || !user.isActive) {
      return res.status(400).json({ 
        message: 'Please verify your phone number first',
        userId: user._id,
        needsVerification: true
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { userId: user._id, userType: 'user' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        name: user.name,
        aadhaarNumber: user.aadhaarNumber,
        phoneNumber: user.phoneNumber,
        phoneVerified: user.phoneVerified
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Distributor Registration
router.post('/distributor/register', async (req, res) => {
  try {
    const { shopName, ownerName, licenseNumber, phoneNumber, address, email, password } = req.body;
    
    const existingDistributor = await Distributor.findOne({ 
      $or: [{ licenseNumber }, { email }] 
    });
    if (existingDistributor) {
      return res.status(400).json({ message: 'Distributor already exists' });
    }

    const distributor = new Distributor({
      shopName, ownerName, licenseNumber, phoneNumber, address, email, password
    });

    await distributor.save();

    const token = jwt.sign(
      { userId: distributor._id, userType: 'distributor' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.status(201).json({
      message: 'Distributor registered successfully',
      token,
      distributor: {
        id: distributor._id,
        shopName: distributor.shopName,
        ownerName: distributor.ownerName
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Distributor Login
router.post('/distributor/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    const distributor = await Distributor.findOne({ email });
    if (!distributor) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    const isPasswordValid = await bcrypt.compare(password, distributor.password);
    if (!isPasswordValid) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { userId: distributor._id, userType: 'distributor' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Login successful',
      token,
      distributor: {
        id: distributor._id,
        shopName: distributor.shopName,
        ownerName: distributor.ownerName
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
