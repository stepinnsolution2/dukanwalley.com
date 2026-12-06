"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { SITE_URL } from "@/lib/seo";
import { WHATSAPP_ICON, whatsappLink } from "@/lib/whatsapp";

// Green WhatsApp button in the bottom-right corner of shop pages (Admin › Settings › WhatsApp).
// Left out where it would sit on top of a form or another floating control.
const HIDDEN_PATHS = /^\/(checkout|admin|vendor|sales|auth|unsubscribe|darzi)(\/|$)/;

export function WhatsAppButton({ digits, name, hours }: { digits: string; name: string; hours: string | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  if (HIDDEN_PATHS.test(pathname)) return null;

  // The message mentions the product, so the question arrives with its link.
  const href = whatsappLink(
    digits,
    pathname.startsWith("/products/") ? `Hi ${name}, I have a question about this product: ${SITE_URL}${pathname}` : `Hi ${name}, I need some help.`,
  );

  return (
    <div className="fixed bottom-4 right-4 z-30 flex flex-col items-end gap-2 print:hidden">
      {open ? (
        <div className="w-64 rounded-2xl border border-zinc-200 bg-white p-4 text-sm shadow-xl" role="dialog" aria-label="WhatsApp support">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-semibold text-zinc-900">{name}</p>
              <p className="text-xs text-zinc-500">DukanWalley customer support{hours ? ` · ${hours}` : ""}</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="-mr-1 -mt-1 rounded p-1 text-zinc-400 hover:text-zinc-700">
              ×
            </button>
          </div>
          <p className="mt-3 rounded-xl bg-zinc-100 px-3 py-2 text-zinc-700">Assalam-o-Alaikum! How can I help you with your order or a product?</p>
          <a
            href={href}
            target="_blank"
            rel="noopener"
            className="mt-3 flex items-center justify-center gap-2 rounded-full bg-[#25D366] px-4 py-2 font-semibold text-white hover:bg-[#1ebe5b]"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
              <path d={WHATSAPP_ICON} />
            </svg>
            Chat on WhatsApp
          </a>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Chat with ${name} on WhatsApp`}
        title={`Chat with ${name} on WhatsApp`}
        className="flex items-center gap-2 rounded-full bg-[#25D366] p-3 text-white shadow-lg hover:bg-[#1ebe5b] md:px-4"
      >
        <svg viewBox="0 0 24 24" className="h-7 w-7 md:h-6 md:w-6" fill="currentColor" aria-hidden>
          <path d={WHATSAPP_ICON} />
        </svg>
        <span className="hidden text-sm font-semibold md:inline">Chat with {name}</span>
      </button>
    </div>
  );
}
