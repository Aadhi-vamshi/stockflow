import type { ReactNode } from 'react'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { ApiError, api, getToken, setToken } from '@/lib/api'
import type { TokenResponse, User } from '@/types'

interface AuthContextValue {
  user: User | null
  initializing: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
  can: (permission: string) => boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [initializing, setInitializing] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function restore() {
      if (!getToken()) {
        setInitializing(false)
        return
      }
      try {
        const me = await api.get<User>('/auth/me')
        if (!cancelled) setUser(me)
      } catch {
        setToken(null)
      } finally {
        if (!cancelled) setInitializing(false)
      }
    }
    void restore()
    const onUnauthorized = () => setUser(null)
    window.addEventListener('stockflow:unauthorized', onUnauthorized)
    return () => {
      cancelled = true
      window.removeEventListener('stockflow:unauthorized', onUnauthorized)
    }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const response = await api.post<TokenResponse>('/auth/login', { email, password })
    setToken(response.access_token)
    setUser(response.user)
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout')
    } catch {
      // signing out locally is always allowed
    }
    setToken(null)
    setUser(null)
  }, [])

  const refreshUser = useCallback(async () => {
    try {
      setUser(await api.get<User>('/auth/me'))
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setToken(null)
      throw error
    }
  }, [])

  const can = useCallback(
    (permission: string) => {
      if (!user) return false
      if (user.role.name === 'admin') return true
      return user.role.permissions.includes(permission)
    },
    [user],
  )

  const value = useMemo(
    () => ({ user, initializing, login, logout, refreshUser, can }),
    [user, initializing, login, logout, refreshUser, can],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
