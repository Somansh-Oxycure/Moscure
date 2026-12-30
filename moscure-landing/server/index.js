// server/index.js
// Express API server for Moscure — handles Razorpay payment flow and admin routes.
// Runs on port 3001. Nginx proxies /api/* from port 80 → port 3001.

import './polyfill.js'

import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import express from 'express'
import cors from 'cors'
import crypto from 'crypto'
import Razorpay from 'razorpay'
import { createClient } from '@supabase/supabase-js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../.env') })
dotenv.config({ path: path.resolve(__dirname, '.env') })

const app = express()
const PORT = process.env.PORT || 3001

// ─── CORS config ──────────────────────────────────────────────────────────────
// In production: restrict to your actual domain
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173').split(',')
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true)
    } else {
      callback(new Error('Not allowed by CORS'))
    }
  },
}))

app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf.toString()
  }
}))

// ─── Razorpay client ──────────────────────────────────────────────────────────
// Toggle between test and live keys via RAZORPAY_MODE env var
const isTestMode = process.env.RAZORPAY_MODE !== 'live'
const keyId = isTestMode
  ? (process.env.RAZORPAY_TEST_KEY_ID || process.env.VITE_RAZORPAY_TEST_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID)
  : (process.env.RAZORPAY_LIVE_KEY_ID || process.env.VITE_RAZORPAY_LIVE_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID)
const keySecret = isTestMode
  ? process.env.RAZORPAY_TEST_KEY_SECRET
  : process.env.RAZORPAY_LIVE_KEY_SECRET

const razorpay = new Razorpay({
  key_id: keyId || 'dummy_key',
  key_secret: keySecret || 'dummy_secret',
})

console.log(`[Razorpay] Running in ${isTestMode ? 'TEST' : 'LIVE'} mode`)

// ─── Admin auth middleware ────────────────────────────────────────────────────
function requireAdmin(req, res, next) {
  const pwd = req.headers['x-admin-password']
  const adminPwd = process.env.ADMIN_PASSWORD || process.env.VITE_ADMIN_PASSWORD
  if (!pwd || pwd !== adminPwd) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  next()
}

// ─── Supabase API Helpers (Direct REST calls to bypass heavy SDK) ────────────
function getSupabaseCreds() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Supabase URL or Key missing in server environment.')
  return { url, key }
}

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', mode: isTestMode ? 'test' : 'live', timestamp: new Date().toISOString() })
})

// ─── Coupon Helpers ───────────────────────────────────────────────────────────
async function markCouponUsedIfSingleUse(url, key, code) {
  if (!code) return
  const encodedCode = encodeURIComponent(String(code).trim().toUpperCase())
  const res = await fetch(`${url}/rest/v1/coupons?code=eq.${encodedCode}&select=code,is_single_use`, {
    headers: { 'apikey': key, 'Authorization': `Bearer ${key}` }
  })
  const data = await res.json()
  const coupon = data?.[0]
  if (!res.ok || !coupon || coupon.is_single_use === false) return

  await fetch(`${url}/rest/v1/coupons?code=eq.${encodedCode}`, {
    method: 'PATCH',
    headers: {
      'apikey': key,
      'Authorization': `Bearer ${key}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      is_used: true,
      used_at: new Date().toISOString()
    })
  })
}

// ─── GET /api/validate-coupon ─────────────────────────────────────────────────
app.get('/api/validate-coupon', async (req, res) => {
  try {
    const { code, sku } = req.query
    const normalizedCode = String(code || '').trim().toUpperCase()
    if (!normalizedCode) return res.status(400).json({ error: 'Coupon code required' })

    const { url, key } = getSupabaseCreds()
    const response = await fetch(`${url}/rest/v1/coupons?code=eq.${encodeURIComponent(normalizedCode)}&select=*`, {
      headers: { 'apikey': key, 'Authorization': `Bearer ${key}` }
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.message || 'Supabase GET error')
    
    if (data.length === 0) return res.status(404).json({ error: 'Invalid coupon code' })
    const coupon = data[0]

    if (coupon.is_active === false) return res.status(400).json({ error: 'Coupon is currently inactive' })
    if (coupon.is_single_use !== false && coupon.is_used) return res.status(400).json({ error: 'Coupon has already been used' })
    if (coupon.valid_until && new Date(coupon.valid_until) < new Date()) return res.status(400).json({ error: 'Coupon has expired' })
    if (coupon.product_sku && (!sku || !String(sku).startsWith(coupon.product_sku))) {
      return res.status(400).json({ error: 'Coupon is not valid for this product' })
    }

    res.json({ valid: true, code: coupon.code, discount_percentage: coupon.discount_percentage })
  } catch (err) {
    console.error('[validate-coupon]', err)
    res.status(500).json({ error: 'Failed to validate coupon' })
  }
})

// ─── POST /api/create-order ───────────────────────────────────────────────────
// Creates a Razorpay order and saves a pending order in the database.
app.post('/api/create-order', async (req, res) => {
  try {
    const { amount, currency = 'INR', user_id, items, address, estimated_delivery, coupon_code } = req.body
    if (!amount || typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ error: 'Invalid amount' })
    }

    const options = {
      amount: Math.round(amount * 100), // convert INR → paise
      currency,
      receipt: `moscure_${Date.now()}`,
    }

    const order = await razorpay.orders.create(options)

    if (items && address) {
      const { url, key } = getSupabaseCreds()
      const insertRes = await fetch(`${url}/rest/v1/orders`, {
        method: 'POST',
        headers: {
          'apikey': key,
          'Authorization': `Bearer ${key}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify({
          user_id: user_id || null,
          razorpay_order_id: order.id,
          items,
          address,
          amount_paise: order.amount,
          status: 'unpaid',
          estimated_delivery: estimated_delivery || null,
          coupon_code: coupon_code || null,
          status_history: [{ status: 'unpaid', timestamp: new Date().toISOString() }]
        })
      })
      const savedOrder = await insertRes.json()
      if (!insertRes.ok) throw new Error(savedOrder.message || 'Supabase INSERT error')
      
      return res.json({ ...order, key_id: keyId, db_order_id: savedOrder[0].id })
    }

    res.json({ ...order, key_id: keyId })
  } catch (err) {
    console.error('[create-order]', err)
    res.status(500).json({ error: err.message || 'Failed to create order' })
  }
})

// ─── POST /api/verify-payment ─────────────────────────────────────────────────
// Verifies Razorpay payment signature using HMAC SHA256 and confirms order.
app.post('/api/verify-payment', async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ success: false, error: 'Missing payment fields' })
    }

    const secret = isTestMode
      ? process.env.RAZORPAY_TEST_KEY_SECRET
      : process.env.RAZORPAY_LIVE_KEY_SECRET

    const body = `${razorpay_order_id}|${razorpay_payment_id}`
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(body)
      .digest('hex')

    if (expectedSignature === razorpay_signature) {
      const { url, key } = getSupabaseCreds()
      // 1. Get the order to see if it has a coupon
      const getOrderRes = await fetch(`${url}/rest/v1/orders?razorpay_order_id=eq.${razorpay_order_id}&select=id,coupon_code,status_history`, {
        headers: { 'apikey': key, 'Authorization': `Bearer ${key}` }
      })
      const orderData = await getOrderRes.json()
      const orderCouponCode = orderData?.[0]?.coupon_code
      const statusHistory = orderData?.[0]?.status_history || []
      
      const newStatusHistory = [...statusHistory, { status: 'confirmed', timestamp: new Date().toISOString() }]

      // 2. Mark order as confirmed
      const patchRes = await fetch(`${url}/rest/v1/orders?razorpay_order_id=eq.${razorpay_order_id}`, {
        method: 'PATCH',
        headers: {
          'apikey': key,
          'Authorization': `Bearer ${key}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify({
          status: 'confirmed',
          razorpay_payment_id: razorpay_payment_id,
          status_history: newStatusHistory
        })
      })
      
      const patchData = await patchRes.json()
      if (!patchRes.ok) console.error('Supabase update failed in verify-payment:', patchData)

      // 3. Mark coupon as used if present and single-use
      if (patchRes.ok && orderCouponCode) {
        await markCouponUsedIfSingleUse(url, key, orderCouponCode)
          .catch(err => console.error('Failed to update coupon:', err))
      }

      res.json({ success: true, order: patchData?.[0] })
    } else {
      res.status(400).json({ success: false, error: 'Invalid signature' })
    }
  } catch (err) {
    console.error('[verify-payment]', err)
    res.status(500).json({ success: false, error: err.message })
  }
})

// ─── POST /api/razorpay-webhook ───────────────────────────────────────────────
app.post('/api/razorpay-webhook', async (req, res) => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET
    if (!secret) return res.status(200).send('Webhook secret not configured')

    const signature = req.headers['x-razorpay-signature']
    if (!signature) return res.status(400).send('Missing signature')

    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(req.rawBody)
      .digest('hex')

    if (expectedSignature !== signature) {
      return res.status(400).send('Invalid signature')
    }

    const event = req.body
    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      let razorpay_order_id = event.payload?.payment?.entity?.order_id || event.payload?.order?.entity?.id
      let razorpay_payment_id = event.payload?.payment?.entity?.id

      if (razorpay_order_id) {
        const { url, key } = getSupabaseCreds()
        
        // Get order first to check for coupon
        const getOrderRes = await fetch(`${url}/rest/v1/orders?razorpay_order_id=eq.${razorpay_order_id}&select=coupon_code,status,status_history`, {
          headers: { 'apikey': key, 'Authorization': `Bearer ${key}` }
        })
        const orderData = await getOrderRes.json()
        const orderInfo = orderData?.[0]
        
        if (orderInfo && orderInfo.status !== 'confirmed') {
          const statusHistory = orderInfo.status_history || []
          const newStatusHistory = [...statusHistory, { status: 'confirmed', timestamp: new Date().toISOString() }]

          // Confirm order
          await fetch(`${url}/rest/v1/orders?razorpay_order_id=eq.${razorpay_order_id}`, {
            method: 'PATCH',
            headers: {
              'apikey': key,
              'Authorization': `Bearer ${key}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              status: 'confirmed',
              ...(razorpay_payment_id && { razorpay_payment_id }),
              status_history: newStatusHistory
            })
          })

          // Mark coupon as used if present and single-use
          if (orderInfo.coupon_code) {
            await markCouponUsedIfSingleUse(url, key, orderInfo.coupon_code)
              .catch(err => console.error('Failed to update coupon in webhook:', err))
          }
        }
      }
    }

    res.json({ status: 'ok' })
  } catch (err) {
    console.error('[webhook]', err)
    res.status(500).send('Webhook error')
  }
})

// ─── GET /api/admin/orders ────────────────────────────────────────────────────
app.get('/api/admin/orders', requireAdmin, async (req, res) => {
  try {
    const { url, key } = getSupabaseCreds()
    const response = await fetch(`${url}/rest/v1/orders?select=*&order=created_at.desc`, {
      headers: { 'apikey': key, 'Authorization': `Bearer ${key}` }
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.message || 'Supabase GET error')
    res.json(data)
  } catch (err) {
    console.error('[admin/orders GET]', err)
    res.status(500).json({ error: err.message })
  }
})

// ─── PATCH /api/admin/orders/:id ─────────────────────────────────────────────
app.patch('/api/admin/orders/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params
    const { status, vendor_order_id, estimated_delivery } = req.body

    const allowedStatuses = ['unpaid', 'confirmed', 'packed', 'dispatched', 'delivered']
    if (status && !allowedStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status value' })
    }

    const { url, key } = getSupabaseCreds()

    const getRes = await fetch(`${url}/rest/v1/orders?id=eq.${encodeURIComponent(id)}&select=status,status_history,razorpay_payment_id`, {
      headers: { 'apikey': key, 'Authorization': `Bearer ${key}` }
    })
    const currentData = await getRes.json()
    if (!getRes.ok) throw new Error(currentData.message || 'Supabase GET error')

    const currentOrder = currentData?.[0]
    if (!currentOrder) {
      return res.status(404).json({ error: 'Order not found' })
    }

    const hasPaymentId = Boolean(currentOrder.razorpay_payment_id && String(currentOrder.razorpay_payment_id).trim())
    if (!hasPaymentId) {
      return res.status(400).json({ error: 'Cannot update an order without a Payment ID.' })
    }

    const updates = {}

    if (status !== undefined) {
      const statusLevels = { unpaid: 0, confirmed: 1, packed: 2, dispatched: 3, delivered: 4 }
      const currentLevel = statusLevels[currentOrder.status] ?? 0
      const newLevel = statusLevels[status] ?? 0

      if (newLevel < currentLevel) {
        return res.status(400).json({ error: `Cannot revert order status from '${currentOrder.status}' back to '${status}'.` })
      }

      if (status !== currentOrder.status) {
        const statusHistory = currentOrder.status_history || []
        updates.status_history = [...statusHistory, { status, timestamp: new Date().toISOString() }]
      }
      updates.status = status
    }

    if (vendor_order_id !== undefined) updates.vendor_order_id = vendor_order_id
    if (estimated_delivery !== undefined) updates.estimated_delivery = estimated_delivery

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' })
    }

    const patchRes = await fetch(`${url}/rest/v1/orders?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        'apikey': key,
        'Authorization': `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
      },
      body: JSON.stringify(updates)
    })
    
    const patchData = await patchRes.json()
    if (!patchRes.ok) throw new Error(patchData.message || 'Supabase PATCH error')
    
    res.json(patchData[0])
  } catch (err) {
    console.error('[admin/orders PATCH]', err)
    res.status(500).json({ error: err.message })
  }
})

// ─── POST /api/reviews ────────────────────────────────────────────────────────
app.post('/api/reviews', async (req, res) => {
  try {
    const { product, rating, name, email, comment } = req.body
    if (!product || !rating) {
      return res.status(400).json({ error: 'Product and rating are required' })
    }

    const { url, key } = getSupabaseCreds()
    const insertRes = await fetch(`${url}/rest/v1/reviews`, {
      method: 'POST',
      headers: {
        'apikey': key,
        'Authorization': `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
      },
      body: JSON.stringify({
        product,
        rating,
        name: name || null,
        email: email || null,
        comment: comment || null
      })
    })

    const data = await insertRes.json()
    if (!insertRes.ok) {
      throw new Error(data.message || 'Supabase INSERT error for reviews')
    }

    res.json({ success: true, review: data[0] })
  } catch (err) {
    console.error('[create-review]', err)
    res.status(500).json({ error: err.message || 'Failed to save review' })
  }
})

// ─── Start server ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`[Moscure API] Server running on port ${PORT}`)
})
