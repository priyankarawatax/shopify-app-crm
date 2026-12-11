import { useState } from 'react';
import { ArrowUpRight, Check, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ApiClientError } from '../lib/api';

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

export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user = await login(identity, password);
      navigate(user.mustChangePassword ? '/change-password' : user.role === 'ADMIN' ? '/admin' : '/portal');
    } catch (submitError) {
      setError(submitError instanceof ApiClientError ? submitError.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(420px,0.7fr)]">
      <section className="order-2 px-5 py-8 text-white sm:px-8 lg:order-1 lg:px-12 lg:py-10 xl:px-16">
        <div className="mx-auto max-w-5xl">
          <div className="flex items-center justify-between gap-6 border-b border-slate-800 pb-6">
            <img className="h-auto w-40 sm:w-48" src="/brand/axtrics-logo.png" alt="Axtrics" />
            <div className="flex items-center gap-2 text-lg font-bold text-white" aria-label="Shopify partner program">
              <img className="h-10 w-10" src="/brand/shopify-logo.svg" alt="Shopify" />
              <span className="hidden sm:inline">Shopify</span>
            </div>
          </div>
          <div className="mt-10 max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-300">Axtrics partner apps</p>
            <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">Earn 20% recurring commission on every eligible paid plan.</h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300">
              Install any of these apps on your clients&apos; Shopify stores, activate a paid plan, and submit the installation in this portal for verification.
            </p>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {apps.map((app) => (
              <article key={app.href} className="group rounded-2xl border border-slate-700 bg-slate-900/70 p-5 transition hover:border-indigo-400 hover:bg-slate-900">
                <a href={app.href} target="_blank" rel="noreferrer" className="flex items-start justify-between gap-4 text-lg font-bold text-white hover:text-indigo-300">
                  <span className="flex min-w-0 items-center gap-3">
                    <img className="h-12 w-12 shrink-0 rounded-xl bg-white object-cover shadow-sm" src={app.logo} alt={`${app.name} logo`} loading="lazy" />
                    <span>{app.name}</span>
                  </span>
                  <ArrowUpRight className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                </a>
                <ul className="mt-4 space-y-2 text-sm leading-6 text-slate-300">
                  {app.points.map((point) => (
                    <li key={point} className="flex gap-2">
                      <Check className="mt-1 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                      <strong className="font-medium">{point}</strong>
                    </li>
                  ))}
                </ul>
                <a href={app.href} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-indigo-300 hover:text-indigo-200">
                  View on Shopify App Store <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </article>
            ))}
          </div>

        </div>
      </section>

      <aside className="order-1 flex bg-white px-6 py-10 lg:order-2 lg:sticky lg:top-0 lg:h-screen lg:items-center lg:justify-center lg:px-10">
        <form className="mx-auto w-full max-w-sm" onSubmit={submit}>
          <p className="text-sm font-semibold text-brand-600">Referral CRM</p>
          <h2 className="mt-2 text-3xl font-bold">Welcome back</h2>
          <p className="mt-2 text-sm text-slate-500">Sign in to manage your referrals and commissions.</p>
          {error && <div className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
          <label className="label mt-7">Username or email</label>
          <input className="field" autoComplete="username" value={identity} onChange={(event) => setIdentity(event.target.value)} required />
          <label className="label mt-4">Password</label>
          <input className="field" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          <button className="btn-primary mt-6 w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="mt-3 text-center text-sm text-slate-600">
            Forgot password?{' '}
            <a
              className="font-semibold text-brand-600 underline underline-offset-4 hover:text-brand-700"
              href="https://www.linkedin.com/in/priyanka-rawat-0a0490169/"
              target="_blank"
              rel="noreferrer"
            >
              Message me on LinkedIn
            </a>
            <span className="block text-xs text-slate-500">For login help only—never share your password.</span>
          </p>
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-600">
            <Mail className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" aria-hidden="true" />
            <p>
              Don&apos;t have login details? Contact{' '}
              <a className="font-semibold text-brand-600 underline underline-offset-4" href="mailto:axtrics.business@gmail.com">axtrics.business@gmail.com</a>{' '}
              to request access.
            </p>
          </div>
          <p className="mt-5 text-center text-xs leading-5 text-slate-500 lg:hidden">Scroll down to explore our Shopify apps and the 20% partner commission program.</p>
        </form>
      </aside>
    </main>
  );
}
