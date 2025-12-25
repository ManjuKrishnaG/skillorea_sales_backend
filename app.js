import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import connectDB from "./db.config/connectDB.js";
import bodyParser from "body-parser";
import cookieParser from "cookie-parser";
import {LOG as logger} from "./utils/logger.js"
import router from "./src/routes/index.route.js";
import http from "http";
 
dotenv.config();
 
const app = express();
 const server = http.createServer(app);
// Middleware
// app.use(cors());
const getAllowedOrigins = () => {
  const origins = [
    process.env.FRONTEND_URL,                        // Main website (non-www)
    process.env.FRONTEND_URL_WWW,                    // Main website (www)
    process.env.FRONTEND_URL_DEV,                    // Dev URL (optional)
    process.env.FRONTEND_URL_DOCTOR_WWW,             // Doctor portal (www)
    process.env.FRONTEND_URL_VENDOR_WWW,   
    process.env.FRONTEND_URL_CRM_WWW,  
    process.env.SKILLOREA_PARENT_DASHBOARD_WWW,              // Vendor portal (www)
    "http://localhost:5174",                         // Local for doctor portal
    "http://localhost:5175",  
    "http://localhost:5173"                       // Local for vendor portal
  ]
  .filter(Boolean) // Remove undefined/null
  .map(origin => origin.trim()) // Remove whitespace
  .filter(origin => origin.length > 0); // Remove empty strings

  return origins;
};

const allowedOrigins = getAllowedOrigins();

app.use(cors({
  origin: (origin, callback) => {
   
    if (!origin) {

      return callback(null, true);
    }
    
    const isAllowed = allowedOrigins.includes(origin);
    
    if (isAllowed) {

      callback(null, true);
    } else {
  
      callback(new Error(`Not allowed by CORS: ${origin}`));
    }
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "Cookie", "Cache-Control"],
  exposedHeaders: ["Set-Cookie"],
  maxAge: 86400,
  optionsSuccessStatus: 200
}));


app.use(express.json());

app.use(bodyParser.json());    

app.use(bodyParser.urlencoded({ extended: true })); 

// Use cookie-parser middleware
app.use(cookieParser());

// Routes
app.use("/api", router)
 
// Start Server
const PORT = process.env.PORT || 3000;
connectDB().then(() => {
  app.listen(PORT, () => logger.info(`Server running on port ${PORT}`));
});
 
 