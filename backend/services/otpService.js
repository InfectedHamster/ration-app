const crypto = require('crypto');
const axios = require('axios');

class OTPService {
  static generateOTP() {
    try {
      return crypto.randomInt(100000, 999999).toString();
    } catch (error) {
      return Math.floor(100000 + Math.random() * 900000).toString();
    }
  }

  static async sendOTP(phoneNumber, otp) {
    console.log('\n🚀 === OTP SERVICE ACTIVATED ===');
    console.log('🔍 AUTH_KEY exists:', process.env.MSG91_AUTH_KEY ? 'YES' : 'NO');
    console.log('🔍 DEVELOPMENT_MODE:', process.env.DEVELOPMENT_MODE);
    console.log('===================================\n');
    
    // Check if we should use production mode
    if (process.env.DEVELOPMENT_MODE !== 'true' && process.env.MSG91_AUTH_KEY) {
      console.log('🚀 PRODUCTION MODE: Attempting MSG91 SMS...');
      
      try {
        const authKey = process.env.MSG91_AUTH_KEY;
        const message = `Your Ration Booking System verification code is: ${otp}. This code will expire in 10 minutes. Do not share with anyone.`;
        
        // Clean and format phone number
        const cleanPhone = phoneNumber.replace(/\D/g, '');
        const finalPhone = cleanPhone.length === 10 ? cleanPhone : cleanPhone.slice(-10);
        
        // MSG91 SMS API endpoint
        const url = `https://api.msg91.com/api/sendhttp.php`;
        
        const params = {
          authkey: authKey,
          mobiles: `91${finalPhone}`,
          message: message,
          sender: 'RATION',
          route: '4',
          country: '91'
        };

        console.log(`📱 Sending SMS to +91-${finalPhone} via MSG91...`);
        
        const response = await axios.get(url, { 
          params,
          timeout: 15000
        });

        console.log(`✅ MSG91 Response Status: ${response.status}`);
        console.log(`📊 MSG91 Response Data:`, response.data);
        
        if (response.status === 200) {
          console.log('🎉 SMS SENT SUCCESSFULLY VIA MSG91!');
          return { 
            success: true, 
            response: response.data,
            provider: 'MSG91',
            phone: finalPhone
          };
        }
      } catch (error) {
        console.error('❌ MSG91 SMS Error:', error.message);
        console.log('🔄 Falling back to development mode');
      }
    }
    
    // Development mode fallback
    console.log('🔄 Using development mode...');
    console.log(`\n📱 ═══ DEVELOPMENT MODE ═══`);
    console.log(`📞 Phone: +91-${phoneNumber}`);
    console.log(`🔢 OTP Code: ${otp}`);
    console.log(`⏰ Expires: 10 minutes`);
    console.log(`🔧 Mode: Console (No SMS sent)`);
    console.log(`═══════════════════════════\n`);

    return { 
      success: true, 
      provider: 'development',
      phone: phoneNumber
    };
  }

  static isValidOTP(otp) {
    return /^\d{6}$/.test(otp);
  }

  static isOTPExpired(otpExpiry) {
    return new Date() > otpExpiry;
  }
}

module.exports = OTPService;
