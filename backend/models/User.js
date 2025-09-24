const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },
  aadhaarNumber: {
    type: String,
    required: true,
    unique: true
  },
  phoneNumber: {
    type: String,
    required: true
  },
  phoneVerified: {
    type: Boolean,
    default: false
  },
  otpCode: {
    type: String
  },
  otpExpiry: {
    type: Date
  },
  otpAttempts: {
    type: Number,
    default: 0
  },
  address: {
    type: String,
    required: true
  },
  familyMembers: {
    type: Number,
    required: true
  },
  cardType: {
    type: String,
    enum: ['APL', 'BPL', 'AAY'],
    required: true
  },
  password: {
    type: String,
    required: true
  },
  isActive: {
    type: Boolean,
    default: false // Account activated only after phone verification
  }
}, {
  timestamps: true
});

userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

module.exports = mongoose.model('User', userSchema);
