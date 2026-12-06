const { test } = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const express = require('express')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const User = require('../models/User')
const userRoutes = require('../routes/users')
const adminRoutes = require('../routes/admin')

// These API checks use stubs; they never touch MongoDB or real user accounts.
test('customer signup, login and admin authorization', async () => {
  const previousEnv = {
    JWT_SECRET: process.env.JWT_SECRET,
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    ADMIN_PASSWORD_HASH: process.env.ADMIN_PASSWORD_HASH,
  }
  const original = {
    findOne: User.findOne,
    create: User.create,
    findById: User.findById,
  }

  process.env.JWT_SECRET = 'temporary-test-secret-not-for-production'
  process.env.ADMIN_EMAIL = 'admin@example.test'
  process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash('admin-test-password', 8)

  let storedUser = null
  let createCount = 0

  // Mongoose supports both awaiting a query and calling .select() on it.
  User.findOne = (query) => {
    const result = storedUser && storedUser.email === query.email ? storedUser : null
    return {
      select: async () => result,
      then(onFulfilled, onRejected) {
        return Promise.resolve(result).then(onFulfilled, onRejected)
      },
    }
  }
  User.create = async (input) => {
    createCount += 1
    storedUser = { _id: '507f1f77bcf86cd799439011', wishlist: [], ...input }
    return storedUser
  }
  User.findById = async (id) =>
    storedUser && String(id) === String(storedUser._id) ? storedUser : null

  const app = express()
  app.use(express.json({ limit: '20kb' }))
  app.use('/api/users', userRoutes)
  app.use('/api/admin', adminRoutes)
  const server = app.listen(0)
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port

  async function request(path, options = {}) {
    const { method = 'GET', body, token } = options
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    return { status: response.status, json: await response.json() }
  }
  const post = (path, body, token) => request(path, { method: 'POST', body, token })
  const signup = {
    name: 'Test Visitor',
    email: '  USER@example.com  ',
    password: 'this-is-a-secure-test-password',
  }

  try {
    assert.equal((await post('/api/users/signup', { ...signup, email: 'invalid' })).status, 400)
    assert.equal((await post('/api/users/signup', { ...signup, password: 'short' })).status, 400)
    assert.equal(createCount, 0)

    const created = await post('/api/users/signup', signup)
    assert.equal(created.status, 201)
    assert.equal(created.json.user.email, 'user@example.com')
    assert.equal(createCount, 1)
    assert.ok(storedUser.passwordHash)
    assert.notEqual(storedUser.passwordHash, signup.password)
    assert.equal(await bcrypt.compare(signup.password, storedUser.passwordHash), true)

    const signupClaims = jwt.verify(created.json.token, process.env.JWT_SECRET)
    assert.equal(signupClaims.role, 'customer')
    assert.equal(signupClaims.userId, String(storedUser._id))

    assert.equal((await post('/api/users/signup', signup)).status, 409)
    assert.equal(createCount, 1)

    assert.equal((await post('/api/users/login', {
      email: 'USER@example.com',
      password: 'incorrect-password',
    })).status, 401)

    const login = await post('/api/users/login', {
      email: 'USER@example.com',
      password: signup.password,
    })
    assert.equal(login.status, 200)
    assert.equal(login.json.user.email, 'user@example.com')
    assert.equal(jwt.verify(login.json.token, process.env.JWT_SECRET).role, 'customer')

    assert.equal((await request('/api/users/wishlist')).status, 401)
    assert.equal((await request('/api/users/wishlist', { token: login.json.token })).status, 200)

    const adminWrong = await post('/api/admin/login', {
      email: 'admin@example.test', password: 'incorrect-password',
    })
    assert.equal(adminWrong.status, 401)

    const adminLogin = await post('/api/admin/login', {
      email: 'admin@example.test', password: 'admin-test-password',
    })
    assert.equal(adminLogin.status, 200)
    assert.equal(jwt.verify(adminLogin.json.token, process.env.JWT_SECRET).role, 'admin')

    assert.equal((await request('/api/users/wishlist', { token: adminLogin.json.token })).status, 403)
    assert.equal((await request('/api/admin/enquiries', { token: login.json.token })).status, 403)
    assert.equal((await request('/api/admin/enquiries')).status, 401)
  } finally {
    Object.assign(User, original)
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    )
  }
})
