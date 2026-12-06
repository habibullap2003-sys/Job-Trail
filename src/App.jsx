import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthProvider'
import { useAuth } from './hooks/useAuth'
import AdminJobsPage from './pages/admin/AdminJobsPage'
import Dashboard from './pages/dashboard/Dashboard'
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage'
import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import ResetPasswordPage from './pages/auth/ResetPasswordPage'
import VerifyEmailChangePage from './pages/auth/VerifyEmailChangePage'
import LandingPage from './pages/LandingPage'
import LegalPage from './pages/LegalPage'
import JobAlertsPage from './pages/jobs/JobAlertsPage'
import JobsPage from './pages/jobs/JobsPage'
import ProfilePage from './pages/profile/ProfilePage'
import './App.css'

const routerBasename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'

function ProtectedRoute({ children }) {
  const { user, isLoading } = useAuth()
  if (isLoading) return <main className="route-loading">Loading your PathSprout workspace…</main>
  return user ? children : <Navigate to="/login" replace />
}

function PublicRoute({ children }) {
  const { user, isLoading } = useAuth()
  if (isLoading) return <main className="route-loading">Loading your PathSprout workspace…</main>
  return user ? <Navigate to="/dashboard" replace /> : children
}

function AdminRoute({ children }) {
  const { user, isLoading } = useAuth()
  if (isLoading) return <main className="route-loading">Loading your PathSprout workspace…</main>
  if (!user) return <Navigate to="/login" replace />
  return user.role === 'admin' ? children : <Navigate to="/dashboard" replace />
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
      <Route path="/register" element={<PublicRoute><RegisterPage /></PublicRoute>} />
      <Route path="/forgot-password" element={<PublicRoute><ForgotPasswordPage /></PublicRoute>} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email-change" element={<VerifyEmailChangePage />} />
      <Route path="/privacy-policy" element={<LegalPage />} />
      <Route path="/terms" element={<LegalPage />} />
      <Route path="/jobs" element={<JobsPage />} />
      <Route path="/alerts" element={<ProtectedRoute><JobAlertsPage /></ProtectedRoute>} />
      <Route path="/admin/jobs" element={<AdminRoute><AdminJobsPage /></AdminRoute>} />
      <Route path="/" element={<LandingPage />} />
      <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={routerBasename}>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App