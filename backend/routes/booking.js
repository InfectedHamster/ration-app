const express = require('express');
const { auth, userAuth } = require('../middleware/auth');
const Booking = require('../models/Booking');
const Distributor = require('../models/Distributor');
const User = require('../models/User');

const router = express.Router();

// Get all distributors (for users to see available shops)
router.get('/distributors', auth, userAuth, async (req, res) => {
  try {
    const { location } = req.query;
    
    let query = {};
    if (location) {
      query.address = { $regex: location, $options: 'i' };
    }
    
    const distributors = await Distributor.find(query)
      .select('shopName ownerName address phoneNumber inventory')
      .limit(20);
    
    res.json(distributors);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get distributor details and inventory
router.get('/distributors/:distributorId', auth, userAuth, async (req, res) => {
  try {
    const { distributorId } = req.params;
    
    const distributor = await Distributor.findById(distributorId)
      .select('shopName ownerName address phoneNumber inventory');
    
    if (!distributor) {
      return res.status(404).json({ message: 'Distributor not found' });
    }
    
    res.json(distributor);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Create a new booking
router.post('/create', auth, userAuth, async (req, res) => {
  try {
    const { distributorId, items, bookingDate, timeSlot } = req.body;
    
    // Verify distributor exists
    const distributor = await Distributor.findById(distributorId);
    if (!distributor) {
      return res.status(404).json({ message: 'Distributor not found' });
    }
    
    // Check inventory availability
    for (let bookingItem of items) {
      const inventoryItem = distributor.inventory.find(
        inv => inv.item === bookingItem.name
      );
      
      if (!inventoryItem) {
        return res.status(400).json({ 
          message: `${bookingItem.name} is not available` 
        });
      }
      
      if (inventoryItem.quantity < bookingItem.quantity) {
        return res.status(400).json({ 
          message: `Insufficient quantity for ${bookingItem.name}. Available: ${inventoryItem.quantity}` 
        });
      }
    }
    
    // Calculate total amount
    let totalAmount = 0;
    const bookingItems = items.map(item => {
      const inventoryItem = distributor.inventory.find(inv => inv.item === item.name);
      const itemTotal = inventoryItem.price * item.quantity;
      totalAmount += itemTotal;
      
      return {
        name: item.name,
        quantity: item.quantity,
        price: inventoryItem.price
      };
    });
    
    // Check for existing booking in the same time slot
    const existingBooking = await Booking.findOne({
      distributor: distributorId,
      bookingDate: new Date(bookingDate),
      timeSlot: timeSlot,
      status: { $nin: ['cancelled', 'completed'] }
    });
    
    if (existingBooking) {
      return res.status(400).json({ 
        message: 'This time slot is already booked' 
      });
    }
    
    // Create booking
    const booking = new Booking({
      user: req.user._id,
      distributor: distributorId,
      items: bookingItems,
      totalAmount,
      bookingDate: new Date(bookingDate),
      timeSlot,
      status: 'pending'
    });
    
    await booking.save();
    
    // Update inventory (reserve items)
    for (let bookingItem of items) {
      const inventoryItem = distributor.inventory.find(
        inv => inv.item === bookingItem.name
      );
      inventoryItem.quantity -= bookingItem.quantity;
    }
    
    await distributor.save();
    
    await booking.populate('distributor', 'shopName ownerName address');
    
    res.status(201).json({
      message: 'Booking created successfully',
      booking
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get user's bookings
router.get('/my-bookings', auth, userAuth, async (req, res) => {
  try {
    const bookings = await Booking.find({ user: req.user._id })
      .populate('distributor', 'shopName ownerName address phoneNumber')
      .sort({ createdAt: -1 });
    
    res.json(bookings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get specific booking details
router.get('/:bookingId', auth, async (req, res) => {
  try {
    const { bookingId } = req.params;
    
    let booking;
    
    if (req.userType === 'user') {
      booking = await Booking.findOne({ 
        _id: bookingId, 
        user: req.user._id 
      }).populate('distributor', 'shopName ownerName address phoneNumber');
    } else if (req.userType === 'distributor') {
      booking = await Booking.findOne({ 
        _id: bookingId, 
        distributor: req.distributor._id 
      }).populate('user', 'name aadhaarNumber phoneNumber');
    }
    
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }
    
    res.json(booking);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Cancel booking (user only)
router.put('/:bookingId/cancel', auth, userAuth, async (req, res) => {
  try {
    const { bookingId } = req.params;
    
    const booking = await Booking.findOne({ 
      _id: bookingId, 
      user: req.user._id 
    });
    
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }
    
    if (booking.status === 'completed') {
      return res.status(400).json({ message: 'Cannot cancel completed booking' });
    }
    
    if (booking.status === 'cancelled') {
      return res.status(400).json({ message: 'Booking is already cancelled' });
    }
    
    // Restore inventory
    const distributor = await Distributor.findById(booking.distributor);
    
    for (let bookingItem of booking.items) {
      const inventoryItem = distributor.inventory.find(
        inv => inv.item === bookingItem.name
      );
      if (inventoryItem) {
        inventoryItem.quantity += bookingItem.quantity;
      }
    }
    
    await distributor.save();
    
    booking.status = 'cancelled';
    await booking.save();
    
    res.json({
      message: 'Booking cancelled successfully',
      booking
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get available time slots for a specific date and distributor
router.get('/slots/:distributorId/:date', auth, userAuth, async (req, res) => {
  try {
    const { distributorId, date } = req.params;
    
    const bookingDate = new Date(date);
    
    // Define available time slots
    const allSlots = [
      '09:00-10:00',
      '10:00-11:00', 
      '11:00-12:00',
      '14:00-15:00',
      '15:00-16:00',
      '16:00-17:00'
    ];
    
    // Find booked slots for this date
    const bookedSlots = await Booking.find({
      distributor: distributorId,
      bookingDate,
      status: { $nin: ['cancelled'] }
    }).select('timeSlot');
    
    const bookedTimeSlots = bookedSlots.map(booking => booking.timeSlot);
    
    // Filter available slots
    const availableSlots = allSlots.filter(
      slot => !bookedTimeSlots.includes(slot)
    );
    
    res.json({
      date,
      availableSlots,
      bookedSlots: bookedTimeSlots
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
