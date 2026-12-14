import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import Sidebar from './components/layout/Sidebar'
import Dashboard from './pages/Dashboard'
import Upload from './pages/Upload'
import Repository from './pages/Repository'
import Verify from './pages/Verify'
import Search from './pages/Search'
import AuditTrail from './pages/AuditTrail'
import Analytics from './pages/Analytics'
import DocumentDetail from './pages/DocumentDetail'
import Login from './pages/Login'
import UserManagement from './pages/UserManagement'
import Explorer from './pages/Explorer'
import ExplorerBlock from './pages/ExplorerBlock'
import Publishing from './pages/Publishing'
import Notifications from './pages/Notifications'
import VerifyEmail from './pages/VerifyEmail'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import ChangePassword from './pages/ChangePassword'
import PublicResolutions from './pages/public/PublicResolutions'
import PublicHome from './pages/public/PublicHome'
import PublicResolutionDetail from './pages/public/PublicResolutionDetail'
import PublicAbout from './pages/public/PublicAbout'
import { P, can, currentUser } from './constants/roles'

// A temporary password must be replaced before any page opens
const mustChangePassword = () => !!JSON.parse(localStorage.getItem('user') || '{}').mustChangePassword

function PrivateRoute({ children }) {
  const token = localStorage.getItem('token')
  if (!token) return <Navigate to="/login" replace />
  return mustChangePassword() ? <Navigate to="/change-password" replace /> : children
}

// Signed in (a temporary password is allowed here)
function SignedIn({ children }) {
  return localStorage.getItem('token') ? children : <Navigate to="/login" replace />
}

// Pages for some roles only: other roles are sent back to their dashboard
// (the server checks the same permissions)
function RoleRoute({ permission, children }) {
  const token = localStorage.getItem('token')
  if (!token) return <Navigate to="/login" replace />
  if (mustChangePassword()) return <Navigate to="/change-password" replace />
  const perms = [].concat(permission)
  return perms.some(p => can(currentUser(), p)) ? children : <Navigate to="/" replace />
}

// Landing page: visitors see the public welcome page, signed-in staff their dashboard
function Home() {
  const token = localStorage.getItem('token')
  if (token && mustChangePassword()) return <Navigate to="/change-password" replace />
  return token ? <Layout><Dashboard /></Layout> : <PublicHome />
}

function Layout({ children }) {
  return (
    <div className="app-shell">
      <Sidebar />
      <main className="app-content">
        {children}
      </main>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Toaster
        position="top-right"
        toastOptions={{
          style: { background: 'var(--bg3)', color: 'var(--text)', border: '1px solid var(--border)' },
        }}
      />
      <Routes>
        <Route path="/login" element={<Login />} />
        {/* The button in the verification email (no login) */}
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/change-password" element={<SignedIn><ChangePassword /></SignedIn>} />
        {/* Public pages: no login */}
        <Route path="/public" element={<PublicHome />} />
        <Route path="/public/resolutions" element={<PublicResolutions />} />
        <Route path="/public/resolutions/:id" element={<PublicResolutionDetail />} />
        {/* Public verification was removed; old links go to the resolutions list */}
        <Route path="/public/verify" element={<Navigate to="/public/resolutions" replace />} />
        <Route path="/public/about" element={<PublicAbout />} />
        <Route path="/resolutions" element={<Navigate to="/public/resolutions" replace />} />
        <Route path="/" element={<Home />} />
        <Route path="/notifications" element={<PrivateRoute><Layout><Notifications /></Layout></PrivateRoute>} />
        <Route path="/repository" element={<PrivateRoute><Layout><Repository /></Layout></PrivateRoute>} />
        <Route path="/upload" element={<RoleRoute permission={P.UPLOAD}><Layout><Upload /></Layout></RoleRoute>} />
        <Route path="/verify" element={<PrivateRoute><Layout><Verify /></Layout></PrivateRoute>} />
        <Route path="/search" element={<PrivateRoute><Layout><Search /></Layout></PrivateRoute>} />
        <Route path="/audit" element={<RoleRoute permission={P.AUDIT}><Layout><AuditTrail /></Layout></RoleRoute>} />
        <Route path="/documents/:id" element={<PrivateRoute><Layout><DocumentDetail /></Layout></PrivateRoute>} />
        <Route path="/analytics" element={<RoleRoute permission={P.ANALYTICS}><Layout><Analytics /></Layout></RoleRoute>} />
        <Route path="/explorer" element={<PrivateRoute><Layout><Explorer /></Layout></PrivateRoute>} />
        <Route path="/explorer/:number" element={<PrivateRoute><Layout><ExplorerBlock /></Layout></PrivateRoute>} />
        <Route path="/publishing" element={<RoleRoute permission={[P.PUBLISH, P.UPLOAD]}><Layout><Publishing /></Layout></RoleRoute>} />
        <Route path="/users" element={<RoleRoute permission={P.USERS}><Layout><UserManagement /></Layout></RoleRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
