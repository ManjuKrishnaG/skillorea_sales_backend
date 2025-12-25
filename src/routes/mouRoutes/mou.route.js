import express from "express"
import { createMoU, dashboard_widgets, getAddedVendorMou, getVendorById, listvendors, previewMOUPdf } from "../../controller/mou/mou.controller.js"
import { upload } from "../../middleware/uploadMiddleware.js"
import { verifyToken } from "../../middleware/authMiddleware.js"

const router = express.Router()

router.post("/create", upload.none(), verifyToken, createMoU)

router.post("/pdf_preview", upload.none(), previewMOUPdf)

router.post("/listvendormou", upload.none(), listvendors)

router.post("/get_vendor_by_id", upload.none(), getVendorById)

router.get("/getAddedVendorMou", upload.none(), verifyToken, getAddedVendorMou)

router.get("/dashboard_widgets", upload.none(), verifyToken, dashboard_widgets)


export default router

