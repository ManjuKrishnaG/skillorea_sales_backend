import express from "express"
import { confirmRegistration, register_user, resendConfirmationCode } from "../../controller/authController/register.controller.js"
import { upload } from "../../middleware/uploadMiddleware.js"
import { confirmForgotPassword, forgotPasswordSendOtp, getUserStatus, login, login_with_otp, logout, newUpdateEnrollentProfileImage, respond_to_otp } from "../../controller/authController/loginController.js"
import { verifyToken } from "../../middleware/authMiddleware.js"

const router = express.Router()

router.post("/register", upload.none(), register_user)

router.post("/confirm-register", upload.none(), confirmRegistration)

router.post("/resend-confirmation", upload.none(), resendConfirmationCode)

// Login

router.post("/login", upload.none(), login)

router.post("/forgot_password_send_otp", upload.none(), forgotPasswordSendOtp)

router.post("/forgot_password_confirm_otp", upload.none(), confirmForgotPassword)


// Passwordless Sign in
router.post('/login_with_otp',upload.none(), login_with_otp);


router.post("/respond_to_otp", upload.none(), respond_to_otp)


router.get('/getUserStatus', upload.none(), verifyToken, getUserStatus);

router.post("/logout", upload.none(), verifyToken, logout)

router.post("/uploadprofileimage",upload.single('file'), verifyToken, newUpdateEnrollentProfileImage);


// Profile Route




export default router