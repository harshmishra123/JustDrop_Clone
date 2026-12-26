"use client";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  MessageCirclePlus,
  X,
  Clock,
  Trash2,
} from "lucide-react";

type TopicId = "credits" | "waiting" | "video" | "change" | "account";

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

interface TopicCategory {
  id: TopicId;
  label: string;
  faqs: FaqItem[];
}

interface SupportTicket {
  id: string;
  topicId: TopicId;
  topicLabel: string;
  message: string;
  contact: string;
  status: "OPEN";
  createdAt: string;
}

const TICKETS_STORAGE_KEY = "justdrop_support_tickets";

const TOPICS: TopicCategory[] = [
  {
    id: "credits",
    label: "Credits and payment",
    faqs: [
      {
        id: "credits-per-reel",
        question: "How many credits does a reel use?",
        answer:
          "Each reel edit uses 1 credit. You get 1 free credit refreshed automatically every day at midnight, so you can create a reel daily without paying.",
      },
      {
        id: "paid-no-credits",
        question: "I paid, but I see no credits",
        answer:
          "Payments can take a minute or two to reflect. Try refreshing the app and checking your balance under Profile → Credits. If it still does not show up after 10 minutes, tap Report a problem below and share your payment reference.",
      },
      {
        id: "refund",
        question: "Can I get my money back?",
        answer:
          "If a credit pack purchase went through by mistake or a reel failed due to a technical issue on our side, we are happy to refund or restore your credit. Submit a ticket below with the date and details.",
      },
      {
        id: "credit-expiry",
        question: "How long can I use my credits?",
        answer:
          "Daily free credits reset each day at midnight and do not roll over. Any paid credits you purchase stay in your account and do not expire.",
      },
    ],
  },
  {
    id: "waiting",
    label: "Waiting time",
    faqs: [
      {
        id: "how-long",
        question: "How long does it take to make a reel?",
        answer:
          "Most reels finish rendering in under 1 to 2 minutes depending on clip length and your internet speed. Longer raw clips or higher resolution uploads can take slightly longer.",
      },
      {
        id: "stuck-processing",
        question: "My reel seems stuck on processing",
        answer:
          "Keep the tab open while rendering is active. If progress has not moved for more than 5 minutes, refresh the page and try again—your credit is only kept for completed edits.",
      },
      {
        id: "close-app",
        question: "Can I close the app while it renders?",
        answer:
          "For best results, leave the app open until your reel finishes and appears under My reels. Closing early may interrupt the local video processing step.",
      },
    ],
  },
  {
    id: "video",
    label: "My video",
    faqs: [
      {
        id: "supported-formats",
        question: "What videos work best for recording?",
        answer:
          "Record vertically (9:16) in bright lighting with your phone held steady. Speak clearly about one product in a quiet spot—MP4 and MOV clips under 90 seconds work best.",
      },
      {
        id: "audio-issue",
        question: "My voice sounds low or captions are off",
        answer:
          "Try recording closer to the microphone and avoiding heavy background music. If captions miss a product name or price, you can re-edit the reel from the player.",
      },
      {
        id: "missing-reel",
        question: "Where did my saved reel go?",
        answer:
          "Your created reels appear under My reels on your dashboard. Reels are stored on this device in browser storage, so clearing site data or deleting your account will remove them.",
      },
    ],
  },
  {
    id: "change",
    label: "Change and save",
    faqs: [
      {
        id: "edit-after",
        question: "Can I change my reel after it is made?",
        answer:
          "Yes. Open any rendered reel from My reels and tap to re-edit it with updated details, captions, or branding.",
      },
      {
        id: "download-reel",
        question: "How do I save or post my reel?",
        answer:
          "Tap a reel on your dashboard to watch or download it, or use the Upload button to publish directly to your connected social accounts.",
      },
      {
        id: "change-branding",
        question: "How do I update my logo or WhatsApp number?",
        answer:
          "Go to Profile from your dashboard to update your business name, logo, category, or the WhatsApp number shown in your reels.",
      },
    ],
  },
  {
    id: "account",
    label: "My account",
    faqs: [
      {
        id: "connect-socials",
        question: "How do I connect my social accounts?",
        answer:
          "Open Connected accounts from your dashboard (or Profile → Connected social accounts) to verify and link your social profiles.",
      },
      {
        id: "sign-out-data",
        question: "Will signing out delete my reels?",
        answer:
          "No. Signing out keeps your saved profile and reels on this device so they are ready when you come back.",
      },
      {
        id: "delete-account",
        question: "How do I delete my account?",
        answer:
          "Open Profile and tap Delete my account at the bottom. This permanently clears your saved profile and reels from this device.",
      },
    ],
  },
];

function formatTicketTime(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function SupportPage() {
  const router = useRouter();
  const [selectedTopicId, setSelectedTopicId] = useState<TopicId>("credits");
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  // Report a problem modal state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportTopicId, setReportTopicId] = useState<TopicId>("credits");
  const [reportMessage, setReportMessage] = useState("");
  const [reportContact, setReportContact] = useState("");
  const [reportError, setReportError] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(TICKETS_STORAGE_KEY) || "[]");
      if (Array.isArray(raw)) setTickets(raw);
    } catch {}
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2400);
  };

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/dashboard");
    }
  };

  const activeTopic = TOPICS.find((t) => t.id === selectedTopicId) || TOPICS[0];

  const handleSelectTopic = (id: TopicId) => {
    setSelectedTopicId(id);
    setOpenFaqId(null);
  };

  const openReportModal = () => {
    setReportTopicId(selectedTopicId);
    setReportError("");
    setReportOpen(true);
  };

  const handleSubmitTicket = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reportMessage.trim();
    if (!trimmed) {
      setReportError("Please tell us briefly what went wrong.");
      return;
    }

    const topic = TOPICS.find((t) => t.id === reportTopicId) || TOPICS[0];
    const newTicket: SupportTicket = {
      id: `tkt-${Date.now()}`,
      topicId: topic.id,
      topicLabel: topic.label,
      message: trimmed,
      contact: reportContact.trim(),
      status: "OPEN",
      createdAt: formatTicketTime(new Date()),
    };

    const next = [newTicket, ...tickets];
    setTickets(next);
    try {
      localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(next));
    } catch {}

    setReportMessage("");
    setReportContact("");
    setReportError("");
    setReportOpen(false);
    showToast("Ticket submitted");
  };

  const handleDeleteTicket = (id: string) => {
    const next = tickets.filter((t) => t.id !== id);
    setTickets(next);
    try {
      localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(next));
    } catch {}
    showToast("Ticket removed");
  };

  return (
    <div className="min-h-screen px-5 pt-5 pb-12 bg-[#F4EFEA] relative">
      {/* Top Bar */}
      <header className="mb-5">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Go back"
          className="-ml-1.5 p-1.5 rounded-full hover:bg-black/5 active:scale-95 transition"
        >
          <ArrowLeft className="w-6 h-6 text-[#111111]" />
        </button>
      </header>

      {/* Title */}
      <h1 className="font-serif-display text-[32px] font-bold leading-tight text-[#111111]">
        Support
      </h1>

      {/* Common questions */}
      <section className="mt-5">
        <h2 className="font-serif-display text-[21px] font-bold leading-snug text-[#111111]">
          Common questions
        </h2>

        {/* Topic Filter Pills */}
        <div className="flex flex-wrap gap-2.5 mt-4" role="tablist" aria-label="Support topics">
          {TOPICS.map((topic) => {
            const isActive = topic.id === selectedTopicId;
            return (
              <button
                key={topic.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectTopic(topic.id)}
                className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[15px] font-semibold transition active:scale-[0.98] ${
                  isActive
                    ? "bg-[#111111] text-white border border-[#111111]"
                    : "bg-[#FAF8F5] text-[#111111] border border-[#DDD6CC] hover:bg-black/[0.03]"
                }`}
              >
                {isActive && <Check className="w-4 h-4 stroke-[2.5]" />}
                {topic.label}
              </button>
            );
          })}
        </div>

        {/* FAQ Accordion List */}
        <div className="mt-5 divide-y divide-[#DFD8CE] border-b border-[#DFD8CE]">
          {activeTopic.faqs.map((faq) => {
            const isOpen = openFaqId === faq.id;
            return (
              <div key={faq.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                  className="w-full flex items-center justify-between gap-4 py-[18px] text-left hover:bg-black/[0.015] transition"
                >
                  <span className="text-[15.5px] font-semibold leading-snug text-[#111111]">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={`w-[18px] h-[18px] text-[#5C5852] shrink-0 transition-transform duration-200 ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="pb-4 pr-6 text-[14px] leading-relaxed text-[#5C5852]">
                    {faq.answer}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Not answered here? */}
      <section className="mt-8">
        <h2 className="font-serif-display text-[21px] font-bold leading-snug text-[#111111]">
          Not answered here?
        </h2>
        <button
          type="button"
          onClick={openReportModal}
          className="w-full mt-4 py-4 px-5 bg-[#111111] text-white rounded-full font-semibold text-[15.5px] flex items-center justify-center gap-2.5 hover:bg-black/90 active:scale-[0.99] transition"
        >
          <MessageCirclePlus className="w-[19px] h-[19px]" />
          Report a problem
        </button>
      </section>

      {/* My tickets */}
      <section className="mt-9">
        <h2 className="font-serif-display text-[21px] font-bold leading-snug text-[#111111]">
          My tickets
        </h2>
        {tickets.length === 0 ? (
          <p className="text-[#5C5852] text-[14.5px] mt-1.5">
            You have not sent us anything yet.
          </p>
        ) : (
          <div className="mt-3.5 space-y-3">
            {tickets.map((ticket) => (
              <div
                key={ticket.id}
                className="bg-[#FAF8F5] border border-[#DDD6CC] rounded-2xl p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-mono-label text-[10px] uppercase bg-[#F9EBC4] text-[#6B4A00] px-2 py-0.5 rounded-full">
                        <Clock className="w-3 h-3" />
                        {ticket.status}
                      </span>
                      <span className="text-[12px] font-medium text-[#5C5852]">
                        {ticket.topicLabel}
                      </span>
                    </div>
                    <p className="text-[14.5px] text-[#111111] mt-2 leading-relaxed whitespace-pre-wrap break-words">
                      {ticket.message}
                    </p>
                    <p className="text-[12px] text-[#6F6A63] mt-2">
                      {ticket.createdAt}
                      {ticket.contact ? ` · ${ticket.contact}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteTicket(ticket.id)}
                    aria-label="Remove ticket"
                    title="Remove ticket"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[#6F6A63] hover:text-[#B33A2B] hover:bg-[#F8DFDF] shrink-0 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Report a problem modal */}
      {reportOpen && (
        <div className="fixed inset-0 bg-black/45 flex items-end sm:items-center justify-center z-50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-problem-title"
            className="w-full max-w-[390px] bg-[#FAF8F5] rounded-3xl p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h2
                id="report-problem-title"
                className="font-serif-display text-[24px] font-bold text-[#111111]"
              >
                Report a problem
              </h2>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                aria-label="Close"
                className="w-8 h-8 -mr-1 -mt-0.5 rounded-full flex items-center justify-center text-[#5C5852] hover:bg-black/5 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-[#5C5852] text-[13.5px] mt-1.5 leading-relaxed">
              Share what happened and it will be saved under My tickets.
            </p>

            <form onSubmit={handleSubmitTicket} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="ticket-topic"
                  className="block text-[13px] font-semibold text-[#111111] mb-1.5"
                >
                  Topic
                </label>
                <select
                  id="ticket-topic"
                  value={reportTopicId}
                  onChange={(e) => setReportTopicId(e.target.value as TopicId)}
                  className="w-full bg-white border border-[#DDD6CC] rounded-2xl px-4 py-3 text-[15px] text-[#111111] outline-none focus:border-[#111111]"
                >
                  {TOPICS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="ticket-message"
                  className="block text-[13px] font-semibold text-[#111111] mb-1.5"
                >
                  What went wrong?
                </label>
                <textarea
                  id="ticket-message"
                  rows={4}
                  autoFocus
                  value={reportMessage}
                  onChange={(e) => {
                    setReportMessage(e.target.value);
                    if (reportError) setReportError("");
                  }}
                  placeholder="Describe the issue..."
                  className="w-full bg-white border border-[#DDD6CC] rounded-2xl px-4 py-3 text-[15px] text-[#111111] outline-none focus:border-[#111111] resize-none"
                />
                {reportError && (
                  <p className="text-[#B33A2B] text-[12.5px] mt-1.5">{reportError}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="ticket-contact"
                  className="block text-[13px] font-semibold text-[#111111] mb-1.5"
                >
                  WhatsApp or email <span className="font-normal text-[#6F6A63]">(optional)</span>
                </label>
                <input
                  id="ticket-contact"
                  type="text"
                  value={reportContact}
                  onChange={(e) => setReportContact(e.target.value)}
                  placeholder="So we can reply to you"
                  className="w-full bg-white border border-[#DDD6CC] rounded-2xl px-4 py-3 text-[15px] text-[#111111] outline-none focus:border-[#111111]"
                />
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="submit"
                  className="w-full py-3.5 rounded-full font-semibold text-white bg-[#111111] hover:bg-black/90 transition"
                >
                  Send ticket
                </button>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="w-full py-2 text-[#111111] font-medium text-[15px]"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-[#111111] text-white text-[13px] font-medium px-4 py-2.5 rounded-full shadow-lg z-50 whitespace-nowrap">
          {toast}
        </div>
      )}
    </div>
  );
}
