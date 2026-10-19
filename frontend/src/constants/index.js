import {
  FiZap,
  FiTool,
  FiDroplet,
  FiHome,
  FiWind,
  FiShield,
  FiCamera,
  FiLayers,
  FiGrid,
} from "react-icons/fi";
import { GiStoneWall, GiPaintRoller } from "react-icons/gi";

export const APP_NAME = "KaamSetu";
export const APP_TAGLINE = "Har Kaam Ke Liye, Sahi Insaan Se Jude.";

export const CONTACT = {
  supportPhone: "+91 1800-123-4567",
  supportEmail: "support@kaamsetu.in",
  emergencyPhone: "+91 1800-999-0000",
};

export const NAV_LINKS = [
  { label: "Home", href: "/", end: true },
  { label: "About Us", href: "/about" },
  {
    label: "Services",
    href: "/services",
    children: [
      { label: "Electrician", href: "/workers/search?q=Electrician" },
      { label: "Plumber", href: "/workers/search?q=Plumber" },
      { label: "Carpenter", href: "/workers/search?q=Carpenter" },
      { label: "Painter", href: "/workers/search?q=Painter" },
      { label: "All Services", href: "/services" },
    ],
  },
  { label: "How It Works", href: "/#how-it-works" },
  { label: "For Workers", href: "/register-worker", workerOnly: true },
  { label: "Blog", href: "/blog" },
  { label: "Contact Us", href: "/contact" },
];

export const LANGUAGES = [
  { code: "en", label: "EN" },
  { code: "hi", label: "हिं" },
];

export const CATEGORIES = [
  { id: "electrician", name: "Electrician", icon: FiZap, count: "4,200+" },
  { id: "plumber", name: "Plumber", icon: FiDroplet, count: "3,800+" },
  { id: "painter", name: "Painter", icon: GiPaintRoller, count: "2,600+" },
  { id: "carpenter", name: "Carpenter", icon: FiTool, count: "3,100+" },
  { id: "ac-repair", name: "AC Repair", icon: FiWind, count: "2,900+" },
  { id: "mason", name: "Mason", icon: GiStoneWall, count: "1,900+" },
  { id: "interior", name: "Interior Design", icon: FiLayers, count: "980+" },
  { id: "cctv", name: "CCTV Install", icon: FiCamera, count: "1,400+" },
  { id: "cleaning", name: "Cleaning", icon: FiHome, count: "5,000+" },
  { id: "more", name: "View All", icon: FiGrid, count: "20+ Trades" },
];

export const STATS = [
  { id: "workers", label: "Verified Workers", value: 52000, suffix: "+" },
  { id: "cities", label: "Cities Served", value: 120, suffix: "+" },
  { id: "bookings", label: "Bookings Completed", value: 8_40_000, suffix: "+" },
  { id: "rating", label: "Average Rating", value: 4.8, suffix: "/5", decimals: 1 },
];

export const WHY_CHOOSE_US = [
  {
    id: "verified",
    icon: FiShield,
    title: "Admin-Reviewed Professionals",
    description: "Every professional is reviewed by a KaamSetu admin before their profile is listed.",
  },
  {
    id: "pricing",
    icon: FiTool,
    title: "Fair, Transparent Pricing",
    description: "Pay only after the job is complete, by cash or online.",
  },
  {
    id: "complaints",
    icon: FiLayers,
    title: "Complaints Are Reviewed",
    description: "If work is not right, raise a complaint from your booking. Our team reviews every complaint.",
  },
];

export const HOW_IT_WORKS = [
  { id: "search", title: "Search", description: "Tell us what you need and where." },
  { id: "choose", title: "Choose Worker", description: "Compare approved profiles, ratings & completed jobs." },
  { id: "book", title: "Book", description: "Confirm a time slot that works for you." },
  { id: "track", title: "Track", description: "Follow each status change as the worker responds." },
  { id: "complete", title: "Complete", description: "Job marked complete. Payment follows the completed job." },
  { id: "review", title: "Review", description: "Rate your experience to help the community." },
];

export const FAQS = [
  {
    question: "How does KaamSetu verify its workers?",
    answer:
      "Every worker profile is reviewed by a KaamSetu admin before it is approved. Only approved profiles appear in search and can receive bookings.",
  },
  {
    question: "What if I'm not satisfied with the work?",
    answer:
      "You can raise a complaint from your booking details. Our team reviews each complaint and records the outcome. KaamSetu does not currently offer a service warranty.",
  },
  {
    question: "How fast is emergency booking?",
    answer:
      "We cannot guarantee a response time. Availability depends on approved workers in your city and service category.",
  },
  {
    question: "Are the prices fixed or negotiable?",
    answer:
      "Each worker lists their rates on their profile. The final amount is recorded when the job is completed, and that is the amount you pay.",
  },
  {
    question: "Can I become a KaamSetu partner?",
    answer:
      "Yes. Register as a worker and provide your details. Your profile is reviewed by an admin before it is listed.",
  },
];

export const FOOTER_LINKS = {
  company: [
    { label: "About Us", href: "/about" },
    { label: "Find a Worker", href: "/workers/search" },
    { label: "Become a Partner", href: "/register-worker", workerOnly: true },
  ],
  support: [
    { label: "Help Center", href: "/contact" },
    { label: "Contact Us", href: "/contact" },
    { label: "Emergency Booking", href: "/#emergency" },
  ],
  legal: [
    { label: "Terms of Service", href: "/terms" },
    { label: "Privacy Policy", href: "/privacy" },
    { label: "Refund Policy", href: "/refund-policy" },
    { label: "Worker Agreement", href: "/worker-agreement", workerOnly: true },
  ],
};

export const SOCIAL_LINKS = [
  { id: "facebook", label: "Facebook", href: "https://facebook.com/kaamsetu" },
  { id: "instagram", label: "Instagram", href: "https://instagram.com/kaamsetu" },
  { id: "twitter", label: "Twitter", href: "https://twitter.com/kaamsetu" },
  { id: "linkedin", label: "LinkedIn", href: "https://linkedin.com/company/kaamsetu" },
  { id: "youtube", label: "YouTube", href: "https://youtube.com/@kaamsetu" },
];
