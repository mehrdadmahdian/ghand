import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from './api'

const AuthCtx = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined) // undefined = loading, null = guest
  const [providers, setProviders] = useState({ google: false })

  useEffect(() => {
    api.me().then((d) => setUser(d.user)).catch(() => setUser(null))
    api.providers().then(setProviders).catch(() => {})
  }, [])

  const logout = useCallback(async () => {
    await api.logout().catch(() => {})
    setUser(null)
  }, [])

  return <AuthCtx.Provider value={{ user, setUser, logout, providers }}>{children}</AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)
