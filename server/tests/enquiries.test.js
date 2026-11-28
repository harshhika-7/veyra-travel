const { test } = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { app } = require('../index')
const Enquiry = require('../models/Enquiry')

function futureIndiaDate() {
  const date = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

test('enquiry input validation and abuse protection', async () => {
  const createOriginal = Enquiry.create
  const saved = []
  Enquiry.create = async (input) => {
    saved.push(input)
    return { _id: 'sample-test-id' }
  }

  const server = app.listen(0)
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  const valid = {
    destination: 'Coorg',
    name: 'Test Visitor',
    email: 'USER@EXAMPLE.COM',
    phone: '9876543210',
    date: futureIndiaDate(),
    travellers: '2',
    message: 'Please send details.',
  }

  const submit = async (body) => {
    const response = await fetch(`${base}/api/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  }

  try {
    assert.equal((await submit({ ...valid, email: 'invalid' })).status, 400)
    assert.equal((await submit({ ...valid, destination: 'Random destination' })).status, 400)
    assert.equal((await submit({ ...valid, date: '2020-01-01' })).status, 400)
    assert.equal((await submit({ ...valid, date: '2027-02-30' })).status, 400)

    const result = await submit(valid)
    assert.equal(result.status, 201)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].email, 'user@example.com')

    // Same client already made 5 requests within this 15-minute window.
    assert.equal((await submit(valid)).status, 429)
    assert.equal(saved.length, 1)
  } finally {
    Enquiry.create = createOriginal
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    )
  }
})
