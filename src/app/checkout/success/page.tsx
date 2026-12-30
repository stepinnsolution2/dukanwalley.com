import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/markets";
import { COD_CONFIRM_TTL_HOURS } from "@/lib/orders";
import { OrderStatus } from "@/generated/prisma/enums";
import { PAGE_FORM } from "@/lib/page-layout";
import { whatsappSupport } from "@/lib/integration-settings";
import { WHATSAPP_ICON, whatsappLink } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

const messages: Partial<Record<OrderStatus, { title: string; body: string; tone: string }>> = {
  PENDING_PAYMENT: {
    title: "Waiting for payment confirmation",
    body: "If you approved the payment in your wallet app, this page updates automatically.",
    tone: "text-amber-700",
  },
  PAID: { title: "Payment received", body: "Thanks! A confirmation is on its way.", tone: "text-green-800" },
  CONFIRMED: { title: "Order confirmed", body: "Thanks! We'll let you know when it ships.", tone: "text-green-800" },
  CANCELLED: {
    title: "Order cancelled",
    body: "The payment wasn't completed, so nothing was charged. Your cart is still available.",
    tone: "text-red-700",
  },
};

const CHANNELS: Record<string, string> = { whatsapp: "WhatsApp", sms: "SMS", email: "email" };

/** How long to wait for the confirmation messages before assuming they failed (they go out after checkout). */
const SENDING_MS = 60_000;

function isRecent(date: Date) {
  return Date.now() - date.getTime() < SENDING_MS;
}

/** Cash on delivery, not confirmed yet: only mentions messages that were really sent. */
function placedBody(sentVia: string | null, sending: boolean, canWhatsApp: boolean) {
  const deadline = `Unconfirmed cash on delivery orders are cancelled after ${COD_CONFIRM_TTL_HOURS} hours.`;
  if (sending) return `We're sending your confirmation link. ${deadline}`;
  const channels = (sentVia ?? "").split(",").flatMap((c) => CHANNELS[c] ?? []);
  if (channels.length) {
    const other = canWhatsApp ? ", or confirm on WhatsApp below" : "";
    return `We've sent a confirmation link by ${channels.join(" and ")}. Tap it to confirm${other}. ${deadline}`;
  }
  return canWhatsApp
    ? `Tap the button below and send us the message to confirm your order. ${deadline}`
    : `We couldn't send your confirmation link. Please contact us to confirm your order. ${deadline}`;
}

export default async function SuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const sp = await searchParams;
  // Only the status is shown, never personal details: order numbers aren't secrets.
  const order = sp.order
    ? await prisma.order.findUnique({
        where: { orderNumber: sp.order },
        select: { orderNumber: true, status: true, market: true, total: true, createdAt: true, confirmSentVia: true },
      })
    : null;
  const waiting = order?.status === OrderStatus.PENDING_PAYMENT;
  const whatsapp = await whatsappSupport();
  const placed = order?.status === OrderStatus.PLACED;
  const sending = placed && order.confirmSentVia === null && isRecent(order.createdAt);
  const msg = placed
    ? {
        title: "Please confirm your order",
        body: placedBody(order.confirmSentVia, sending, !!whatsapp),
        tone: "text-teal-800",
      }
    : order
      ? messages[order.status]
      : undefined;

  return (
    <main className={`${PAGE_FORM} text-center`}>
      {waiting ? <meta httpEquiv="refresh" content="8" /> : sending ? <meta httpEquiv="refresh" content="5" /> : null}
      <h1 className={`text-2xl font-semibold ${msg?.tone ?? "text-green-800"}`}>
        {msg?.title ?? "Order placed"}
      </h1>
      {order ? (
        <p className="mt-4 text-zinc-700">
          Reference: <strong>{order.orderNumber}</strong> · {formatMoney(order.market, order.total)}
        </p>
      ) : null}
      <p className="mt-2 text-sm text-zinc-600">{msg?.body ?? "Thanks for your order."}</p>
      {placed && whatsapp ? (
        <a
          href={whatsappLink(whatsapp.digits, `Hi ${whatsapp.name}, I confirm my cash on delivery order ${order.orderNumber} (${formatMoney(order.market, order.total)}).`)}
          target="_blank"
          rel="noopener"
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#128C4A] px-5 py-3 font-semibold text-white hover:bg-[#0f7a40]"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
            <path d={WHATSAPP_ICON} />
          </svg>
          Confirm on WhatsApp
        </a>
      ) : null}
      {whatsapp ? (
        <p className="mt-6 text-sm text-zinc-700">
          Questions about your order?{" "}
          <a
            href={whatsappLink(whatsapp.digits, order ? `Hi ${whatsapp.name}, I have a question about my order ${order.orderNumber}.` : `Hi ${whatsapp.name}, I have a question about my order.`)}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1 font-semibold text-[#128C4A] hover:underline"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
              <path d={WHATSAPP_ICON} />
            </svg>
            WhatsApp {whatsapp.name}
          </a>
        </p>
      ) : null}
      <Link
        href={order?.status === OrderStatus.CANCELLED ? "/cart" : "/"}
        className="mt-8 inline-block text-teal-700 hover:underline"
      >
        {order?.status === OrderStatus.CANCELLED ? "Back to cart" : "Continue shopping"}
      </Link>
    </main>
  );
}
