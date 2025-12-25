import express from 'express'
import { upload } from "../../middleware/uploadMiddleware.js";
import { sendOTPToEmail, sendOTPToPhone, uploadUserProfileImage, verify_email_address, verify_mobile_number } from '../../controller/authController/register.controller.js';
import { verifyToken } from '../../middleware/authMiddleware.js';


const router = express.Router()

router.post(
  "/update-profile-image",
  upload.single("user_profile_img"),
  (req, res, next) => {
    next();
  },
  verifyToken,
  uploadUserProfileImage
);

// Mobile NUmber Verified

router.get('/getOtpToPhone', verifyToken, sendOTPToPhone)
router.post('/verifyPhoneNumber',upload.none(), verifyToken, verify_mobile_number)

// Email verified

router.get('/getOtpToEmail', verifyToken, sendOTPToEmail)
router.post('/verifyEmailId',upload.none(), verifyToken, verify_email_address)


export default router