import { useState } from "react";
import { FiGrid, FiPlusCircle, FiCalendar, FiAlertCircle } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import AdminPanelLayout from "../../layouts/AdminPanelLayout";
import CustomerOverview from "../../components/dashboard/CustomerOverview";
import BookingCreateForm from "../../components/dashboard/BookingCreateForm";
import MyBookingsPanel from "../../components/dashboard/MyBookingsPanel";
import { Panel } from "../../components/dashboard/ui";

function UserDashboard() {
  const { user } = useAuth();
  // Bumping this forces MyBookingsPanel to reload right after a new booking.
  const [refreshKey, setRefreshKey] = useState(0);

  const sections = [
    {
      id: "overview",
      label: "Overview",
      icon: FiGrid,
      description: "Your bookings, spending and latest job status.",
      render: () => <CustomerOverview user={user} />,
    },
    {
      id: "book",
      label: "Book a service",
      icon: FiPlusCircle,
      description: "Tell us what you need — we match you with an approved worker in your city.",
      render: () => (
        <Panel>
          <BookingCreateForm onCreated={() => setRefreshKey((k) => k + 1)} />
        </Panel>
      ),
    },
    {
      id: "bookings",
      label: "My bookings",
      icon: FiCalendar,
      description: "Track, cancel, pay and review your bookings.",
      render: () => (
        <Panel>
          <MyBookingsPanel refreshKey={refreshKey} />
        </Panel>
      ),
    },
    { id: "complaints", label: "Help & complaints", icon: FiAlertCircle, to: "/complaints" },
  ];

  return <AdminPanelLayout sections={sections} />;
}

export default UserDashboard;
