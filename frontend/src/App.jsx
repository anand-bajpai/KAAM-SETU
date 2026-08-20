import { BrowserRouter, Routes, Route } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import MainLayout from "./layouts/MainLayout";
import Home from "./pages/Home/Home";
import { AuthProvider } from "./context/AuthContext";
import { SocketProvider } from "./context/SocketContext";
import ProtectedRoute from "./components/auth/ProtectedRoute";

import Login from "./pages/Auth/Login";
import Register from "./pages/Auth/Register";
import RegisterWorker from "./pages/Auth/RegisterWorker";
import Unauthorized from "./pages/Auth/Unauthorized";
import VerifyEmail from "./pages/Auth/VerifyEmail";
import ForgotPassword from "./pages/Auth/ForgotPassword";
import ResetPassword from "./pages/Auth/ResetPassword";
import ChangePassword from "./pages/Auth/ChangePassword";
import Profile from "./pages/Account/Profile";
import Settings from "./pages/Account/Settings";

import WorkerSearch from "./pages/Workers/WorkerSearch";
import ServiceCatalog from "./pages/Services/ServiceCatalog";
import UserDashboard from "./pages/Dashboard/UserDashboard";
import WorkerDashboard from "./pages/Dashboard/WorkerDashboard";
import AdminDashboard from "./pages/Dashboard/AdminDashboard";
import SuperAdminDashboard from "./pages/Dashboard/SuperAdminDashboard";
import AdminBookings from "./pages/Dashboard/AdminBookings";
import AdminBookingDetails from "./pages/Dashboard/AdminBookingDetails";
import MyComplaints from "./pages/Dashboard/MyComplaints";
import ComplaintDetails from "./pages/Dashboard/ComplaintDetails";
import AdminComplaints from "./pages/Dashboard/AdminComplaints";

function App() {
  return (
    <HelmetProvider>
      <BrowserRouter>
        <AuthProvider>
          <SocketProvider>
          <Routes>
            <Route element={<MainLayout />}>
              <Route path="/" element={<Home />} />

              {/* Auth */}
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/register-worker" element={<RegisterWorker />} />
              <Route path="/unauthorized" element={<Unauthorized />} />

              {/* PHASE 10B — email verification / password reset */}
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route
                path="/account/change-password"
                element={
                  <ProtectedRoute>
                    <ChangePassword />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/account/profile"
                element={
                  <ProtectedRoute>
                    <Profile />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/account/settings"
                element={
                  <ProtectedRoute>
                    <Settings />
                  </ProtectedRoute>
                }
              />

              {/* PHASE 8 — public worker discovery, no login required to browse */}
              <Route path="/workers/search" element={<WorkerSearch />} />

              {/* PHASE 9A — public service catalog, no login required to browse */}
              <Route path="/services" element={<ServiceCatalog />} />

              {/* Role-based dashboards — backend authorization remains the
                  source of truth; these guards are a UX convenience only. */}
              <Route
                path="/user/dashboard"
                element={
                  <ProtectedRoute roles={["user"]}>
                    <UserDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/worker/dashboard"
                element={
                  <ProtectedRoute roles={["worker"]}>
                    <WorkerDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/dashboard"
                element={
                  <ProtectedRoute roles={["admin", "super_admin"]}>
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/super-admin/dashboard"
                element={
                  <ProtectedRoute roles={["super_admin"]}>
                    <SuperAdminDashboard />
                  </ProtectedRoute>
                }
              />

              {/* PHASE 9B — admin booking operations + worker reassignment.
                  Backend enforces role + manage_bookings permission +
                  managedCities scope on every /admin/bookings/* call;
                  this route guard is UX convenience only, same as every
                  other dashboard route above. */}
              <Route
                path="/admin/bookings"
                element={
                  <ProtectedRoute roles={["admin", "super_admin"]}>
                    <AdminBookings />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/bookings/:bookingId"
                element={
                  <ProtectedRoute roles={["admin", "super_admin"]}>
                    <AdminBookingDetails />
                  </ProtectedRoute>
                }
              />

              {/* PHASE 9C — complaint + dispute management. Backend enforces
                  ownership (customer/worker) and manage_complaints +
                  managedCities scope (admin) on every /complaints* and
                  /admin/complaints* call; these guards are UX convenience
                  only, same as every other dashboard route above. */}
              <Route
                path="/complaints"
                element={
                  <ProtectedRoute roles={["user", "worker"]}>
                    <MyComplaints />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/complaints/:complaintId"
                element={
                  <ProtectedRoute roles={["user", "worker", "admin", "super_admin"]}>
                    <ComplaintDetails />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/complaints"
                element={
                  <ProtectedRoute roles={["admin", "super_admin"]}>
                    <AdminComplaints />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/complaints/:complaintId"
                element={
                  <ProtectedRoute roles={["admin", "super_admin"]}>
                    <ComplaintDetails />
                  </ProtectedRoute>
                }
              />

              {/* Future routes (Worker Profile, Booking flow, etc.) plug in here */}
            </Route>
          </Routes>
          </SocketProvider>
        </AuthProvider>
      </BrowserRouter>
    </HelmetProvider>
  );
}

export default App;
