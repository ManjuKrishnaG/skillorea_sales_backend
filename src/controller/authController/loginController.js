import bcrypt from "bcryptjs"
import registerModel from "../../models/authModels/registerModel.js"
import { clientId, clientSecret, cognito_signing_url, cognitoIdentityServiceProvider, userPoolId } from "../../../config/cognito/userCognito.js"
import { AdminGetUserCommand, ConfirmForgotPasswordCommand, ForgotPasswordCommand, GlobalSignOutCommand, InitiateAuthCommand, ListUsersCommand, RespondToAuthChallengeCommand, RevokeTokenCommand } from "@aws-sdk/client-cognito-identity-provider"
import jwt from "jsonwebtoken";
import crypto from "crypto"
import axios from "axios";
import jwkToPem from 'jwk-to-pem';
import { v4 as uuidv4 } from "uuid";
import path from "path";
import s3 from "../../../utils/s3.js";
import { PutObjectCommand } from "@aws-sdk/client-s3";


const generateSecretHash = (username, clientId, clientSecret) => {
    return crypto
        .createHmac("sha256", clientSecret)
        .update(username + clientId)
        .digest("base64");
};


export const login = async (req, res) => {
    const { email, password } = req.body
    try {
        if (!email || !password) {
            return res.status(400).json({
                statusCode: 400,
                message: "Email and password is required"
            })
        }

        const user = await registerModel.findOne({
            email: email
        })

        if (!user) {
            return res.status(400).json({
                statusCode: 400,
                message: "User not Found"
            })
        }
        const isPasswordMatch = await bcrypt.compare(password, user.password);
        if (!isPasswordMatch) {
            return res.status(403).json({ status: "error", statusCode: 403, message: "Incorrect password" });
        }

        const params = {
            AuthFlow: "USER_PASSWORD_AUTH",
            ClientId: clientId,
            AuthParameters: {
                USERNAME: email,
                PASSWORD: password,
                SECRET_HASH: generateSecretHash(email, clientId, clientSecret)
            }
        };

    

          const command = new InitiateAuthCommand(params);
      const response = await cognitoIdentityServiceProvider.send(command);

          const decodedToken = jwt.decode(response.AuthenticationResult.AccessToken);
      const userId = decodedToken?.sub;
      if (!userId) return res.status(400).json({ statusCode: 401, message: "User ID not found" });

    const userObj = user.toObject();
    delete userObj.password;
     
       res.cookie("auth_token", response.AuthenticationResult.AccessToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        maxAge: 12 * 60 * 60 * 1000,
        path: '/'
      });

      const commonResponse = {
        tokens: {
          idToken: response.AuthenticationResult.IdToken,
          accessToken: response.AuthenticationResult.AccessToken,
          refreshToken: response.AuthenticationResult.RefreshToken
        }
      };

      return res.status(200).json({
        statusCode : 201,
        message : "Enrollment login successful",
        ...commonResponse,
        userDetails : {
            ...userObj
        }
      })
    } catch (error) {
        return res.status(500).json({
            statusCode : 500,
            message : "failed login",
            error : error.message
        })
    }
}

export const forgotPasswordSendOtp = async (req, res) => {
  const { email } = req.body;

  try {

    if(!email){
      return res.status(400).json({
        statusCode : 400,
        message : "email is required"
      })
    }
    let user = await registerModel.findOne({email : email});


    if (!user) {
      return res.status(400).json({
        statusCode: 400,
        message: "No user details found"
      });
    }

    if(!user.user_confirmation){
      return res.status(400).json({
        statusCode : 400,
        message : "User not verified"
      })
    }

    const command = new ForgotPasswordCommand({
      ClientId: clientId,
      Username: email,
      SecretHash: generateSecretHash(email, clientId, clientSecret)
    });

    const response = await cognitoIdentityServiceProvider.send(command);

    if (response) {
      return res.status(201).json({
        statusCode: 201,
        message: "OTP sent successfully"
      });
    }

    return res.status(400).json({
      statusCode: 400,
      message: "Failed to send OTP"
    });

  } catch (error) {
    return res.status(500).json({
      statusCode: 500,
      error: error.message
    });
  }
};


export const confirmForgotPassword = async (req, res) => {
  const { otp, email, newPassword, confirmPassword } = req.body;

  try {
    if (!otp || !email || !newPassword || !confirmPassword) {
      return res.status(400).json({
        statusCode: 400,
        message: "OTP, email and new password are required"
      });
    }

    if (newPassword.trim() !== confirmPassword.trim()) {
      return res.status(400).json({
        statusCode: 400,
        message: "New password and confirm password do not match"
      });
    }

    let user = await registerModel.findOne({ email: email });


    if (!user) {
      return res.status(400).json({
        statusCode: 400,
        message: "No user details found"
      });
    }

    const isSamePassword = await bcrypt.compare(newPassword, user.password);
    if (isSamePassword) {
      return res.status(400).json({
        statusCode: 400,
        message: "New password cannot be same as old password"
      });
    }

    const validatePassword = (password) => {
      const passwordPattern = /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[!@#$%^&*()_+={}\[\]|\\:;,.<>?/-]).{8,15}$/;
      return passwordPattern.test(password);
    };

    if (!validatePassword(newPassword)) {
      return res.status(400).json({
        statusCode: 400,
        message: "Password must be 8–15 characters long, include uppercase, lowercase, number, and special character."
      });
    }

    // Confirm password via Cognito
    const params = {
      ClientId: clientId,
      SecretHash: generateSecretHash(email, clientId, clientSecret),
      Username: email,
      ConfirmationCode: otp,
      Password: newPassword
    };

    const command = new ConfirmForgotPasswordCommand(params);
    const cognitoResponse = await cognitoIdentityServiceProvider.send(command);

    if (cognitoResponse) {
      const hashedPassword = await bcrypt.hash(newPassword, parseInt(process.env.BCRYPT_SALT_ROUNDS));

      // Update password in the appropriate collection
      user.password = hashedPassword;
      await user.save();

      return res.status(201).json({
        statusCode: 201,
        message: "Password changed successfully"
      });
    }

    return res.status(400).json({
      statusCode: 400,
      message: "Failed to reset password"
    });

  } catch (error) {

    if (error.name === "CodeMismatchException") {
    return res.status(400).json({
      statusCode: 403,
      message: "Invalid verification code provided."
    });
  }

  if (error.name === "ExpiredCodeException") {
    return res.status(400).json({
      statusCode: 403,
      message: "The verification code has expired."
    });
  }

  if (error.name === "InvalidParameterException") {
    return res.status(400).json({
      statusCode: 403,
      message: "Invalid parameters. Please check the input values."
    });
  }
    return res.status(500).json({
      statusCode: 500,
      error: error.message
    });
  }
};

// Passwordless SIGN IN

export const login_with_otp = async (req, res) => {
  const { phoneNumber } = req.body;

  if (!phoneNumber) {
    return res.status(400).json({
      statusCode: 400,
      message: "Phone number is required"
    });
  }


  const isExistingUser = await registerModel.findOne({
    phoneNumber : {
      $in : [phoneNumber, `+91${phoneNumber}`]
    }
  })

  if(!isExistingUser) {
    return res.status(404).json({
      statusCode: 404,
      message: "User not found. Please register first."
    })
  }

   if (isExistingUser.user_confirmation !== true) {
      return res.status(423).json({
        status: "error",
        statusCode: 423,
        message: "Please Verify Your Identity, to continue",
      });
    }


  try {
    // Standardize phone number format (E.164)
    const formattedPhone = phoneNumber.startsWith('+')
      ? phoneNumber
      : `+91${phoneNumber.replace(/^0+/, '')}`;


    // STEP 1: Find actual Cognito username by phone_number
    const listUsersResponse = await cognitoIdentityServiceProvider.send(
      new ListUsersCommand({
        UserPoolId: userPoolId,
        Filter: `phone_number = "${formattedPhone}"`
      })
    );

    if (
      !listUsersResponse.Users ||
      listUsersResponse.Users.length === 0
    ) {
      return res.status(404).json({
        statusCode: 404,
        message: "User not found. Please register first."
      });
    }

    const actualUsername = isExistingUser.cognito_sub

    // STEP 2: Confirm phone is verified
    const userData = await cognitoIdentityServiceProvider.send(
      new AdminGetUserCommand({
        UserPoolId: userPoolId,
        Username: actualUsername
      })
    );
    

    const phoneVerified = userData.UserAttributes.find(
      attr => attr.Name === 'phone_number_verified' && attr.Value === 'true'
    );

    if (!phoneVerified) {
      return res.status(403).json({
        statusCode: 403,
        message: "Phone number not verified. Please complete verification first."
      });
    }

    // STEP 3: Initiate OTP login flow
    const response = await cognitoIdentityServiceProvider.send(
      new InitiateAuthCommand({
        AuthFlow: "CUSTOM_AUTH",
        ClientId: clientId,
        AuthParameters: {
          USERNAME: actualUsername,
          SECRET_HASH: generateSecretHash(actualUsername, clientId, clientSecret)
        }
      })
    );

    return res.status(200).json({
      statusCode: 201,
      message: "OTP sent Successfully! Kindly check your mobile.",
      session: response.Session,
      username : actualUsername
    });

  } catch (error) {

    if (error.name === 'UserNotFoundException') {
      return res.status(404).json({
        statusCode: 404,
        message: "User not found. Please register first."
      });
    }

    return res.status(500).json({
      statusCode: 500,
      message: "Error initiating OTP flow",
      error: error.message
    });
  }
};


export const respond_to_otp = async (req, res) => {
  const { username, session, otp } = req.body;

  if(!username){
    return res.status(404).json({
      statusCode: 404,
      message: "Username is required"
    })
  }
  if(!session){
    return res.status(404).json({
      statusCode: 404,
      message: "Session is required"
    })
  }
  if(!otp){
    return res.status(404).json({
      statusCode: 404,
      message: "OTP is required"
    })
  }
  if(typeof otp !== "string"){
    return res.status(404).json({
      statusCode: 404,
      message: "OTP must be a string"
    })
  }

  if(/^[0-9]{6}$/.test(otp) === false){
    return res.status(404).json({
      statusCode: 404,
      message: "OTP must be 6 digits"
    })
  }

  let user =
      (await registerModel.findOne({ cognito_sub: username }))
    if (!user) {
      return res.status(404).json({ status: "error", statusCode: 403, message: "Invalid email" });
    }

  
  try {
   const params = {
      ClientId: clientId,
      Session: session,
      ChallengeName: "CUSTOM_CHALLENGE",
      ChallengeResponses: {
        USERNAME: username,
        ANSWER: otp,
        SECRET_HASH: generateSecretHash(username, clientId, clientSecret), // Must be inside ChallengeResponses
      },
  }; 

    const command = new RespondToAuthChallengeCommand(params)
    const response = await cognitoIdentityServiceProvider.send(command)
    if(!response.AuthenticationResult){
       return res.status(403).json({
      statusCode: 403,
      message: "Incorrect OTP. Please try again.",
      session : response?.Session
    })
    }
   
    const decodedToken = jwt.decode(response.AuthenticationResult.AccessToken)
    const userId = decodedToken?.sub
    if (!userId) return res.status(404).json({ statusCode: 404, message: "User ID not found" });



    res.cookie("auth_token", response.AuthenticationResult.AccessToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge: 12 * 60 * 60 * 1000,
      path: '/'
    });

    res.cookie("refreshToken", response.AuthenticationResult.RefreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: '/'
    });

    const commonResponse = {
      tokens: {
        idToken: response.AuthenticationResult.IdToken,
        accessToken: response.AuthenticationResult.AccessToken,
        refreshToken: response.AuthenticationResult.RefreshToken
      }
    };

    const userObj = user.toObject();
    delete userObj.password;


   
    return res.status(200).json({
      status: "success",
      statusCode: 201,
      message: "Login Successful",
      ...commonResponse,
      userDetails : {
            ...userObj
        }
    });
    }
   catch (error) {
   const message = error.message || "Session expired, opt for new OTP";
    const code = error.name || error.code;

    if (message === "Incorrect OTP. Please try again.") {
      return res.status(403).json({ statusCode: 403, message });
    }

    if (
      code === "NotAuthorizedException" ||
      code === "ExpiredCodeException" ||
      code === "InvalidParameterException" ||
      code === "CodeMismatchException"
    ) {
      return res.status(400).json({
        statusCode: 400,
        message,
      });
    }

    return res.status(500).json({
      statusCode: 500,
      message,
      error: error.message,
    });
  }
  }



  export const getUserStatus = async (req, res) => {
  try {
    const token = req.cookies.auth_token || req.headers.authorization?.split(' ')[1];
    if (!token) {
      return res.status(401).json({
        statusCode: 401,
        forceLogout: true,
        message: "No access token found. User is not logged in."
      });
    }

    const sub = req.user.sub;
    if (!sub) {
      console.log("No sub provided in getUserStatus");
      return res.status(401).json({
        statusCode: 401,
        forceLogout: true,  
        message: "Invalid user identification"
      });
    }

    // Check student
    const user = await registerModel.findOne({ cognito_sub: sub })

    if (user) {
      let profileImageUrl = null;

      if (user.profile_img) {
        // Case when full URL is already stored
        profileImageUrl = user.profile_img.startsWith("http")
          ? user.profile_img
          : `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/profile/${user.profile_img}`;
      } else if (user.profile_img) {
        // Fallback to reference key
        profileImageUrl = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/profile/${user.profile_img}.png`;
      }


          const userObj = user.toObject();
    delete userObj.password;


      return res.status(200).json({
        statusCode: 201,
        message: "User profile retrieved successfully",
         userDetails : {
            ...userObj
        }
      });
    }

    // Check super admin
    const superAdmin = await SuperAdmin.findOne({ cognito_sub: sub })
      .populate("role_id", "role_name");

    if (superAdmin) {
      return res.status(200).json({
        statusCode: 201,
        message: "Super admin profile retrieved successfully",
        userDetails: {
          id: superAdmin._id,
          role: superAdmin.role_id?.role_name || 'super_admin',
          role_id : superAdmin.role_id?._id || null,
          name: superAdmin.superadminname,
          email: superAdmin.email,
          mobile: superAdmin.mobile_number,
          profile_image: superAdmin?.profile_image || null,
          // Add other super admin-specific fields as needed
        }
      });
    }

    // Check parent
    const parent = await Admin.findOne({ cognito_sub: sub })
      .populate("role_id", "role_name");

    if (parent) {
      let profileImageUrl = null;



      return res.status(201).json({
        statusCode: 201,
        message: "Parent retrieved successfully",
        userDetails: {
          _id: parent._id,
          role: parent.role_id?.role_name || 'Parent',
          name: parent.adminname,
          email: parent.email,
          mobile: parent.phone_number,
       
        
        }
      });
    }

    // If no user type found
    return res.status(404).json({
      statusCode: 404,
      forceLogout  : true,
      message: "User not found in any role category"
    });

  } catch (error) {
    console.error("Error in getUserStatus:", error);
    return res.status(500).json({
      statusCode: 500,
      forceLogout : true,
      message: "Internal server error",
      error: error.message
    });
  }
};


export const newUpdateEnrollentProfileImage = async (req, res) => {
  try {
    // Check if file is uploaded
    if (!req.file) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "No file uploaded",
      });
    }

    const { id } = req.body;

    // Check if id is present
    if (!id) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Student ID is required",
      });
    }

    const uniqueFilename = `${uuidv4()}${path.extname(req.file.originalname)}`;

    const params = {
      Bucket: process.env.S3_BUCKET_NAME,
      Key: `profile/${uniqueFilename}`,
      Body: req.file.buffer,
      ContentType: req.file.mimetype,
    };

    await s3.send(new PutObjectCommand(params));

    // Save to DB
    const enrollment = await registerModel.findByIdAndUpdate(
      id,
      { profile_img: uniqueFilename },
      { new: true }
    );

    if (!enrollment) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Student not found",
      });
    }

    const imageUrl = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/profile/${uniqueFilename}`;

    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Profile image uploaded successfully",
      // data: {
      //   ...student._doc,
      //   student_profile_img_url: imageUrl,
      // },
    });
  } catch (error) {
    console.error("Error uploading profile image:", error);
    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: error.message || "Internal server error",
    });
  }
};


export const logout = async (req, res) => {
  try {
    const token = req.cookies.auth_token || req.headers.authorization?.split(' ')[1];

    if (!token) {
      return res.status(400).json({
        statusCode: 400,
        status: "error",
        forceLogout: true,
        message: "Token is required to log out.",
      });
    }

    // Verify token
    const decoded = jwt.decode(token, { complete: true });
    if (!decoded || !decoded.header || !decoded.header.kid) {
      return res.status(401).json({ message: "Invalid token format" });
    }

    const response = await axios.get(`${cognito_signing_url}/.well-known/jwks.json`);
    const keys = response.data.keys;
    const key = keys.find((k) => k.kid === decoded.header.kid);

    if (!key) {
      return res.status(401).json({ statusCode : 401, forceLogout: true, message: "Invalid token signature" });
    }


    // Convert JWK to PEM and verify token
    const pem = jwkToPem(key);
    const verified = jwt.verify(token, pem, { algorithms: ["RS256"] });




    try {
      const command = new GlobalSignOutCommand({ AccessToken: token });
      await cognitoIdentityServiceProvider.send(command);
    } catch (error) {
      console.error("GlobalSignOutCommand Error:", error);
    }

   



    // Clear cookies
    res.clearCookie("auth_token", {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      path: "/"
    });



    return res.status(201).json({
      statusCode: 201,
      status: "success",
      message: "Logout successful",
    });

  } catch (error) {
    console.error("Logout Error:", error);
    res.status(500).json({
      statusCode: 500,
      status: "error",
      message: error.message,
    });
  }
};