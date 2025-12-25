import mongoose from "mongoose";
import VendorMou from "../../models/mouModels/mou.model.js";
import { vendorCognitoIdentityServiceProvider, vendorUserPoolId } from "../../../config/cognito/vendorCognito.js";
import { AdminCreateUserCommand, AdminDeleteUserCommand, AdminSetUserPasswordCommand } from "@aws-sdk/client-cognito-identity-provider";
import registerModel from "../../models/authModels/registerModel.js";
import { sendEmail } from "../../../utils/sendEmail.js";
import axios from "axios";
import FormData from "form-data";
import moment from "moment";

const API_ENDPOINT = process.env.SKILLOREA_BACKEND_URL


const RegisterMoU = async ({
  date,
  sports_type,
  // organization,
  academy_name,
  signingAuthority_Name,
  designation,
  mobile_number,
  address,
  refered_by_name,
  refered_by_academyname,
  user_id,
  email,
}) => {
  try {
    const response = await axios.post(
      `${API_ENDPOINT}/api/vendormou/createmou`,
      {
        date,
        sports_type,
        // organization,
        academy_name,
        signingAuthority_Name,
        designation,
        mobile_number,
        address,
        refered_by_name,
        refered_by_academyname,
        user_id,
        email:email?.toLowerCase(),
      },
      {
        headers: { "Content-Type": "application/json" },
      }
    );

    return {
      statusCode: response.status,
      ...response.data,
    };
  } catch (error) {
    if (error.response) {
      return {
        statusCode: error.response?.status,
        ...error.response.data,
      };
    } else {
      return {
        statusCode: 500,
        message: error.message || "Internal request error",
      };
    }
  }
};



const previewPDF = async (date,
  organization,
  academy_name,
  signingAuthority_Name,
  designation,
  mobile_number,
  address,
  email) => {
  try {
    const response = await axios.post(
      `${API_ENDPOINT}/api/previewPdf`,
      {
        date,
        organization,
        academy_name,
        signingAuthority_Name,
        designation,
        mobile_number,
        address,
        email
      },
      {
        headers: {
          "Content-Type": "application/json"
        }
      }
    )

    return {
      statusCode: response.status,
      ...response.data
    }
  } catch (error)
   {
    if (error.response)
       {
      return {
        statusCode: error.response?.status,
        ...error.response.data
      }
    } else {
      
      return {
        statusCode: 500,
       
        message: error.message || "Internal request error"
      }
    }
  }
}



export const createMoU = async (req, res) => {
  const sub = req.user?.sub;

  if (!sub) {
    return res.status(401).json({
      statusCode: 401,
      forceLogout: true,
      message: "Unauthorized: User ID not found",
    });
  }

  const user = await registerModel
    .findOne({ cognito_sub: sub })
    .select("_id firstName lastName email");

  if (!user) {
    return res.status(404).json({
      statusCode: 404,
      message: "User not found",
    });
  }

  const {
    date,
    sports_type,
    // organization,
    academy_name,
    signingAuthority_Name,
    designation,
    mobile_number,
    address,
    refered_by_name,
    refered_by_academyname,
    email,
  } = req.body;


  if (
    !date ||
    !sports_type ||
    // !organization ||
    !academy_name ||
    !signingAuthority_Name ||
    !designation ||
    !mobile_number ||
    !address ||
    // !refered_by_name ||
    !email
  ) {
    return res.status(400).json({
      statusCode: 400,
      message: "All fields are required",
    });
  }

  try {
    const Mou = await RegisterMoU({
      date,
      sports_type,
      // organization,
      academy_name,
      signingAuthority_Name,
      designation,
      mobile_number,
      address,
      refered_by_name,
      refered_by_academyname,
      user_id: user?._id,
      email,
    });


    return res.status(Mou.statusCode).json(Mou);
  } catch (error) {
    return res.status(500).json({
      statusCode: 500,
      message: "Internal server error",
      error: error.message,
    });
  }
};

export const previewMOUPdf = async (req, res) => {
  const {
    date,
    organization,
    academy_name,
    signingAuthority_Name,
    designation,
    mobile_number,
    address,
    email,
  } = req.body;


  const requiredFields = ['date', 'organization', 'academy_name', 'signingAuthority_Name',
    'designation', 'mobile_number', 'address', 'email'];
  const missingFields = requiredFields.filter(field => !req.body[field]);

  if (missingFields.length > 0) {
    return res.status(400).json({
      statusCode: 400,
      message: 'Missing required fields.',
      missingFields
    });
  }

  const [day, month, year] = date.split('-');
  if (!day || !month || !year) {
    return res.status(400).json({
      statusCode: 400,
      message: 'Invalid date format. Please use DD-MM-YYYY format.'
    });
  }


  try {
    const createPreviewPdf = await previewPDF(date,
      organization,
      academy_name,
      signingAuthority_Name,
      designation,
      mobile_number,
      address,
      email)


    return res.status(createPreviewPdf.statusCode).json(createPreviewPdf)
  } catch (error) {
    return res.status(500).json({
      statusCode: 500,
      message: "Internal server error",
      error: error.message
    })
  }
}


export const listvendors = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.body || {};

    const query = search
      ? { academy_name: { $regex: search, $options: "i" } }
      : {};

    const totalRecords = await VendorMou.countDocuments(query);

    const vendorMouList = await VendorMou.find(query)
      .populate("user_id", "_id firstName lastName")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    const formattedList = vendorMouList.map((mou) => {
      const mouObj = mou.toObject();

      // Remove password
      delete mouObj.password;

      // Format date if it's in DD-MM-YYYY format
      if (mouObj.date && typeof mouObj.date === "string") {
        const [day, month, year] = mouObj.date.split("-");
        if (day && month && year) {
          const parsedDate = new Date(`${year}-${month}-${day}`);
          if (!isNaN(parsedDate)) {
            mouObj.date = parsedDate.toISOString().split("T")[0];
          }
        }
      }

      // Add sales_user_name
      mouObj.sales_user_name = mouObj.user_id?.firstName || "";

      return mouObj;
    });

    res.status(200).json({
      statusCode: 201,
      message: "Vendor MOU list fetched successfully",
      data: formattedList,
      pagination: {
        totalRecords,
        currentPage: Number(page),
        totalPages: Math.ceil(totalRecords / limit),
        recordsPerPage: Number(limit),
        hasNextPage: page * limit < totalRecords,
        hasPreviousPage: page > 1
      }
    });
  } catch (error) {
    res.status(500).json({
      statusCode: 500,
      message: "Internal server error",
      error: error.message
    });
  }
};




export const getVendorById = async (req, res) => {
  try {
    const { id } = req.body;

    if (!id) {
      return res.status(400).json({
        statusCode: 400,
        message: "Vendor ID is required",
      });
    }

    const vendor = await VendorMou.findById(id).select(
      "date academy_name signingAuthority_Name mobile_number email user_id address designation organization refered_by_name refered_by_academyname"
    );

    if (!vendor) {
      return res.status(404).json({
        statusCode: 404,
        message: "Vendor not found",
      });
    }

    let datePart = "", monthPart = "", yearPart = "";

    // Handle string date like "27-10-2025"
    if (typeof vendor.date === "string" && vendor.date.includes("-")) {
      const [day, month, year] = vendor.date.split("-");
      if (day && month && year) {
        datePart = day.padStart(2, '0');
        monthPart = month.padStart(2, '0');
        yearPart = year;
      }
    } else if (vendor.date instanceof Date && !isNaN(vendor.date)) {
      // fallback for Date type
      const dateObj = new Date(vendor.date);
      datePart = dateObj.getDate().toString().padStart(2, '0');
      monthPart = (dateObj.getMonth() + 1).toString().padStart(2, '0');
      yearPart = dateObj.getFullYear().toString();
    }

    const formattedVendor = {
      date: datePart,
      month: monthPart,
      year: yearPart,
      academy_name: vendor.academy_name,
      signingAuthority_Name: vendor.signingAuthority_Name,
      designation: vendor.designation,
      organization: vendor.organization,
      mobile_number: vendor.mobile_number,
      email: vendor.email,
      address: vendor.address,
      refered_by_name: vendor.refered_by_name || "",
      refered_by_academyname: vendor.refered_by_academyname,
      user_id: vendor.user_id?._id,
    };

    return res.status(200).json({
      statusCode: 201,
      message: "Vendor MoU fetched successfully",
      data: formattedVendor,
    });
  } catch (error) {
    return res.status(500).json({
      statusCode: 500,
      message: "Internal server error",
      error: error.message,
    });
  }
};




export const getAddedVendorMou = async (req, res) => {
  const sub = req.user?.sub;
  if (!sub) {
    return res.status(401).json({
      statusCode: 401,
      forceLogout: true,
      message: "Unauthorized: User ID not found",
    });
  }

  const { date, month, year } = req.query;

  try {
    const user = await registerModel
      .findOne({ cognito_sub: sub })
      .select("_id firstName lastName email");

    if (!user) {
      return res.status(404).json({
        statusCode: 404,
        message: "User not found",
      });
    }

    const mouModels = mongoose.model("vendor_mou");

    // Build filter
    const filter = { user_id: user._id };


    if (date) {
      const parsedDate = moment(date, [
        "DD-MM-YYYY",
        "DD/MM/YYYY",
        "YYYY-MM-DD",
        "YYYY/MM/DD",
        "MM-DD-YYYY",
        "MM/DD/YYYY",
      ], true);

      if (parsedDate.isValid()) {
        const normalizedDate = parsedDate.format("YYYY-MM-DD");
        filter.date = normalizedDate;
      } else {
        return res.status(400).json({
          statusCode: 400,
          message: "Invalid date format. Please use dd-mm-yyyy, dd/mm/yyyy, yyyy-mm-dd, etc.",
        });
      }
    }


    if (month) {
      const monthMap = {
        jan: "01",
        feb: "02",
        mar: "03",
        apr: "04",
        may: "05",
        jun: "06",
        jul: "07",
        aug: "08",
        sep: "09",
        oct: "10",
        nov: "11",
        dec: "12",
      };

      const monthNum = monthMap[month.toLowerCase()];
      if (!monthNum) {
        return res.status(400).json({
          statusCode: 400,
          message: "Invalid month format. Use Jan, Feb, etc.",
        });
      }

      filter.date = { $regex: `-${monthNum}-` }; // matches yyyy-mm-dd
    }

    if (year) {
      if (!/^\d{4}$/.test(year)) {
        return res.status(400).json({
          statusCode: 400,
          message: "Invalid year format. Use yyyy (e.g., 2025)",
        });
      }

      filter.date = filter.date
        ? { $regex: `^${year}.*${filter.date.$regex || ""}` }
        : { $regex: `^${year}-` };
    }

    const registeredVendors = await mouModels.find(filter);

    if (!registeredVendors || registeredVendors.length === 0) {
      return res.status(404).json({
        statusCode: 404,
        message: "No MoU found for this user",
        data: []
      });
    }
    const totalCount = registeredVendors?.length;
    return res.status(201).json({
      statusCode: 201,
      message: "MoU fetched successfully",
      data: { registeredVendors, totalCount },
    });
  } catch (error) {
    return res.status(500).json({
      statusCode: 500,
      message: "Internal server error",
      error: error.message,
    });
  }
};


// export const dashboard_widgets = async (req, res) => {
//   const sub = req.user?.sub;
//   if (!sub) {
//     return res.status(401).json({
//       statusCode: 401,
//       forceLogout: true,
//       message: "Unauthorized: User ID not found",
//     });
//   }

//   try {
//     const user = await registerModel
//       .findOne({ cognito_sub: sub })
//       .select("_id firstName lastName email");

//     if (!user) {
//       return res.status(404).json({
//         statusCode: 404,
//         message: "User not found",
//       });
//     }

//     const mouModels = mongoose.model("vendor_mou");

//     // Dates
//     const today = moment().format("YYYY-MM-DD");
//     const yesterday = moment().subtract(1, "days").format("YYYY-MM-DD");

//     const currentMonth = moment().format("YYYY-MM");
//     const prevMonth = moment().subtract(1, "months").format("YYYY-MM");

//     const currentYear = moment().format("YYYY");
//     const prevYear = moment().subtract(1, "years").format("YYYY");

//     // Queries
//     const [
//       todayCount,
//       yesterdayCount,
//       monthCount,
//       prevMonthCount,
//       yearCount,
//       prevYearCount,
//       totalCount,
//     ] = await Promise.all([
//       mouModels.countDocuments({ user_id: user._id, date: today }),
//       mouModels.countDocuments({ user_id: user._id, date: yesterday }),
//       mouModels.countDocuments({ user_id: user._id, date: { $regex: `^${currentMonth}-` } }),
//       mouModels.countDocuments({ user_id: user._id, date: { $regex: `^${prevMonth}-` } }),
//       mouModels.countDocuments({ user_id: user._id, date: { $regex: `^${currentYear}-` } }),
//       mouModels.countDocuments({ user_id: user._id, date: { $regex: `^${prevYear}-` } }),
//       mouModels.countDocuments({ user_id: user._id }),
//     ]);

//     // Progress Calculation function
//     // Progress Calculation function
//     const calcProgress = (current, previous) => {
//       if (previous === 0 && current === 0) return 0;
//       if (previous === 0) return 100; // full growth if no previous data
//       const progress = ((current - previous) / previous) * 100;
//       return progress < 0 ? 0 : progress.toFixed(2);
//     };


//     const progress = {
//       todayProgress: calcProgress(todayCount, yesterdayCount),
//       monthProgress: calcProgress(monthCount, prevMonthCount),
//       yearProgress: calcProgress(yearCount, prevYearCount),
//     };

//     return res.status(201).json({
//       statusCode: 201,
//       message: "MoU stats fetched successfully",
//       data: {
//         todayCount,
//         monthCount,
//         yearCount,
//         totalCount,
//         progress,
//       },
//     });
//   } catch (error) {
//     return res.status(500).json({
//       statusCode: 500,
//       message: "Internal server error",
//       error: error.message,
//     });
//   }
// };




export const dashboard_widgets = async (req, res) => {
  const sub = req.user?.sub;
  if (!sub) {
    return res.status(401).json({
      statusCode: 401,
      forceLogout: true,
      message: "Unauthorized: User ID not found",
    });
  }

  try {
    const user = await registerModel
      .findOne({ cognito_sub: sub })
      .select("_id firstName lastName email");

    if (!user) {
      return res.status(404).json({
        statusCode: 404,
        message: "User not found",
      });
    }

    // Date handling
    const today = moment();
    const yesterday = moment().subtract(1, "days");
    const currentMonth = moment().format("MM");
    const prevMonth = moment().subtract(1, "months").format("MM");
    const currentYear = moment().format("YYYY");
    const prevYear = moment().subtract(1, "years").format("YYYY");

    // Helper: generate regex patterns to match both date formats
    const getDatePatterns = (date) => {
      const ymd = date.format("YYYY-MM-DD");
      const dmy = date.format("DD-MM-YYYY");
      return [new RegExp(`^${ymd}$`), new RegExp(`^${dmy}$`)];
    };

    const getMonthPatterns = (month, year) => [
      new RegExp(`^${year}-${month}-`),
      new RegExp(`^\\d{2}-${month}-${year}`),
    ];

    const getYearPatterns = (year) => [
      new RegExp(`^${year}-`),
      new RegExp(`-${year}$`),
    ];

    // Run all queries in parallel
    const [
      todayCount,
      yesterdayCount,
      monthCount,
      prevMonthCount,
      yearCount,
      prevYearCount,
      totalCount,
    ] = await Promise.all([
      VendorMou.countDocuments({ date: { $in: getDatePatterns(today) } }),
      VendorMou.countDocuments({ date: { $in: getDatePatterns(yesterday) } }),
      VendorMou.countDocuments({ date: { $in: getMonthPatterns(currentMonth, currentYear) } }),
      VendorMou.countDocuments({ date: { $in: getMonthPatterns(prevMonth, prevYear) } }),
      VendorMou.countDocuments({ date: { $in: getYearPatterns(currentYear) } }),
      VendorMou.countDocuments({ date: { $in: getYearPatterns(prevYear) } }),
      VendorMou.countDocuments(),
    ]);

    // Calculate progress percentage + direction
    const calcProgress = (current, previous) => {
      if (previous === 0 && current === 0) return { percent: 0, direction: "neutral" };
      if (previous === 0 && current > 0) return { percent: 100, direction: "up" };
      const diff = ((current - previous) / previous) * 100;
      return {
        percent: Math.abs(diff).toFixed(2),
        direction: diff > 0 ? "up" : diff < 0 ? "down" : "neutral",
      };
    };

    const todayProgress = calcProgress(todayCount, yesterdayCount);
    const monthProgress = calcProgress(monthCount, prevMonthCount);
    const yearProgress = calcProgress(yearCount, prevYearCount);

    return res.status(200).json({
      statusCode: 200,
      status: "success",
      message: "Vendor MoU stats fetched successfully",
      data: {
        totalCount,
        todayCount,
        monthCount,
        yearCount,
        progress: {
          today: {
            value: `${todayProgress.direction === "down" ? "-" : "+"}${todayProgress.percent}%`,
            direction: todayProgress.direction,
          },
          month: {
            value: `${monthProgress.direction === "down" ? "-" : "+"}${monthProgress.percent}%`,
            direction: monthProgress.direction,
          },
          year: {
            value: `${yearProgress.direction === "down" ? "-" : "+"}${yearProgress.percent}%`,
            direction: yearProgress.direction,
          },
        },
      },
    });
  } catch (error) {
    console.error("Dashboard Error:", error);
    return res.status(500).json({
      statusCode: 500,
      status: "error",
      message: "Internal server error",
      error: error.message,
    });
  }
};


