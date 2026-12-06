// Vite replaces VITE_API_URL at build time. Set it in Vercel project settings
// for production, or in a local .env file for development.
const configuredUrl = import.meta.env.VITE_API_URL?.trim()

// Preserve the deployed site's existing behavior until Vercel has VITE_API_URL.
const defaultUrl = import.meta.env.DEV
  ? 'http://localhost:5000'
  : 'https://veyra-travel.onrender.com'

export const API_BASE_URL = (configuredUrl || defaultUrl).replace(/\/+$/, '')

// Central place for composing backend endpoints.
export function apiUrl(path) {
  return `${API_BASE_URL}/${String(path).replace(/^\/+/, '')}`
}
