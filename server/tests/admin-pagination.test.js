const { test } = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const express = require('express')
const jwt = require('jsonwebtoken')
const Enquiry = require('../models/Enquiry')
const adminRoutes = require('../routes/admin')

test('admin enquiry pagination validates inputs and returns real counts', async () => {
  const oldSecret = process.env.JWT_SECRET
  const oldFind = Enquiry.find
  const oldCount = Enquiry.countDocuments
  process.env.JWT_SECRET = 'test-only-signing-key'
  const capturedQueries = []
  const capturedPages = []

  Enquiry.find = (query) => {
    capturedQueries.push(query)
    const queryBuilder = {
      sort(value) {
        assert.deepEqual(value, { createdAt: -1, _id: -1 })
        return queryBuilder
      },
      skip(value) {
        capturedPages.push({ skip: value })
        return queryBuilder
      },
      limit(value) {
        capturedPages[capturedPages.length - 1].limit = value
        return queryBuilder
      },
      async lean() {
        return [{ _id: 'record', name: 'Demo Guest', status: 'new' }]
      },
    }
    return queryBuilder
  }

  let countIndex = 0
  Enquiry.countDocuments = async () => [128, 155, 100, 40, 15][countIndex++ % 5]

  const app = express()
  app.use(express.json())
  app.use('/api/admin', adminRoutes)
  const server = app.listen(0)
  await once(server, 'listening')

  const token = jwt.sign({ role: 'admin' }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
  })
  const url = `http://127.0.0.1:${server.address().port}/api/admin/enquiries`
  async function request(query, auth = true) {
    const response = await fetch(`${url}${query}`, {
      headers: auth ? { Authorization: `Bearer ${token}` } : {},
    })
    return { status: response.status, data: await response.json() }
  }

  try {
    assert.equal((await request('?page=1', false)).status, 401)
    for (const query of ['?page=0', '?page=-1', '?page=1x', '?limit=51', '?status=invalid']) {
      assert.equal((await request(query)).status, 400, query)
    }
    let response = await request('?page=2&limit=20')
    assert.equal(response.status, 200)
    assert.equal(response.data.counts.all, 155)
    assert.equal(response.data.counts.new, 100)
    assert.equal(response.data.pagination.page, 2)
    assert.equal(response.data.pagination.total, 128)
    assert.equal(response.data.pagination.totalPages, 7)
    assert.equal(response.data.pagination.hasPrevious, true)
    assert.equal(response.data.pagination.hasNext, true)
    assert.deepEqual(capturedPages[0], { skip: 20, limit: 20 })

    response = await request('?status=new&search=Coorg.%2B')
    assert.equal(response.status, 200)
    const query = capturedQueries[1]
    assert.ok(JSON.stringify(query).includes('status'))
    const searchCondition = query.$and.find((part) =>
      part.$or && part.$or.some((match) => match.name)
    )
    assert.equal(searchCondition.$or[0].name.$regex, 'Coorg\\.\\+')
  } finally {
    Enquiry.find = oldFind
    Enquiry.countDocuments = oldCount
    if (oldSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = oldSecret
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
