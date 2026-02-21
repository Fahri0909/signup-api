# Shopify Signup Coupon API

Shopify mağazası için email signup + otomatik tek kullanımlık kupon kodu API'si.

## Özellikler

- **POST /api/signup** — Email alır, Shopify'da tek kullanımlık discount code oluşturur, Klaviyo listesine ekler, kupon kodunu JSON döner.
- CORS middleware ile Shopify temasından güvenli çağrı.
- Ortam değişkenleri ile yapılandırma.

## Kurulum

```bash
npm install
cp .env.example .env.local
# .env.local içindeki değerleri doldur (SHOPIFY_STORE, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET, KLAVIYO_* vb.)
npm run dev
```

## Test

```bash
curl -X POST http://localhost:3000/api/signup \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"test@example.com\"}"
```

## Deploy (Vercel)

1. Projeyi Vercel'e bağla.
2. Settings → Environment Variables ile tüm `.env.example` değişkenlerini ekle.
3. Deploy sonrası `https://your-project.vercel.app/api/signup` adresine POST atarak test et.

Detaylı talimatlar ve API açıklamaları için **signup-api.md** dosyasına bakın.
