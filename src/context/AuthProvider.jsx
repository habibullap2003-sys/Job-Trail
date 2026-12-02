import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthContext } from './authContext'
import { api } from '../services/api'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [connectionError, setConnectionError] = useState('')

  useEffect(() => {
    let isActive = true
    const handleSessionExpired = () => setUser(null)
    window.addEventListener('jobtrail:session-expired', handleSessionExpired)

    api.get('/auth/me')
      .then(({ user: currentUser }) => {
        if (isActive) setUser(currentUser)
      })
      .catch((error) => {
        if (isActive && error.status !== 401) setConnectionError(error.message)
      })
      .finally(() => {
        if (isActive) setIsLoading(false)
      })

    return () => {
      isActive = false
      window.removeEventListener('jobtrail:session-expired', handleSessionExpired)
    }
  }, [])

  const login = useCallback(async (credentials) => {
    const { user: signedInUser } = await api.post('/auth/login', credentials)
    setUser(signedInUser)
    setConnectionError('')
  }, [])

  const register = useCallback(async (details) => {
    const { user: registeredUser } = await api.post('/auth/register', details)
    setUser(registeredUser)
    setConnectionError('')
  }, [])

  const logout = useCallback(async () => {
    await api.post('/auth/logout')
    setUser(null)
  }, [])

  const refreshUser = useCallback(async () => {
    const { user: currentUser } = await api.get('/auth/me')
    setUser(currentUser)
    return currentUser
  }, [])

  const updateUser = useCallback((updatedUser) => {
    setUser((currentUser) => currentUser ? { ...currentUser, ...updatedUser } : currentUser)
  }, [])

  const value = useMemo(
    () => ({ user, isLoading, connectionError, login, register, logout, refreshUser, updateUser }),
    [user, isLoading, connectionError, login, register, logout, refreshUser, updateUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
