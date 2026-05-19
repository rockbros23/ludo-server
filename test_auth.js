/**
 * LUDOMAYA Authentication Endpoints E2E Tester
 * Programmatically runs through every auth path on the running server.
 */

const BASE_URL = 'http://localhost:3001/api/auth';

async function runTests() {
  console.log('🚀 STARTING AUTH FLOW VALIDATION TESTS...\n');
  let testPlayerEmail = `test_${Math.floor(Math.random() * 10000)}@ludomaya.com`;
  let testPhone = `+91999${Math.floor(100000 + Math.random() * 900000)}`;
  let signupOtp = '';
  let loginOtp = '';
  let phoneOtp = '';
  let resetOtp = '';
  let userToken = '';

  try {
    // -------------------------------------------------------------
    // TEST 1: EMAIL OTP SIGNUP
    // -------------------------------------------------------------
    console.log(`[TEST 1] Requesting signup OTP for: ${testPlayerEmail}`);
    const sendOtpRes = await fetch(`${BASE_URL}/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: testPlayerEmail, type: 'email' })
    });
    const sendOtpData = await sendOtpRes.json();
    
    if (!sendOtpRes.ok) throw new Error(`Send OTP failed: ${sendOtpData.error}`);
    signupOtp = sendOtpData.testOtp;
    console.log(`✅ Signup OTP received successfully: ${signupOtp}\n`);

    console.log(`[TEST 1b] Registering user with email OTP...`);
    const signupVerifyRes = await fetch(`${BASE_URL}/email-signup-verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'test_warrior',
        email: testPlayerEmail,
        password: 'password123',
        otp: signupOtp
      })
    });
    const signupVerifyData = await signupVerifyRes.json();
    if (!signupVerifyRes.ok) throw new Error(`Signup verification failed: ${signupVerifyData.error}`);
    console.log(`✅ Signup complete! Username: ${signupVerifyData.user.username}`);
    console.log(`🪙 Welcome wallet balance: ${signupVerifyData.wallet.coins} coins\n`);


    // -------------------------------------------------------------
    // TEST 2: STANDARD EMAIL/PASSWORD LOGIN
    // -------------------------------------------------------------
    console.log(`[TEST 2] Logging in with Email & Password...`);
    const passLoginRes = await fetch(`${BASE_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testPlayerEmail, password: 'password123' })
    });
    const passLoginData = await passLoginRes.json();
    if (!passLoginRes.ok) throw new Error(`Password login failed: ${passLoginData.error}`);
    console.log(`✅ Password login successful! User: ${passLoginData.user.username}\n`);


    // -------------------------------------------------------------
    // TEST 3: EMAIL OTP PASSWORDLESS LOGIN
    // -------------------------------------------------------------
    console.log(`[TEST 3] Requesting Login OTP for passwordless login...`);
    const sendLoginOtpRes = await fetch(`${BASE_URL}/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: testPlayerEmail, type: 'email' })
    });
    const sendLoginOtpData = await sendLoginOtpRes.json();
    if (!sendLoginOtpRes.ok) throw new Error(`Send login OTP failed: ${sendLoginOtpData.error}`);
    loginOtp = sendLoginOtpData.testOtp;

    console.log(`[TEST 3b] Logging in using Email OTP: ${loginOtp}`);
    const emailOtpLoginRes = await fetch(`${BASE_URL}/email-login-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testPlayerEmail, otp: loginOtp })
    });
    const emailOtpLoginData = await emailOtpLoginRes.json();
    if (!emailOtpLoginRes.ok) throw new Error(`Email OTP login failed: ${emailOtpLoginData.error}`);
    console.log(`✅ Passwordless Email OTP login successful! User token active.\n`);


    // -------------------------------------------------------------
    // TEST 4: PHONE NUMBER OTP LOGIN & REGISTRATION
    // -------------------------------------------------------------
    console.log(`[TEST 4] Requesting OTP for phone: ${testPhone}`);
    const sendPhoneOtpRes = await fetch(`${BASE_URL}/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: testPhone, type: 'phone' })
    });
    const sendPhoneOtpData = await sendPhoneOtpRes.json();
    if (!sendPhoneOtpRes.ok) throw new Error(`Send phone OTP failed: ${sendPhoneOtpData.error}`);
    phoneOtp = sendPhoneOtpData.testOtp;

    console.log(`[TEST 4b] Testing login with new phone number (should prompt registration)...`);
    const phoneLoginCheckRes = await fetch(`${BASE_URL}/phone-login-signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: testPhone, otp: phoneOtp })
    });
    const phoneLoginCheckData = await phoneLoginCheckRes.json();
    if (phoneLoginCheckData.needsRegistration !== true) {
      throw new Error(`Expected needsRegistration: true but got: ${JSON.stringify(phoneLoginCheckData)}`);
    }
    console.log(`✅ Server correctly returned 'needsRegistration: true' for new phone number.`);

    console.log(`[TEST 4c] Submitting phone registration with Username 'phone_champ'...`);
    const phoneRegisterRes = await fetch(`${BASE_URL}/phone-login-signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: testPhone, otp: phoneOtp, username: 'phone_champ' })
    });
    const phoneRegisterData = await phoneRegisterRes.json();
    if (!phoneRegisterRes.ok) throw new Error(`Phone registration failed: ${phoneRegisterData.error}`);
    console.log(`✅ Phone registration successful! User: ${phoneRegisterData.user.username}`);
    console.log(`🪙 Welcome bonus credited: ${phoneRegisterData.wallet.coins} coins\n`);


    // -------------------------------------------------------------
    // TEST 5: FORGOT PASSWORD FLOW
    // -------------------------------------------------------------
    console.log(`[TEST 5] Requesting password reset OTP for: ${testPlayerEmail}`);
    const sendResetOtpRes = await fetch(`${BASE_URL}/forgot-password-send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testPlayerEmail })
    });
    const sendResetOtpData = await sendResetOtpRes.json();
    if (!sendResetOtpRes.ok) throw new Error(`Forgot password send failed: ${sendResetOtpData.error}`);
    resetOtp = sendResetOtpData.testOtp;
    console.log(`✅ Reset OTP received successfully: ${resetOtp}`);

    console.log(`[TEST 5b] Completing password reset to 'newpassword789'...`);
    const resetRes = await fetch(`${BASE_URL}/forgot-password-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testPlayerEmail, otp: resetOtp, newPassword: 'newpassword789' })
    });
    const resetData = await resetRes.json();
    if (!resetRes.ok) throw new Error(`Reset password failed: ${resetData.error}`);
    console.log(`✅ Password reset completed successfully.`);

    console.log(`[TEST 5c] Attempting to log in with OLD password 'password123' (should fail)...`);
    const oldLoginRes = await fetch(`${BASE_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testPlayerEmail, password: 'password123' })
    });
    if (oldLoginRes.status === 401 || oldLoginRes.status === 400 || oldLoginRes.status === 404) {
      console.log(`✅ Access denied with old password (as expected).`);
    } else {
      throw new Error(`Old password still allowed access! Status: ${oldLoginRes.status}`);
    }

    console.log(`[TEST 5d] Logging in with NEW password 'newpassword789' (should succeed)...`);
    const newLoginRes = await fetch(`${BASE_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testPlayerEmail, password: 'newpassword789' })
    });
    const newLoginData = await newLoginRes.json();
    if (!newLoginRes.ok) throw new Error(`Login with new password failed: ${newLoginData.error}`);
    console.log(`✅ Login with new password successful! User: ${newLoginData.user.username}\n`);

    console.log('⭐ 🌟 100% OF AUTHENTICATION AND VERIFICATION PATHS PASSED VALIDATION! 🌟 ⭐');

  } catch (error) {
    console.error(`❌ TEST FAILED: ${error.message}`);
  }
}

runTests();
