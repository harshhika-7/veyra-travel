
const express = require('express')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const { rateLimit } = require('express-rate-limit')
const mongoose = require('mongoose')

const Enquiry = require('../models/Enquiry')
const requireAdmin = require('../middleware/auth')

const router = express.Router()

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Try again in 15 minutes.',
  },
})

router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body || {}

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      })
    }

    const validEmail =
      email.trim().toLowerCase() ===
      process.env.ADMIN_EMAIL.trim().toLowerCase()

    const validPassword = await bcrypt.compare(
      password,
      process.env.ADMIN_PASSWORD_HASH
    )

    if (!validEmail || !validPassword) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      })
    }

    const token = jwt.sign(
      { role: 'admin' },
      process.env.JWT_SECRET,
      {
        expiresIn: '2h',
        algorithm: 'HS256',
      }
    )

    return res.json({
      success: true,
      message: 'Admin login successful.',
      token,
    })
  } catch (error) {
    console.error('Admin login failed:', error.message)

    return res.status(500).json({
      success: false,
      message: 'Unable to log in right now.',
    })
  }
})

// All routes below require admin authentication.
router.use(requireAdmin)

// GET /api/admin/enquiries?page=1&limit=20&status=all&search=
router.get('/enquiries', async (req, res) => {
  try {
    const { page: rawPage = '1', limit: rawLimit = '20', status = 'all', search = '' } = req.query

    // Strict bounds prevent expensive unbounded queries and pathological skip values.
    const validPage = typeof rawPage === 'string' && /^[1-9][0-9]{0,5}$/.test(rawPage)
    const validLimit = typeof rawLimit === 'string' && /^[1-9][0-9]?$/.test(rawLimit)
    const page = Number(rawPage)
    const limit = Number(rawLimit)

    if (
      !validPage ||
      !validLimit ||
      limit > 50 ||
      !['all', 'new', 'contacted', 'closed'].includes(status) ||
      typeof search !== 'string' ||
      search.trim().length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid page, limit, status, or search parameters.',
      })
    }

    const conditions = []
    if (status === 'new') {
      conditions.push({ $or: [{ status: 'new' }, { status: { $exists: false } }] })
    } else if (status !== 'all') {
      conditions.push({ status })
    }

    const searchTerm = search.trim()
    if (searchTerm) {
      // Escape user input so searches are treated as literal text, not regex.
      const escaped = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\// GET /api/admin/enquiries
router.get('/enquiries', async (req, res) => {
  try {
    const enquiries = await Enquiry.find()
      .sort({ createdAt: -1 })
      .limit(100)
      .lean()

    return res.json({
      success: true,
      enquiries,
    })
  } catch (error) {
    console.error('Failed to load enquiries:', error.message)

    return res.status(500).json({
      success: false,
      message: 'Unable to load enquiries.',
    })
  }
})')
      const expression = { $regex: escaped, $options: 'i' }
      conditions.push({
        $or: [{ name: expression }, { email: expression }, { destination: expression }],
      })
    }

    const query = conditions.length === 0 ? {} : { $and: conditions }
    const newStatus = { $or: [{ status: 'new' }, { status: { $exists: false } }] }

    const [enquiries, total, all, newCount, contacted, closed] = await Promise.all([
      Enquiry.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Enquiry.countDocuments(query),
      Enquiry.countDocuments({}),
      Enquiry.countDocuments(newStatus),
      Enquiry.countDocuments({ status: 'contacted' }),
      Enquiry.countDocuments({ status: 'closed' }),
    ])

    const totalPages = Math.max(1, Math.ceil(total / limit))
    return res.json({
      success: true,
      enquiries,
      counts: { all, new: newCount, contacted, closed },
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasPrevious: page > 1,
        hasNext: page < totalPages,
      },
    })
  } catch (error) {
    console.error('Failed to load enquiries:', error.message)

    return res.status(500).json({
      success: false,
      message: 'Unable to load enquiries.',
    })
  }
})

// PATCH /api/admin/enquiries/:id/status
router.patch('/enquiries/:id/status', async (req, res) => {
  try {
    const { id } = req.params
    const { status } = req.body || {}

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid enquiry ID.',
      })
    }

    const allowedStatuses = ['new', 'contacted', 'closed']

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid enquiry status.',
      })
    }

    const enquiry = await Enquiry.findByIdAndUpdate(
      id,
      { status },
      { new: true, runValidators: true }
    )

    if (!enquiry) {
      return res.status(404).json({
        success: false,
        message: 'Enquiry not found.',
      })
    }

    return res.json({
      success: true,
      message: 'Enquiry status updated.',
      enquiry,
    })
  } catch (error) {
    console.error('Failed to update enquiry:', error.message)

    return res.status(500).json({
      success: false,
      message: 'Unable to update enquiry.',
    })
  }
})

module.exports = router
