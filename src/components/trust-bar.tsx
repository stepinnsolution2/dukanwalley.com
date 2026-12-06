import Link from "next/link";
import { returnDays } from "@/lib/integration-settings";

// Promises shown above the header. Keep these in line with the shipping and return policy pages.
const ITEMS: { label: string; short?: string; href: string; icon: string }[] = [
  {
    label: "Free delivery on every order",
    short: "Free delivery",
    href: "/shipping-policy",
    icon: "M3 7h11v8H3zM14 10h4l3 3v2h-7M7 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM17 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
  },
  {
    label: "Cash on Delivery available",
    short: "Cash on Delivery",
    href: "/faq",
    icon: "M3 7h18v10H3zM3 11h18M7 15h3",
  },
  {
    label: "Delivered in 3 working days",
    href: "/shipping-policy",
    icon: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  },
  {
    label: "Verified sellers",
    href: "/sellers",
    icon: "M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3ZM9 12l2 2 4-4",
  },
];

const RETURNS_ICON = "M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4";

export async function TrustBar() {
  const days = await returnDays();
  // Phones show the first three, with short labels; wider screens show everything in full.
  const items = [
    ...ITEMS.slice(0, 2),
    { label: `${days}-day easy returns`, short: `${days}-day returns`, href: "/return-policy", icon: RETURNS_ICON },
    ...ITEMS.slice(2),
  ];
  return (
    <div className="bg-zinc-900 text-white">
      <ul className="mx-auto flex max-w-[1600px] items-center justify-around gap-4 overflow-x-auto px-3 py-1.5 text-[11px] [scrollbar-width:none] sm:px-4 sm:text-xs md:text-[13px]">
        {items.map((item, i) => (
          <li key={item.href + item.label} className={`shrink-0 ${i > 2 ? "hidden md:block" : ""}`}>
            <Link href={item.href} className="flex items-center gap-1.5 whitespace-nowrap hover:text-teal-300">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={item.icon} />
              </svg>
              {item.short ? (
                <>
                  <span className="md:hidden">{item.short}</span>
                  <span className="hidden md:inline">{item.label}</span>
                </>
              ) : (
                item.label
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
