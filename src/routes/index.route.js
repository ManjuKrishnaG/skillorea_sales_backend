import express from "express"
import registerRoutes from './authRoutes/registerRoutes.js'
import mouRoutes from "./mouRoutes/mou.route.js"
import profileRoutes from "./profileRoutes/profile.route.js"

const router = express.Router()

router.use("/auth", registerRoutes)
router.use("/mou", mouRoutes)
router.use("/profile", profileRoutes)

export default router