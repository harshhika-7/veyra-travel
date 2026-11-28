const express = require('express')
const { rateLimit } = require('express-rate-limit')
const Enquiry = require('../models/Enquiry')

const router = express.Router()

// In-memory limiting is appropriate for one server instance. When scaling to
// multiple instances, use a shared rate-limit store (such as Redis).
const enquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many enquiries. Please try again in 15 minutes.',
  },
})

const allowedDestinations = new Set([
  'Nandi Hills',
  'Chikkamagaluru',
  'Coorg',
  'Ooty',
  'Goa',
  'Kerala',
  'Lakshadweep',
])

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const phonePattern = /^[6-9][0-9]{9}$/
const allowedTravellers = new Set(['1', '2', '3', '4', '5', '6+'])

// Treat dates as India-local calendar dates, avoiding accidental UTC cutoff.
function todayInIndia() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function validFutureOrTodayDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (year < 2024 || year > 2100) return false
  const parsed = new Date(Date.UTC(year, month - 1, day))
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day
  ) return false
  return value >= todayInIndia()
}

router.post('/', enquiryLimiter, async (req, res) => {
  try {
    const { destination, name, email, phone, date, travellers, message } =
      req.body || {}

    const cleanName = typeof name === 'string' ? name.trim() : ''
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
    const cleanPhone = typeof phone === 'string' ? phone.trim() : ''
    const cleanMessage = typeof message === 'string' ? message.trim() : ''

    if (
      typeof destination !== 'string' ||
      !allowedDestinations.has(destination) ||
      cleanName.length < 2 ||
      cleanName.length > 100 ||
      cleanEmail.length > 254 ||
      !emailPattern.test(cleanEmail) ||
      !phonePattern.test(cleanPhone) ||
      !validFutureOrTodayDate(date) ||
      !allowedTravellers.has(travellers) ||
      (message != null && typeof message !== 'string') ||
      cleanMessage.length > 2000
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid destination, name, email, Indian phone number, travel date, and traveller count.',
      })
    }

    const enquiry = await Enquiry.create({
      destination,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      date,
      travellers,
      message: cleanMessage,
    })

    return res.status(201).json({
      success: true,
      message: 'Your enquiry was received successfully!',
      enquiryId: enquiry._id,
    })
  } catch (error) {
    console.error('Enquiry creation failed:', error.message)
    return res.status(500).json({
      success: false,
      message: 'Unable to submit enquiry right now.',
    })
  }
})

module.exports = router
