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
    title: "Verified & Background Checked",
    description: "Every professional passes ID, police and skill verification before taking a single booking.",
  },
  {
    id: "pricing",
    icon: FiTool,
    title: "Fair, Transparent Pricing",
    description: "Market-tested rates and the full estimate upfront — no hidden charges, no surprises on the bill.",
  },
  {
    id: "warranty",
    icon: FiLayers,
    title: "Service Warranty",
    description: "Every job comes with a workmanship warranty — redo it free if it's not right.",
  },
];

export const HOW_IT_WORKS = [
  { id: "search", title: "Search", description: "Tell us what you need and where." },
  { id: "choose", title: "Choose Worker", description: "Compare verified profiles, ratings & rates." },
  { id: "book", title: "Book", description: "Confirm a time slot that works for you." },
  { id: "track", title: "Track", description: "Watch your worker arrive in real time." },
  { id: "complete", title: "Complete", description: "Job done, warranty activated automatically." },
  { id: "review", title: "Review", description: "Rate your experience to help the community." },
];

export const FEATURED_WORKERS = [
  {
    id: "w1",
    name: "Ramesh Yadav",
    profession: "Electrician",
    city: "Delhi",
    rating: 4.9,
    experience: "8 yrs",
    verified: true,
    image:
      "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?q=80&w=400&auto=format&fit=crop",
  },
  {
    id: "w2",
    name: "Suresh Kumar",
    profession: "Plumber",
    city: "Mumbai",
    rating: 4.8,
    experience: "6 yrs",
    verified: true,
    image:
      "https://images.unsplash.com/photo-1560250097-0b93528c311a?q=80&w=400&auto=format&fit=crop",
  },
  {
    id: "w3",
    name: "Anita Devi",
    profession: "Interior Designer",
    city: "Bengaluru",
    rating: 5.0,
    experience: "5 yrs",
    verified: true,
    image:
      "https://images.unsplash.com/photo-1580489944761-15a19d654956?q=80&w=400&auto=format&fit=crop",
  },
  {
    id: "w4",
    name: "Mohan Lal",
    profession: "Carpenter",
    city: "Pune",
    rating: 4.7,
    experience: "10 yrs",
    verified: true,
    image:
      "https://images.unsplash.com/photo-1601233749202-95d04d5b3c00?q=80&w=400&auto=format&fit=crop",
  },
];

export const TESTIMONIALS = [
  {
    id: "t1",
    name: "Priya Sharma",
    city: "Gurugram",
    rating: 5,
    quote:
      "Booked an electrician at 9 PM and he was at my door in 25 minutes. Fixed the issue and explained everything clearly.",
    image: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?q=80&w=200&auto=format&fit=crop",
  },
  {
    id: "t2",
    name: "Arjun Mehta",
    city: "Noida",
    rating: 5,
    quote:
      "The pricing was transparent from the start. No last-minute additions. Will definitely use KaamSetu again.",
    image: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?q=80&w=200&auto=format&fit=crop",
  },
  {
    id: "t3",
    name: "Neha Kapoor",
    city: "Hyderabad",
    rating: 4,
    quote:
      "Loved the tracking feature — I could see exactly when the painter would arrive. Very professional service.",
    image: "https://images.unsplash.com/photo-1487412720507-e7ab37603c6f?q=80&w=200&auto=format&fit=crop",
  },
];

export const CITIES_WE_SERVE = [
  { id: "delhi", name: "Delhi NCR", workers: "8,400+" },
  { id: "mumbai", name: "Mumbai", workers: "7,100+" },
  { id: "bengaluru", name: "Bengaluru", workers: "6,300+" },
  { id: "pune", name: "Pune", workers: "4,200+" },
  { id: "hyderabad", name: "Hyderabad", workers: "4,000+" },
  { id: "chennai", name: "Chennai", workers: "3,600+" },
  { id: "kolkata", name: "Kolkata", workers: "2,900+" },
  { id: "ahmedabad", name: "Ahmedabad", workers: "2,400+" },
];

export const FAQS = [
  {
    id: "f1",
    question: "How does KaamSetu verify its workers?",
    answer:
      "Every worker undergoes identity verification, police background checks, and a skill assessment before being approved to take bookings on the platform.",
  },
  {
    id: "f2",
    question: "What if I'm not satisfied with the work?",
    answer:
      "All bookings include a service warranty. If the work doesn't meet the agreed standard, we'll arrange a free re-visit or a refund as applicable.",
  },
  {
    id: "f3",
    question: "How fast is emergency booking?",
    answer:
      "For select categories in serviceable areas, we aim to connect you with a verified worker within 30 minutes of booking.",
  },
  {
    id: "f4",
    question: "Are the prices fixed or negotiable?",
    answer:
      "You get a transparent cost estimate before confirming a booking. What you see is what you pay — no hidden charges.",
  },
  {
    id: "f5",
    workerOnly: true,
    question: "Can I become a KaamSetu partner?",
    answer:
      "Yes. Skilled workers, contractors, and businesses can all apply to join as verified partners from the Become a Partner section.",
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
