import { lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import MainLayout from "./layouts/MainLayout";
import Home from "./pages/Home/Home";
import { AuthProvider } from "./context/AuthContext";
import { SocketProvider } from "./context/SocketContext";
import { LocationProvider } from "./context/LocationContext";
import useIsMobile from "./hooks/useIsMobile";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import BookingDetailRoute from "./mobile/BookingDetailRoute";
import GuestOnly from "./components/auth/GuestOnly";
import { LanguageProvider } from "./mobile/i18n/LanguageProvider.jsx";

// Route-level code splitting: each page is its own chunk, loaded on first visit.
// (Home stays eager so the landing page paints without an extra round trip.)
const Login = lazy(() => import("./pages/Auth/Login"));
const Register = lazy(() => import("./pages/Auth/Register"));
const RegisterWorker = lazy(() => import("./pages/Auth/RegisterWorker"));
const Unauthorized = lazy(() => import("./pages/Auth/Unauthorized"));
const VerifyEmail = lazy(() => import("./pages/Auth/VerifyEmail"));
const ForgotPassword = lazy(() => import("./pages/Auth/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/Auth/ResetPassword"));
const ChangePassword = lazy(() => import("./pages/Auth/ChangePassword"));
const Profile = lazy(() => import("./pages/Account/Profile"));
const Settings = lazy(() => import("./pages/Account/Settings"));
const WorkerVerification = lazy(() => import("./pages/Workers/WorkerVerification"));
const WorkerSearch = lazy(() => import("./pages/Workers/WorkerSearch"));
const ServiceCatalog = lazy(() => import("./pages/Services/ServiceCatalog"));
const UserDashboard = lazy(() => import("./pages/Dashboard/UserDashboard"));
const WorkerDashboard = lazy(() => import("./pages/Dashboard/WorkerDashboard"));
const AdminDashboard = lazy(() => import("./pages/Dashboard/AdminDashboard"));
const SuperAdminDashboard = lazy(() => import("./pages/Dashboard/SuperAdminDashboard"));
const AdminBookings = lazy(() => import("./pages/Dashboard/AdminBookings"));
const AdminBookingDetails = lazy(() => import("./pages/Dashboard/AdminBookingDetails"));
const MyComplaints = lazy(() => import("./pages/Dashboard/MyComplaints"));
const ComplaintDetails = lazy(() => import("./pages/Dashboard/ComplaintDetails"));
const AdminComplaints = lazy(() => import("./pages/Dashboard/AdminComplaints"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Notifications = lazy(() => import("./pages/Notifications/Notifications"));
const WorkerPublicProfile = lazy(() => import("./pages/Workers/WorkerPublicProfile"));
const LegalPage = lazy(() => import("./pages/Legal/LegalPage"));

// Mobile app flow (phone-sized screens only). See src/mobile/.
const Splash = lazy(() => import("./mobile/Splash"));
const Welcome = lazy(() => import("./mobile/Welcome"));
const MobileLogin = lazy(() => import("./mobile/MobileLogin"));
const LanguageScreen = lazy(() => import("./mobile/LanguageScreen"));
const RoleChoice = lazy(() => import("./mobile/RoleChoice"));
const GoogleCallback = lazy(() => import("./mobile/GoogleCallback"));
const LocationSetup = lazy(() => import("./mobile/LocationSetup"));
const MobileStaffLogin = lazy(() => import("./mobile/MobileStaffLogin"));
const MobileOtp = lazy(() => import("./mobile/MobileOtp"));
const MobileHome = lazy(() => import("./mobile/MobileHome"));
const MobileBook = lazy(() => import("./mobile/MobileBook"));
const MobileServices = lazy(() => import("./mobile/MobileServices"));
const MobileServiceDetail = lazy(() => import("./mobile/MobileServiceDetail"));
const MobileBookings = lazy(() => import("./mobile/MobileBookings"));
const MobileWallet = lazy(() => import("./mobile/MobileWallet"));
const MobileProfile = lazy(() => import("./mobile/MobileProfile"));
const MobileEditProfile = lazy(() => import("./mobile/MobileEditProfile"));
const MobileWorkerWork = lazy(() => import("./mobile/MobileWorkerWork"));
const MobileWorkFeed = lazy(() => import("./mobile/MobileWorkFeed"));
const AdminWorkPosts = lazy(() => import("./pages/Dashboard/AdminWorkPosts"));
import CustomerMobileRedirect from "./components/auth/CustomerMobileRedirect";

function App() {
  const isMobile = useIsMobile();

  // On phones: mobile screens. On desktop: the existing site. Mobile-only
  // routes fall back to the desktop home so the desktop site is unchanged.
  const mobileOnly = (el, fallback = "/") => (isMobile ? el : <Navigate to={fallback} replace />);
  const mobileOr = (mobileEl, desktopEl) => (isMobile ? mobileEl : desktopEl);

  return (
    <LanguageProvider>
    <HelmetProvider>
      <BrowserRouter>
        <AuthProvider>
          <LocationProvider>
          <SocketProvider>
          <Routes>
            <Route element={<MainLayout />}>
              <Route path="/" element={mobileOr(<Splash />, <Home />)} />

              {/* Auth */}
              <Route path="/login" element={mobileOnly(<MobileLogin />)} />
              {/* On phones, "create account" is the same phone-number sign-in: an account is made on first verify. */}
              <Route path="/register" element={mobileOnly(<MobileLogin />)} />
              <Route path="/register-worker" element={mobileOnly(<GuestOnly><RegisterWorker /></GuestOnly>)} />

              {/* Mobile customer app (phone only). */}
              <Route path="/language" element={mobileOnly(<LanguageScreen />, "/login")} />
              <Route path="/otp" element={mobileOnly(<MobileOtp />, "/login")} />
              <Route path="/role" element={mobileOnly(<RoleChoice />, "/login")} />
              {/* Staff sign in with email and password. Phones only; desktop keeps /login. */}
              <Route path="/staff-login" element={mobileOnly(<MobileStaffLogin />, "/login")} />
              <Route path="/welcome" element={mobileOnly(<Welcome />, "/login")} />
              {/* Google sends the person back here. Not limited to phones, so the return always lands. */}
              <Route path="/google-callback" element={mobileOnly(<GoogleCallback />)} />
              <Route
                path="/location-setup"
                element={mobileOnly(
                  <ProtectedRoute roles={["user"]}>
                    <LocationSetup />
                  </ProtectedRoute>,
                  "/login"
                )}
              />
              <Route path="/app" element={mobileOnly(<MobileHome />)} />
              <Route path="/app/services" element={mobileOnly(<MobileServices />)} />
              <Route path="/app/services/:categorySlug" element={mobileOnly(<MobileServiceDetail />)} />
              <Route path="/app/book" element={mobileOnly(<MobileBook />)} />
              <Route path="/app/bookings" element={mobileOnly(<MobileBookings />)} />
              <Route path="/app/wallet" element={mobileOnly(<MobileWallet />)} />
              <Route path="/app/profile" element={mobileOnly(<MobileProfile />)} />
              <Route path="/app/work" element={mobileOnly(<MobileWorkFeed />)} />
              <Route path="/app/workers/:workerId" element={mobileOnly(<MobileWorkerWork />)} />
              <Route
                path="/app/profile/edit"
                element={mobileOnly(
                  <ProtectedRoute roles={["user"]}>
                    <MobileEditProfile />
                  </ProtectedRoute>,
                  "/account/profile"
                )}
              />
              <Route path="/unauthorized" element={mobileOnly(<Unauthorized />)} />

              {/* PHASE 10B — email verification / password reset */}
              <Route path="/verify-email" element={mobileOnly(<VerifyEmail />)} />
              <Route path="/forgot-password" element={mobileOnly(<ForgotPassword />)} />
              <Route path="/reset-password" element={mobileOnly(<ResetPassword />)} />
              {/* Phones: a customer's password and profile screens are the app's own
                  (/app/profile), not these web pages. Workers keep theirs. */}
              <Route
                path="/account/change-password"
                element={mobileOnly(
                  <CustomerMobileRedirect to="/app/profile">
                    <ProtectedRoute>
                      <ChangePassword />
                    </ProtectedRoute>
                  </CustomerMobileRedirect>
                )}
              />
              <Route
                path="/account/profile"
                element={mobileOnly(
                  <CustomerMobileRedirect to="/app/profile/edit">
                    <ProtectedRoute>
                      <Profile />
                    </ProtectedRoute>
                  </CustomerMobileRedirect>
                )}
              />
              <Route
                path="/account/settings"
                element={mobileOnly(
                  <ProtectedRoute>
                    <Settings />
                  </ProtectedRoute>
                )}
              />

              {/* PHASE 8 — public worker discovery, no login required to browse */}
              <Route path="/workers/search" element={mobileOnly(<WorkerSearch />)} />

              {/* PHASE 9A — public service catalog, no login required to browse */}
              <Route path="/services" element={<ServiceCatalog />} />

              {/* Role-based dashboards — backend authorization remains the
                  source of truth; these guards are a UX convenience only. */}
              {/* The web customer dashboard is not part of the phone app: phones go to Home. */}
              <Route
                path="/user/dashboard"
                element={mobileOnly(
                  isMobile ? (
                    <Navigate to="/app" replace />
                  ) : (
                    <ProtectedRoute roles={["user"]}>
                      <UserDashboard />
                    </ProtectedRoute>
                  )
                )}
              />
              <Route
                path="/worker/dashboard"
                element={mobileOnly(
                  <ProtectedRoute roles={["worker"]}>
                    <WorkerDashboard />
                  </ProtectedRoute>
                )}
              />
              <Route
                path="/worker/verification"
                element={mobileOnly(
                  <ProtectedRoute roles={["worker"]}>
                    <WorkerVerification />
                  </ProtectedRoute>
                )}
              />
              <Route
                path="/admin/dashboard"
                element={mobileOnly(
                  <ProtectedRoute roles={["admin", "super_admin"]}>
                    <AdminDashboard />
                  </ProtectedRoute>
                )}
              />
              <Route
                path="/super-admin/dashboard"
                element={mobileOnly(
                  <ProtectedRoute roles={["super_admin"]}>
                    <SuperAdminDashboard />
                  </ProtectedRoute>
                )}
              />

              {/* PHASE 9B — admin booking operations + worker reassignment.
                  Backend enforces role + manage_bookings permission +
                  managedCities scope on every /admin/bookings/* call;
                  this route guard is UX convenience only, same as every
                  other dashboard route above. */}
              <Route
                path="/admin/bookings"
                element={mobileOnly(
                  <ProtectedRoute roles={["admin", "super_admin"]}>
                    <AdminBookings />
                  </ProtectedRoute>
                )}
              />
              <Route
                path="/admin/bookings/:bookingId"
                element={mobileOnly(
                  <ProtectedRoute roles={["admin", "super_admin"]}>
                    <AdminBookingDetails />
                  </ProtectedRoute>
                )}
              />

              {/* PHASE 9C — complaint + dispute management. Backend enforces
                  ownership (customer/worker) and manage_complaints +
                  managedCities scope (admin) on every /complaints* and
                  /admin/complaints* call; these guards are UX convenience
                  only, same as every other dashboard route above. */}
              <Route
                path="/complaints"
                element={mobileOnly(
                  <ProtectedRoute roles={["user", "worker"]}>
                    <MyComplaints />
                  </ProtectedRoute>
                )}
              />
              <Route
                path="/complaints/:complaintId"
                element={mobileOnly(
                  <ProtectedRoute roles={["user", "worker", "admin", "super_admin"]}>
                    <ComplaintDetails />
                  </ProtectedRoute>
                )}
              />
              <Route
                path="/admin/work-posts"
                element={mobileOnly(
                  <ProtectedRoute roles={["admin", "super_admin"]}>
                    <AdminWorkPosts />
                  </ProtectedRoute>
                )}
              />
              <Route
                path="/admin/complaints"
                element={mobileOnly(
                  <ProtectedRoute roles={["admin", "super_admin"]}>
                    <AdminComplaints />
                  </ProtectedRoute>
                )}
              />
              <Route
                path="/admin/complaints/:complaintId"
                element={mobileOnly(
                  <ProtectedRoute roles={["admin", "super_admin"]}>
                    <ComplaintDetails />
                  </ProtectedRoute>
                )}
              />


              {/* Static information pages (footer links) */}
              <Route path="/about" element={<LegalPage page="about" />} />
              <Route path="/contact" element={<LegalPage page="contact" />} />
              <Route path="/terms" element={<LegalPage page="terms" />} />
              <Route path="/privacy" element={<LegalPage page="privacy" />} />
              <Route path="/refund-policy" element={<LegalPage page="refund" />} />
              <Route path="/worker-agreement" element={<LegalPage page="worker-agreement" />} />

              {/* Public worker profile (shareable link). "/workers/search" is a
                  static segment, so it always wins over ":workerId". */}
              <Route path="/workers/:workerId" element={mobileOnly(<WorkerPublicProfile />)} />

              {/* Notification history (bell shows only the newest 20) */}
              <Route
                path="/notifications"
                element={mobileOnly(
                  <ProtectedRoute>
                    <Notifications />
                  </ProtectedRoute>
                )}
              />

              {/* Booking detail for the customer / worker that owns it.
                  Ownership is enforced by GET /bookings/:id on the server. */}
              <Route
                path="/bookings/:bookingId"
                element={mobileOnly(
                  <ProtectedRoute roles={["user", "worker"]}>
                    <BookingDetailRoute />
                  </ProtectedRoute>
                )}
              />

              {/* Catch-all */}
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
          </SocketProvider>
          </LocationProvider>
        </AuthProvider>
      </BrowserRouter>
    </HelmetProvider>
    </LanguageProvider>
  );
}

export default App;
