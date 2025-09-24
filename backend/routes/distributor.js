const express = require('express');
const { auth, distributorAuth } = require('../middleware/auth');
const Distributor = require('../models/Distributor');
const Booking = require('../models/Booking');

const router = express.Router();

// Get distributor profile
router.get('/profile', auth, distributorAuth, async (req, res) => {
  try {
    const distributor = await Distributor.findById(req.distributor._id).select('-password');
    res.json(distributor);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Update distributor profile
router.put('/profile', auth, distributorAuth, async (req, res) => {
  try {
    const { shopName, ownerName, phoneNumber, address } = req.body;
    
    const distributor = await Distributor.findById(req.distributor._id);
    
    if (shopName) distributor.shopName = shopName;
    if (ownerName) distributor.ownerName = ownerName;
    if (phoneNumber) distributor.phoneNumber = phoneNumber;
    if (address) distributor.address = address;
    
    await distributor.save();
    
    res.json({
      message: 'Profile updated successfully',
      distributor: {
        id: distributor._id,
        shopName: distributor.shopName,
        ownerName: distributor.ownerName,
        phoneNumber: distributor.phoneNumber,
        address: distributor.address
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get inventory
router.get('/inventory', auth, distributorAuth, async (req, res) => {
  try {
    const distributor = await Distributor.findById(req.distributor._id);
    res.json(distributor.inventory);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Add inventory item
router.post('/inventory', auth, distributorAuth, async (req, res) => {
  try {
    const { item, quantity, price } = req.body;
    
    const distributor = await Distributor.findById(req.distributor._id);
    
    // Check if item already exists
    const existingItem = distributor.inventory.find(inv => inv.item === item);
    
    if (existingItem) {
      existingItem.quantity += quantity;
      existingItem.price = price;
    } else {
      distributor.inventory.push({ item, quantity, price });
    }
    
    await distributor.save();
    
    res.json({
      message: 'Inventory item added successfully',
      inventory: distributor.inventory
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Update inventory item
router.put('/inventory/:itemId', auth, distributorAuth, async (req, res) => {
  try {
    const { itemId } = req.params;
    const { quantity, price } = req.body;
    
    const distributor = await Distributor.findById(req.distributor._id);
    const inventoryItem = distributor.inventory.id(itemId);
    
    if (!inventoryItem) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }
    
    if (quantity !== undefined) inventoryItem.quantity = quantity;
    if (price !== undefined) inventoryItem.price = price;
    
    await distributor.save();
    
    res.json({
      message: 'Inventory item updated successfully',
      inventory: distributor.inventory
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Delete inventory item
router.delete('/inventory/:itemId', auth, distributorAuth, async (req, res) => {
  try {
    const { itemId } = req.params;
    
    const distributor = await Distributor.findById(req.distributor._id);
    distributor.inventory.id(itemId).remove();
    
    await distributor.save();
    
    res.json({
      message: 'Inventory item deleted successfully',
      inventory: distributor.inventory
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get all bookings for this distributor
router.get('/bookings', auth, distributorAuth, async (req, res) => {
  try {
    const bookings = await Booking.find({ distributor: req.distributor._id })
      .populate('user', 'name aadhaarNumber phoneNumber')
      .sort({ createdAt: -1 });
    
    res.json(bookings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Update booking status
router.put('/bookings/:bookingId/status', auth, distributorAuth, async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { status } = req.body;
    
    const booking = await Booking.findOne({ 
      _id: bookingId, 
      distributor: req.distributor._id 
    });
    
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }
    
    booking.status = status;
    await booking.save();
    
    res.json({
      message: 'Booking status updated successfully',
      booking
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get sales analytics
router.get('/analytics', auth, distributorAuth, async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    
    let dateFilter = { distributor: req.distributor._id };
    
    if (startDate && endDate) {
      dateFilter.createdAt = {
        $gte: new Date(startDate),
        $lte: new Date(endDate)
      };
    }
    
    const bookings = await Booking.find(dateFilter);
    
    const analytics = {
      totalBookings: bookings.length,
      totalRevenue: bookings.reduce((sum, booking) => sum + booking.totalAmount, 0),
      completedBookings: bookings.filter(b => b.status === 'completed').length,
      pendingBookings: bookings.filter(b => b.status === 'pending').length,
      cancelledBookings: bookings.filter(b => b.status === 'cancelled').length
    };
    
    res.json(analytics);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
