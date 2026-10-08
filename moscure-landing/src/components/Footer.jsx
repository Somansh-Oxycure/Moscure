import { Instagram, Facebook, Twitter, Linkedin } from 'lucide-react'
import { Link } from 'react-router-dom'
import logoImg from '../assets/logo.webp'
import { useTheme } from '../context/ThemeContext'

const QUICK_LINKS = [
  { label: 'Home', href: '/', page: 'landing' },
  { label: 'Product', href: '/product', page: 'product' },
  { label: 'Diseases', href: '/diseases', page: 'diseases' },
  { label: 'Comparison', href: '/comparison', page: 'comparison' },
  { label: 'About Us', href: '/about', page: 'about' },
  { label: 'Contact', href: '/contact', page: 'contact' },
]

const RESOURCES = [
  { label: 'FAQs', to: '/contact#contact-faq' },
  { label: 'User Manual', to: '/user-manual/' },
  { label: 'Installation Guide', to: '/installation-guide/' },
  { label: 'Warranty Info', to: '/warranty/' },
  { label: 'Safety Guidelines', to: '/safety/' },
]

const SOCIALS = [
  { Icon: Instagram, label: 'Follow Moscure on Instagram', href: 'https://www.instagram.com/mos_cure' },
  { Icon: Facebook, label: 'Follow Moscure on Facebook', href: '#' },
  { Icon: Twitter, label: 'Follow Moscure on Twitter/X', href: '#' },
  { Icon: Linkedin, label: 'Follow Moscure on LinkedIn', href: '#' },
]

export default function Footer({ onNavigate }) {
  const { isDark } = useTheme()

  const handleLink = (link, e) => {
    e.preventDefault()
    if (link.page === 'product') {
      onNavigate?.('product')
    } else if (link.page === 'diseases') {
      onNavigate?.('diseases')
    } else if (link.page === 'comparison') {
      onNavigate?.('comparison')
    } else if (link.page === 'about') {
      onNavigate?.('about')
    } else if (link.page === 'contact') {
      onNavigate?.('contact')
    } else {
      onNavigate?.('landing')
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <footer id="footer" className="bg-surface border-t border-borderDefault">
      <div className="max-w-7xl mx-auto px-6 md:px-12 py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-8">

          {/* Col 1 — Brand */}
          <div className="flex flex-col gap-5">
            {/* Crawlable Link instead of button */}
            <Link
              to="/"
              onClick={() => { onNavigate?.('landing'); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
              className="text-left inline-block"
              aria-label="Moscure — Go to Homepage"
            >
              <img
                src={logoImg}
                alt="Moscure UV mosquito trap official logo"
                width={64}
                height={64}
                className={`h-16 w-auto object-contain ${isDark ? 'brightness-125' : 'brightness-0'}`}
              />
            </Link>
            <p className="font-body text-sm text-textMuted leading-relaxed">
              India&apos;s most effective MLID and Phototaxis technology mosquito trap. Chemical-free,
              family-safe protection against Dengue, Malaria, and Chikungunya.
            </p>
            {/* Social icons */}
            <div className="flex items-center gap-3 mt-1">
              {SOCIALS.map(({ Icon, label, href }) => (
                <a
                  key={label}
                  href={href}
                  aria-label={label}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 flex items-center justify-center rounded-full border border-borderDefault hover:scale-125 text-gradientcyan transition-all duration-200"
                >
                  <Icon size={15} aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>

          {/* Col 2 — Quick Links */}
          <nav aria-label="Footer quick links">
            <h4 className="font-mono text-xs uppercase tracking-widest text-white mb-5">
              Quick Links
            </h4>
            <ul className="flex flex-col gap-2.5">
              {QUICK_LINKS.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    onClick={(e) => handleLink(link, e)}
                    className="font-body text-sm text-textMuted hover:text-gradientcyan transition-colors duration-200"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* Col 3 — Resources */}
          <nav aria-label="Footer resource links">
            <h4 className="font-mono text-xs uppercase tracking-widest text-white mb-5">
              Resources
            </h4>
            <ul className="flex flex-col gap-2.5">
              {RESOURCES.map((item) => (
                <li key={item.label}>
                  <Link
                    to={item.to}
                    className="font-body text-sm text-textMuted hover:text-gradientcyan transition-colors duration-200"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Col 4 — Contact */}
          <div>
            <h4 className="font-mono text-xs uppercase tracking-widest text-white mb-5">
              Contact
            </h4>
            <ul className="flex flex-col gap-4">
              <li className="flex items-start gap-3">
                <span className="text-base mt-0.5" aria-hidden="true">📍</span>
                <span className="font-body text-sm text-textMuted leading-relaxed">
                  DLF Corporate Greens, <br /> Tower No-4, 12th Floor 1207 <br /> to 1212 and 1214 to 1216, <br /> Southern peripheral Rd, Sec-74A, Gurugram, Haryana- <br /> 122004
                </span>
              </li>
              <li className="flex items-center gap-3">
                <span className="text-base" aria-hidden="true">📞</span>
                <a
                  href="https://wa.me/919217339695"
                  className="font-body text-sm text-textMuted hover:text-gradientcyan transition-colors"
                  aria-label="WhatsApp Moscure support: +91 9217339695"
                >
                  WhatsApp us on : +91 9217339695
                </a>
              </li>
              <li className="flex items-center gap-3">
                <span className="text-base" aria-hidden="true">✉</span>
                <a
                  href="mailto:operations@moscure.com"
                  className="font-body text-sm text-textMuted hover:text-gradientcyan transition-colors"
                  aria-label="Email Moscure at operations@moscure.com"
                >
                  operations@moscure.com
                </a>
              </li>
            </ul>
            <a
              href="/contact"
              onClick={(e) => { e.preventDefault(); onNavigate?.('contact'); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
              className="mt-6 inline-flex items-center gap-2 bg-gradientcyan/10 border border-gradientcyan/30 text-gradientcyan font-mono text-xs uppercase tracking-wider px-4 py-2.5 rounded-full hover:bg-gradientcyan/20 transition-colors duration-200"
            >
              Get In Touch →
            </a>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-borderDefault mt-12 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="font-body text-sm text-textMuted">
            © 2026 Moscure. All rights reserved.
          </p>
          <div className="flex flex-wrap justify-center items-center gap-5">
            <Link to="/privacy-policy" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="font-body text-sm text-textMuted hover:text-gradientcyan transition-colors">
              Privacy Policy
            </Link>
            <span className="text-borderDefault" aria-hidden="true">·</span>
            <a href="#" className="font-body text-sm text-textMuted hover:text-gradientcyan transition-colors">
              Terms of Service
            </a>
            <span className="text-borderDefault hidden sm:inline" aria-hidden="true">·</span>
            <Link to="/refund-policy" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="font-body text-sm text-textMuted hover:text-gradientcyan transition-colors">
              Refund & Replacement Policy
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
