import { ArrowUpRight, Check } from 'lucide-react';

const apps = [
  {
    name: 'Discount Depot: All-in-One',
    href: 'https://apps.shopify.com/custom-pricing-shipping',
    logo: '/app-logos/discount-depot.png',
    points: ['Product, volume and wholesale discounts', 'BOGO offers, free gifts and cart promotions', 'Shipping discounts and urgency timers'],
  },
  {
    name: 'Pickwise: Product Compare',
    href: 'https://apps.shopify.com/ai-visualization',
    logo: '/app-logos/pickwise.jpeg',
    points: ['Compare products, variants and specifications', 'Guide shoppers with product finder quizzes', 'Save favorite products with a wishlist'],
  },
  {
    name: 'Checkout Guardian',
    href: 'https://apps.shopify.com/checkout-guardian',
    logo: '/app-logos/checkout-guardian.jpeg',
    points: ['Create cart and checkout validation rules', 'Restrict orders by location, quantity or customer', 'Show clear, customized validation messages'],
  },
  {
    name: 'Shipping Optimizer',
    href: 'https://apps.shopify.com/shipping-optimizer',
    logo: '/app-logos/shipping-optimizer.jpeg',
    points: ['Hide, rename and reorder shipping methods', 'Apply smart product, cart and delivery conditions', 'Keep checkout shipping choices clean and relevant'],
  },
  {
    name: 'Cart Saver Reminder',
    href: 'https://apps.shopify.com/cart-saver-reminder',
    logo: '/app-logos/cart-saver-reminder.jpeg',
    points: ['Recover carts with sticky and exit-intent reminders', 'Build trust with badges, size guides and FAQs', 'Add stock alerts, timers and promotional bars'],
  },
] as const;

export function PartnerApps({ theme = 'light' }: { theme?: 'light' | 'dark' }) {
  const dark = theme === 'dark';

  return (
    <div className={`grid gap-4 md:grid-cols-2 ${dark ? '' : 'xl:grid-cols-3'}`}>
      {apps.map((app) => (
        <article
          key={app.href}
          className={dark
            ? 'group rounded-2xl border border-slate-700 bg-slate-900/70 p-5 transition hover:border-indigo-400 hover:bg-slate-900'
            : 'group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand-300 hover:shadow-md'}
        >
          <a
            href={app.href}
            target="_blank"
            rel="noreferrer"
            className={`flex items-start justify-between gap-4 text-lg font-bold ${dark ? 'text-white hover:text-indigo-300' : 'text-slate-900 hover:text-brand-700'}`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <img className="h-12 w-12 shrink-0 rounded-xl bg-white object-cover shadow-sm" src={app.logo} alt={`${app.name} logo`} loading="lazy" />
              <span>{app.name}</span>
            </span>
            <ArrowUpRight className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          </a>
          <ul className={`mt-4 flex-1 space-y-2 text-sm leading-6 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {app.points.map((point) => (
              <li key={point} className="flex gap-2">
                <Check className={`mt-1 h-4 w-4 shrink-0 ${dark ? 'text-emerald-400' : 'text-emerald-600'}`} aria-hidden="true" />
                <strong className="font-medium">{point}</strong>
              </li>
            ))}
          </ul>
          <a
            href={app.href}
            target="_blank"
            rel="noreferrer"
            className={`mt-4 inline-flex items-center gap-1 text-sm font-semibold ${dark ? 'text-indigo-300 hover:text-indigo-200' : 'text-brand-600 hover:text-brand-700'}`}
          >
            View on Shopify App Store <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </article>
      ))}
    </div>
  );
}
