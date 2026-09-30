/**
 * Static content for the public information pages (About, Contact, Terms,
 * Privacy, Refund, Worker Agreement).
 *
 * IMPORTANT: the legal texts below are reasonable, India-oriented starting
 * templates written to match how the platform actually works (marketplace,
 * cash + Razorpay payments, commission, complaints). They are NOT legal
 * advice. Have a qualified lawyer review and adapt them (company name,
 * registered address, grievance officer, jurisdiction) before public launch.
 */
import { CONTACT } from "../../constants";

export const LEGAL_UPDATED = "1 September 2026";

export const PAGES = {
  about: {
    title: "About KaamSetu",
    description: "KaamSetu connects customers with verified local service professionals.",
    sections: [
      {
        heading: "Who we are",
        body: [
          "KaamSetu (Har Kaam Ke Liye, Sahi Insaan Se Jude) is a marketplace that connects customers with verified electricians, plumbers, carpenters, painters, AC technicians and other skilled workers.",
        ],
      },
      {
        heading: "What we do",
        body: [
          "Customers describe the job, pick from verified and available workers near them, and track the booking from request to completion. Workers get a steady stream of local jobs and transparent earnings.",
          "Every worker is reviewed by our team before they can receive bookings. Ratings and reviews from completed jobs help the next customer choose well.",
        ],
      },
      {
        heading: "Our promise",
        body: [
          "Clear pricing, verified professionals, secure payments (UPI, cards, net banking or cash) and a complaints process with real people behind it.",
        ],
      },
    ],
  },

  contact: {
    title: "Contact us",
    description: "Reach the KaamSetu support team.",
    sections: [
      {
        heading: "Customer & worker support",
        body: [
          `Email: ${CONTACT.supportEmail}`,
          `Phone: ${CONTACT.supportPhone}`,
          "For an issue with a specific booking, please raise a complaint from your dashboard so our team can see the full booking history.",
        ],
      },
      {
        heading: "Emergency",
        body: [`Urgent job? Call ${CONTACT.emergencyPhone}.`],
      },
    ],
  },

  terms: {
    title: "Terms of Service",
    description: "The terms that apply when you use KaamSetu.",
    updated: true,
    sections: [
      {
        heading: "1. About these terms",
        body: [
          "By creating an account or using KaamSetu you agree to these terms. If you do not agree, please do not use the platform.",
        ],
      },
      {
        heading: "2. Our role",
        body: [
          "KaamSetu is a marketplace that helps customers find and book independent service professionals (\"workers\"). Workers are not employees of KaamSetu. The service contract for a job is between the customer and the worker; KaamSetu provides the platform, verification, payments and dispute handling.",
        ],
      },
      {
        heading: "3. Accounts",
        body: [
          "You must provide accurate information, keep your password confidential and be at least 18 years old. You are responsible for activity on your account. We may suspend accounts that violate these terms or applicable law.",
        ],
      },
      {
        heading: "4. Bookings",
        body: [
          "A booking is a request to a worker. It becomes confirmed when the worker accepts it. Either side may cancel before work starts in line with the cancellation rules shown in the app. Prices shown or agreed at completion are final unless a complaint is raised and resolved.",
        ],
      },
      {
        heading: "5. Payments and commission",
        body: [
          "Customers can pay by cash or online (processed by Razorpay). KaamSetu charges workers a platform commission on completed jobs; the current rate is shown in the worker's earnings screen. Workers who collect cash agree to settle the applicable commission with KaamSetu.",
        ],
      },
      {
        heading: "6. Conduct",
        body: [
          "Do not misuse the platform: no false reviews, harassment, fraud, off-platform payment avoidance, or attempts to access other users' data. Reviews must reflect a real completed job.",
        ],
      },
      {
        heading: "7. Complaints and disputes",
        body: [
          "If something goes wrong, raise a complaint from your dashboard. Our team reviews it and may contact both parties, and may adjust payments or worker status based on the outcome.",
        ],
      },
      {
        heading: "8. Liability",
        body: [
          "To the extent permitted by law, KaamSetu is not liable for the quality of work performed by workers or for indirect losses. Nothing in these terms limits liability that cannot be limited under Indian law.",
        ],
      },
      {
        heading: "9. Changes and governing law",
        body: [
          "We may update these terms; continued use after an update means you accept it. These terms are governed by the laws of India, and the courts at the location of our registered office have jurisdiction.",
        ],
      },
      {
        heading: "10. Contact",
        body: [`Questions about these terms: ${CONTACT.supportEmail}.`],
      },
    ],
  },

  privacy: {
    title: "Privacy Policy",
    description: "How KaamSetu collects, uses and protects your personal data.",
    updated: true,
    sections: [
      {
        heading: "1. What we collect",
        body: [
          "Account details (name, email, phone, password stored only as a secure hash), profile photo, city and address for bookings, worker profile details (skills, categories, experience), booking and payment records, reviews and complaints, and technical data such as device and log information. If you choose \"Use my location\", we use your coordinates only to rank nearby workers.",
        ],
      },
      {
        heading: "2. How we use it",
        body: [
          "To create and secure your account, match customers with workers, process payments and commissions, send booking and security notifications (in-app and by email), prevent fraud, resolve complaints and improve the service.",
        ],
      },
      {
        heading: "3. Who we share it with",
        body: [
          "When you book, the worker sees the details needed to do the job (your name, phone, address, job description) and vice versa. We use service providers for payments (Razorpay), email delivery, image hosting (Cloudinary) and hosting/infrastructure. We do not sell your personal data. We may disclose data when required by law.",
        ],
      },
      {
        heading: "4. Security and retention",
        body: [
          "We use encrypted connections, hashed passwords, access controls and audit logging. We keep data for as long as your account is active and as needed for legal, tax and dispute purposes.",
        ],
      },
      {
        heading: "5. Your choices",
        body: [
          "You can view and edit your profile, change your password and remove your profile photo from the Account pages. To request correction or deletion of your data, or to withdraw consent, contact us at the address below and we will respond in line with applicable Indian law, including the Digital Personal Data Protection Act, 2023.",
        ],
      },
      {
        heading: "6. Grievance contact",
        body: [`Email: ${CONTACT.supportEmail}`],
      },
    ],
  },

  refund: {
    title: "Refund & Cancellation Policy",
    description: "When cancellations and refunds apply on KaamSetu.",
    updated: true,
    sections: [
      {
        heading: "1. Cancelling a booking",
        body: [
          "Customers can cancel a booking from their dashboard while it is pending or accepted, before the worker starts the job. Workers can reject a pending booking.",
        ],
      },
      {
        heading: "2. Online payments",
        body: [
          "Online payments are charged after the job is completed. If a payment is charged but the booking is not completed, or you were charged incorrectly, raise a complaint and our team will review it. Approved refunds are returned to the original payment method; timing depends on your bank or payment provider.",
        ],
      },
      {
        heading: "3. Cash payments",
        body: [
          "For cash jobs you pay the worker directly after completion. Disputes about cash jobs are handled through the complaints process.",
        ],
      },
      {
        heading: "4. Poor work or no-show",
        body: [
          "If a worker does not arrive or the work is not acceptable, raise a complaint from the booking within a reasonable time. Outcomes can include a re-visit, partial or full refund, or action against the worker.",
        ],
      },
    ],
  },

  "worker-agreement": {
    title: "Worker Agreement",
    description: "Terms for service professionals who join KaamSetu.",
    updated: true,
    sections: [
      {
        heading: "1. Independent professional",
        body: [
          "You provide services as an independent professional, not as an employee of KaamSetu. You are responsible for your tools, taxes and the quality and safety of your work.",
        ],
      },
      {
        heading: "2. Verification",
        body: [
          "You must provide accurate details. KaamSetu reviews your profile before you can receive bookings and may suspend or remove your profile if information is false or standards are not met.",
        ],
      },
      {
        heading: "3. Jobs and conduct",
        body: [
          "Accept only jobs you can complete, arrive on time, treat customers with respect and complete work as described. Do not take bookings or payments off-platform to avoid commission.",
        ],
      },
      {
        heading: "4. Commission and settlement",
        body: [
          "KaamSetu charges a platform commission on completed jobs. For online payments, commission is deducted before your earnings are calculated. For cash jobs, you agree to settle the commission due with KaamSetu when it is requested.",
        ],
      },
      {
        heading: "5. Ratings and complaints",
        body: [
          "Customer reviews and complaints affect your profile visibility. Repeated valid complaints can lead to suspension.",
        ],
      },
    ],
  },
};
