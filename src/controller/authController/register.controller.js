
import bcrypt from "bcryptjs"
import { v4 as uuidv4 } from "uuid";
import { createCanvas } from 'canvas';
import { PutObjectCommand } from "@aws-sdk/client-s3";
import s3 from "../../../utils/s3.js";
import crypto from "crypto"
import { clientId, clientSecret, cognitoIdentityServiceProvider, userPoolId } from "../../../config/cognito/userCognito.js";
import { AdminDeleteUserCommand, AdminGetUserCommand, ConfirmSignUpCommand, GetUserAttributeVerificationCodeCommand, ResendConfirmationCodeCommand, SignUpCommand, VerifyUserAttributeCommand } from "@aws-sdk/client-cognito-identity-provider";
import mongoose from "mongoose";
import { createEmailOptions } from "../../../utils/emailContent.js";
import registerModel from "../../models/authModels/registerModel.js";
import path from "path"
// Secret Hash

const generateSecretHash = (username, clientId, clientSecret) => {
    return crypto
        .createHmac("sha256", clientSecret)
        .update(username + clientId)
        .digest("base64");
};


const validatePassword = (password) => {
    const passwordPattern = /^(?=(.*[A-Z]))(?=(.*[a-z]))(?=(.*\d))(?=(.*[!@#$%^&*()_+={}\[\]|\\:;,.<>?/-])).{8,15}$/;
    return passwordPattern.test(password);
};

const validateMobileNumber = (mobileNumber) => {
    const mobilePattern = /^[6789]\d{9}$/;
    return mobilePattern.test(mobileNumber);
};


const validateEmail = (email) => {

    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

    const allowedDomains = [
        "gmail.com", "outlook.com", "yahoo.com", "hotmail.com", "icloud.com",
        "aol.com", "protonmail.com", "zoho.com", "live.com", "edu.com",
        "gov.in", "ac.in", "*.ac.in"
    ];

    const normalizedEmail = email.trim().toLowerCase();

    if (!emailRegex.test(normalizedEmail)) {
        return { isValid: false, message: "Invalid email format. Please provide a valid email address." };
    }


    const domain = normalizedEmail.split("@")[1];

    const isDomainAllowed = allowedDomains.some((allowedDomain) => {

        if (allowedDomain.startsWith("*")) {
            return domain.endsWith(allowedDomain.slice(1));
        }
        return domain === allowedDomain;
    });

    if (!isDomainAllowed) {
        return { isValid: false, message: "Invalid Mail or Domain" };
    }

    return { isValid: true, normalizedEmail };
};


const generateProfileImage = async (firstName, lastName) => {
    try {
        const imageRef = `${uuidv4()}.jpg`;

        // Create canvas
        const canvas = createCanvas(200, 200);
        const ctx = canvas.getContext("2d");

        // Random background color
        const colors = ['#4CAF50', '#2196F3', '#9C27B0', '#FF9800', '#E91E63'];
        ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Draw initials
        const initials = `${firstName?.[0]?.toUpperCase() || ''}${lastName?.[0]?.toUpperCase() || ''}`;
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "bold 80px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(initials, canvas.width / 2, canvas.height / 2);

        // Convert to buffer
        const buffer = canvas.toBuffer("image/jpeg");

        // S3 upload params (same structure as file upload)
        const uploadParams = {
            Bucket: process.env.S3_BUCKET_NAME,
            Key: `sales/profile/${imageRef}`, // Matches your file upload structure
            Body: buffer,
            ContentType: "image/jpeg",
        };

        await s3.send(new PutObjectCommand(uploadParams));

        return imageRef; // You can store this in DB

    } catch (error) {
        console.error("Error generating profile image:", error);
        throw error;
    }
};


// Function to delete a Cognito user
const deleteCognitoUser = async (username) => {
    const adminParams = {
        UserPoolId: userPoolId,
        Username: username
    };

    const command = new AdminDeleteUserCommand(adminParams);
    return await cognitoIdentityServiceProvider.send(command);
};



export const register_user = async (req, res) => {

    const session = await mongoose.startSession();
    session.startTransaction();
    let cognitoUserSub = null;

    let savedEmail = null;

    const {
        firstName,
        lastName,
        email,
        phoneNumber,
        password
    } = req.body

    let countryCode = "+91"
    const validationErrors = []

    if (!firstName) validationErrors.push("Firstname is required")
    if (!lastName) validationErrors.push("Firstname is required")

    if (!email) {
        validationErrors.push("Email is required");
    } else {
        const emailValidation = validateEmail(email);
        if (!emailValidation.isValid) {
            validationErrors.push(emailValidation.message);
        } else {
            savedEmail = emailValidation.normalizedEmail;
        }
    }
    if (!phoneNumber) {
        validationErrors.push("Mobile Number is required");
    } else if (!validateMobileNumber(phoneNumber)) {
        validationErrors.push(
            "Mobile Number must be exactly 10 digits Indian number starting with 6, 7, 8, or 9"
        );
    }


    if (!password) {
        validationErrors.push("Password is required");
    } else if (!validatePassword(password)) {
        validationErrors.push(
            "Password must be 8-15 characters with at least one uppercase letter, lowercase letter, number, and special character"
        );
    }

    if (validationErrors.length > 0) {
        await session.abortTransaction();
        session.endSession();
        return res.status(400).json({
            status: "error",
            statusCode: 400,
            message: validationErrors[0],
            errors: validationErrors,
        });
    }

    const cleanMobileNumber = phoneNumber.replace(/\D/g, "");



    try {

        const existingMobile = await registerModel.findOne({
            $or: [
                { phoneNumber: cleanMobileNumber },
                { phoneNumber: `+91${cleanMobileNumber}` },
            ],
        });


        if (existingMobile) {
            await session.abortTransaction();
            session.endSession();
            return res.status(400).json({
                status: "error",
                statusCode: 400,
                message: "Mobile number already exists",
            });
        }

        const existingEmail = await registerModel.findOne({
            email: email
        });

        if (existingEmail) {
            await session.abortTransaction();
            session.endSession();
            return res.status(400).json({
                status: "error",
                statusCode: 400,
                message: "Email already exists",
            });
        }


        const bcryptSaltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS);
        const hashedPassword = await bcrypt.hash(password, bcryptSaltRounds);
        const imageRef = await generateProfileImage(firstName, lastName);

        const params = {
            ClientId: clientId,
            SecretHash: generateSecretHash(savedEmail, clientId, clientSecret),
            Username: savedEmail,
            Password: password,
            UserAttributes: [
                { Name: "email", Value: savedEmail },
                {
                    Name: "phone_number",
                    Value: `+91${cleanMobileNumber}`
                },
                { Name: "name", Value: firstName },
            ]
        };


        const command = new SignUpCommand(params);
        const cognitoResponse = await cognitoIdentityServiceProvider.send(command);

        if (!cognitoResponse.UserSub) {
            await session.abortTransaction();
            session.endSession();
            throw new Error("Cognito did not return a UserSub.");
        }

        cognitoUserSub = cognitoResponse.UserSub;



        const newUser = new registerModel({
            cognito_sub: cognitoUserSub,
            firstName,
            lastName,
            email: savedEmail,
            password: hashedPassword,
            phoneNumber: cleanMobileNumber,
            profile_img: imageRef,
        });

        await newUser.save({ session });

        await session.commitTransaction();
        session.endSession();


        const response = newUser.toObject();
        delete response.password;
        delete response.__v;

        return res.status(201).json({
            status: "success",
            statusCode: 201,
            message: "Enrollment registered successfully",
            userDetails: response,
        });
    } catch (error) {
        await session.abortTransaction();
        session.endSession();

        if (cognitoUserSub && savedEmail) {
            try {
                await deleteCognitoUser(savedEmail);
            } catch (cognitoDeleteError) {
                console.error("Error deleting Cognito user during rollback:", cognitoDeleteError);
            }
        }

        if (error.code === 11000) {
            return res.status(400).json({
                status: "error",
                statusCode: 400,
                message: "A user with this email or mobile number already exists",
            });
        }


        if (error.name === "UsernameExistsException" || error.message?.includes("UsernameExistsException")) {
            return res.status(400).json({
                status: "error",
                statusCode: 400,
                message: "Email already exists",
            });
        }
        return res.status(500).json({
            status: "error",
            statusCode: 500,
            message: "Internal server error during registration",
            error: error.message,
        });
    }


}


export const confirmRegistration = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  const { email, confirmationCode } = req.body;

  if (!email || !confirmationCode) {
    return res.status(400).json({ statusCode: 400, error: "Confirmation code are required" });
  }

  
  const normalizedEmail = email.toLowerCase();

  const params = {
    ClientId: clientId,
    SecretHash: generateSecretHash(normalizedEmail, clientId, clientSecret),
    Username: normalizedEmail,
    ConfirmationCode: confirmationCode,
  };

  try {

    const command = new ConfirmSignUpCommand(params);
    await cognitoIdentityServiceProvider.send(command);
    

    const userData = await cognitoIdentityServiceProvider.send(
      new AdminGetUserCommand({
        UserPoolId: userPoolId,
        Username: normalizedEmail,
      })
    );

    const attributes = {};
    userData.UserAttributes.forEach(attr => {
      attributes[attr.Name] = attr.Value;
    });

    const isEmailVerified = attributes.email_verified === "true";
    const isPhoneVerified = attributes.phone_number_verified === "true";

   
    let update = { 
      user_confirmation: true,
      email: normalizedEmail
    };
    
    if (isEmailVerified) update.emailVerified = true;
    if (isPhoneVerified) update.mobileVerified = true;

  
    let user = await registerModel.findOneAndUpdate(
      { email: normalizedEmail },
      { $set: update },
      { new: true, session }
    );

    if (!user) {
      await session.abortTransaction();
      return res.status(404).json({ statusCode: 403, error: "User not found in records" });
    }

  
    try {
      const userdata = await registerModel.findOne({ _id: user._id })

      const emailOptions = createEmailOptions(
        userdata.name,
        normalizedEmail,
      );

      await sendEmail(emailOptions);

     

      await session.commitTransaction();
      return res.status(201).json({
        statusCode: 201,
        message: "User confirmed",
        email: normalizedEmail 
      });
    } catch (emailError) {
      await session.commitTransaction();
      return res.status(201).json({
        statusCode: 201,
        message: "Enrollment confirmed",
        email: normalizedEmail 
      });
    }

  } catch (error) {
    await session.abortTransaction();
    if (error.name === 'InvalidParameterException' && error.message.includes("already confirmed")) {

      try {
        let user = await registerModel.findOneAndUpdate(
          { email: normalizedEmail },
          { $set: { 
            user_confirmation: true,
            email: normalizedEmail 
          }},
          { new: true }
        );
        
        if (user) {
          return res.status(201).json({
            statusCode: 201,
            message: "User was already confirmed - records updated",
            email: normalizedEmail
          });
        }
        return res.status(404).json({ statusCode: 404, error: "User not found" });
      } catch (dbError) {
        return res.status(400).json({ error: dbError.message, statusCode: 400 });
      }
    }
    return res.status(400).json({ error: error.message, statusCode: 400 });
  } finally {
    session.endSession();
  }
};


export const resendConfirmationCode = async (req, res) => {
     const { email } = req.body

    const params = {
        ClientId: clientId,
        SecretHash: generateSecretHash(email, clientId, clientSecret),
        Username: email,
    }

    try {
        const command = new ResendConfirmationCodeCommand(params)
        const response = await cognitoIdentityServiceProvider.send(command)
        return res.status(200).json({ statusCode: 201, message: "Confirmation code resent successfully.", data: response })
    } catch (error) {
        return res.status(500).json({ statusCode : 500, error: error.message })
    }
}



export const uploadUserProfileImage = async (req, res) => {
  try {
    const sub = req.user?.sub

    if(!sub){
        return res.status(400).json({
            statusCode : 400,
            message : "UNauthorized",
            forceLogout : true
        })
    }
    if (!req.file) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "No file uploaded",
      });
    }

    


    const uniqueFilename = `${uuidv4()}${path.extname(req.file.originalname)}`;
    const params = {
      Bucket: process.env.S3_BUCKET_NAME,
      Key: `sales/profile/${uniqueFilename}`,
      Body: req.file.buffer,
      ContentType: req.file.mimetype,
    };

    await s3.send(new PutObjectCommand(params));

      const user = await registerModel.findOneAndUpdate(
          { cognito_sub: sub },
          { profile_img: uniqueFilename },
          { new: true, runValidators: true }
      );

    if (!user) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "User not found",
      });
    }

      let userObj = user.toObject();
      delete userObj.password;


    res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Profile image uploaded successfully",
      data: userObj,
    });
  } catch (error) {
    console.error("Error uploading profile image:", error);
    res.status(500).json({
      success: false,
      statusCode: 500,
      message: error.message,
    });
  }
};

// Verify Phone

export const sendOTPToPhone = async (req, res) => {
  try {
    const token = req.cookies.auth_token || req.headers.authorization?.split(' ')[1];
    const sub = req.user.sub
    if (!token) {
      throw new Error("No access token found. User is not logged in.");
    }

    const user = await registerModel.findOne({ cognito_sub: sub })
    const user_phone_number = user.phoneNumber
    if (!user_phone_number) {
      return res.status(400).json({
        statusCode: 400,
        status: "error",
        message: "Phone number is required"
      })
    }

    const command = new GetUserAttributeVerificationCodeCommand({
      AccessToken: token,
      AttributeName: "phone_number"
    })

    const response = await cognitoIdentityServiceProvider.send(command)
    if (response) {
      return res.status(201).json({
        statusCode: 201,
        message: "OTP sent successfully"
      })
    }
    return res.status(400).json({
      statusCode: 400,
      message: error.message
    })
  }
  catch (error) {
    return res.status(500).json({
      statusCode: 500,
      error: error.message
    })
  }
}

export const verify_mobile_number = async (req, res) => {
  const { otp } = req.body
  try {
    if (!otp) {
      return res.status(400).json({
        statusCode: 400,
        message: "OTP is required"
      })
    }
    const token = req.cookies.auth_token || req.headers.authorization?.split(' ')[1];
    const sub = req.user.sub
    if (!token) {
      throw new Error("No access token found. User is not logged in.");
    }

    const user = await registerModel.findOne({ cognito_sub: sub })
    if (!user) {
      return res.status(400).json({
        statusCode: 400,
        message: "No user details found"
      })
    }

    if (user.mobileVerified === true) {
      return res.status(400).json({
        statusCode: 400,
        message: "Mobile number is already verified"
      });
    }


    const command = new VerifyUserAttributeCommand({
      AccessToken: token,
      AttributeName: "phone_number",
      Code: otp
    });

    
    const response = await cognitoIdentityServiceProvider.send(command);
   

    user.mobileVerified = true;
    await user.save();

    return res.status(200).json({
      statusCode: 201,
      message: "Phone number verified successfully and updated in database",
    });




  } catch (error) {
    if(error.message.includes("Invalid verification code provided, please try again.")) {
      return res.status(400).json({
        statusCode: 400,
        message: "Invalid verification code provided"
      })
    }
    return res.status(500).json({
      statusCode: 500,
      error: error.message
    });
  }
}


// EMail verify

export const sendOTPToEmail = async (req, res) => {
  try {
    const token = req.cookies.auth_token || req.headers.authorization?.split(' ')[1];
    const sub = req.user.sub;

    if (!token) {
      throw new Error("No access token found. User is not logged in.");
    }

    const user = await registerModel.findOne({ cognito_sub: sub });
    const user_email = user?.email;

    if (!user_email) {
      return res.status(400).json({
        statusCode: 400,
        status: "error",
        message: "Email is required",
      });
    }

    const command = new GetUserAttributeVerificationCodeCommand({
      AccessToken: token,
      AttributeName: "email",
    });

    const response = await cognitoIdentityServiceProvider.send(command);

    if (response) {
      return res.status(201).json({
        statusCode: 201,
        message: "Email verification code sent successfully",
      });
    }

    return res.status(400).json({
      statusCode: 400,
      message: "Failed to send verification code",
    });

  } catch (error) {
    return res.status(500).json({
      statusCode: 500,
      error: error.message,
    });
  }
};


export const verify_email_address = async (req, res) => {
  const { otp } = req.body;

  try {
    if (!otp) {
      return res.status(400).json({
        statusCode: 400,
        message: "OTP is required",
      });
    }

    const token = req.cookies.auth_token || req.headers.authorization?.split(' ')[1];
    const sub = req.user.sub;

    if (!token) {
      throw new Error("No access token found. User is not logged in.");
    }

    const user = await registerModel.findOne({ cognito_sub: sub });

    if (!user) {
      return res.status(400).json({
        statusCode: 400,
        message: "No user details found",
      });
    }

    if (user.emailVerified === true) {
      return res.status(400).json({
        statusCode: 400,
        message: "Email is already verified",
      });
    }

    const command = new VerifyUserAttributeCommand({
      AccessToken: token,
      AttributeName: "email",
      Code: otp,
    });

    const response = await cognitoIdentityServiceProvider.send(command);

    user.emailVerified = true;
    await user.save();

    return res.status(200).json({
      statusCode: 201,
      message: "Email verified successfully and updated in database",
    });

  } catch (error) {
    if (error.message.includes("Invalid verification code provided")) {
      return res.status(400).json({
        statusCode: 400,
        message: "Invalid verification code provided",
      });
    }

    return res.status(500).json({
      statusCode: 500,
      error: error.message,
    });
  }
};