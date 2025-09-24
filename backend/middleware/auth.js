const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Distributor = require('../models/Distributor');

const auth = async (req, res, next) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(401).json({ message: 'No token provided, authorization denied' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Check if it's a user or distributor
    if (decoded.userType === 'user') {
      const user = await User.findById(decoded.userId).select('-password');
      if (!user) {
        return res.status(401).json({ message: 'Token is not valid' });
      }
      req.user = user;
      req.userType = 'user';
    } else if (decoded.userType === 'distributor') {
      const distributor = await Distributor.findById(decoded.userId).select('-password');
      if (!distributor) {
        return res.status(401).json({ message: 'Token is not valid' });
      }
      req.distributor = distributor;
      req.userType = 'distributor';
    } else {
      return res.status(401).json({ message: 'Invalid user type' });
    }
    
    next();
  } catch (error) {
    res.status(401).json({ message: 'Token is not valid' });
  }
};

// Middleware to check if user is a distributor
const distributorAuth = (req, res, next) => {
  if (req.userType !== 'distributor') {
    return res.status(403).json({ message: 'Access denied. Distributor role required.' });
  }
  next();
};

// Middleware to check if user is a consumer
const userAuth = (req, res, next) => {
  if (req.userType !== 'user') {
    return res.status(403).json({ message: 'Access denied. User role required.' });
  }
  next();
};

module.exports = { auth, distributorAuth, userAuth };
