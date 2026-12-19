// DEAL-MATE Frontend Configuration (INR)
export const API_BASE_URL = (() => {
  if (typeof window === 'undefined') return 'http://127.0.0.1:8000';
  const { protocol, hostname, port } = window.location;
  if (protocol === 'file:') return 'http://127.0.0.1:8000';
  if (port === '8000') return '';
  return `http://${hostname || '127.0.0.1'}:8000`;
})();

// Fallback product data if backend is offline during static preview
export const FALLBACK_PRODUCTS = [
  {
    id: 'dm-laptop-pro-15',
    name: 'AeroBook Pro 15 OLED',
    category: 'Laptops',
    brand: 'AeroTech',
    list_price: 124990,
    typical_deal_price: 109990,
    potential_savings: 15000,
    potential_savings_pct: 12,
    rating: 4.9,
    reviews_count: 342,
    popularity: 98,
    badge: 'Hot Deal',
    stock: 14,
    seller_name: 'AeroTech Official Store',
    image: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=900&q=80',
    short_description: '15.6" 3K OLED creator laptop with 32GB unified memory, 1TB NVMe SSD, and 18-hour battery.',
    description: 'Engineered for developers, designers, and AI workflows with a calibrated 120Hz OLED display.',
    specs: { Processor: '12-Core Neural Ultra X3', Memory: '32GB LPDDR5X', Storage: '1TB NVMe SSD' },
    sample_negotiation: []
  },
  {
    id: 'dm-anc-headphones',
    name: 'SoundPulse Studio ANC Pro',
    category: 'Audio',
    brand: 'SoundPulse',
    list_price: 29990,
    typical_deal_price: 24990,
    potential_savings: 5000,
    potential_savings_pct: 17,
    rating: 4.8,
    reviews_count: 518,
    popularity: 95,
    badge: 'Best Seller',
    stock: 29,
    seller_name: 'SoundPulse Flagship',
    image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
    short_description: 'Adaptive 48dB hybrid noise-cancelling headphones with spatial audio and 45-hour battery.',
    description: 'Studio-grade 40mm beryllium drivers with 8-mic adaptive ANC.',
    specs: { Drivers: '40mm Beryllium', ANC: '48dB Hybrid', Battery: '45 Hours' },
    sample_negotiation: []
  }
];
