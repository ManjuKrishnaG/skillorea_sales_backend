import multer from "multer";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import dotenv from "dotenv";

dotenv.config();

// S3 client configuration
const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

// Helper function to determine S3 subfolder based on field name
const getSubfolder = (fieldname) => {
  switch (fieldname) {
    case "aadhaar_image_front":
      return "subscription/aadhar_front";
    case "aadhaar_image_back":
      return "subscription/aadhar_back";
    case "pan_image_front":
      return "subscription/pan_front";
    case "pan_image_back":
      return "subscription/pan_back";
    case "student_profile_img":
      return "profile/";
    case "academy_images":
      return "subscription/academy_images";
    default:
      throw new Error(
        "Invalid field name. Only Aadhaar, PAN, and profile images are allowed."
      );
  }
};

// Multer memory storage
const storage = multer.memoryStorage();

// Allowed mimetypes
const fileFilter = (req, file, cb) => {
  const allowedFields = [
    "aadhaar_image_front",
    "aadhaar_image_back",
    "user_profile_img",
    "pan_image_front",
    "pan_image_back",
    "student_profile_img",
    "doctor_profile_img",
    "cover_image",
    "inner_image",
    "audio",
    "transcript_image",
    "teacher_profile_image",
    "category_image",
    "subcategory_image",
    "club_image",
    "speciality_icon",
    "academy_images",
    "profile_image",
    "voice_model_image",
    "file",
    "question_answerFiles",
    "mind_2_matter"
  ];
  const allowedImageTypes = ["image/jpeg", "image/png", "image/jpg"];
  const allowedAudioTypes = ["audio/mpeg", "audio/wav", "audio/mp3"];
  const allowedVideoTypes = ["video/mp4"];

  if (!allowedFields.includes(file.fieldname)) {
    return cb(
      new Error("Invalid field name. Only specified fields are allowed.")
    );
  }

  if (
    allowedImageTypes.includes(file.mimetype) ||
    allowedAudioTypes.includes(file.mimetype) ||
    allowedVideoTypes.includes(file.mimetype)
  ) {
    cb(null, true);
  } else {
    cb(
      new Error(
        "Invalid file type. Only JPG, JPEG, PNG, MP3, WAV, and MP4 are allowed."
      )
    );
  }
};

// Upload file to S3
const uploadToS3 = async (file, subfolder) => {
  console.log("bucket uplaoding")
  const uniqueFilename = `${uuidv4()}${path.extname(file.originalname)}`;
  const params = {
    Bucket: process.env.S3_BUCKET_NAME,
    Key: `${subfolder}/${uniqueFilename}`,
    Body: file.buffer,
    ContentType: file.mimetype,
  };

  try {
    const command = new PutObjectCommand(params);
    await s3.send(command);
    return uniqueFilename;
  } catch (error) {
    console.error("Error uploading to S3:", error);
    throw error;
  }
};

// Multer setup
const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 500 * 1024 * 1024 }, // 500 MB
});

// Middleware to handle upload + S3 upload
const processUploads = async (req, res, next) => {
  try {
    if (!req.files) {
      throw new Error("No files uploaded.");
    }

    const uploadedFiles = {};
    const files = req.files;

    for (const fileField of Object.keys(files)) {
      const subfolder = getSubfolder(fileField);

      const uploadedFieldFiles = await Promise.all(
        files[fileField].map(async (file) => {
          const uniqueFilename = await uploadToS3(file, subfolder);
          return uniqueFilename;
        })
      );

      uploadedFiles[fileField] =
        uploadedFieldFiles.length === 1
          ? uploadedFieldFiles[0]
          : uploadedFieldFiles;
    }

    req.uploadedFiles = uploadedFiles;
    next();
  } catch (error) {
    console.error("Error in processing uploads:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export { upload, processUploads };