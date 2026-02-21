# Shopify Signup Coupon API — Cursor Project Instructions

## Proje Amacı

Bu proje, Shopify mağazası için bir **email signup + otomatik kupon kodu üretme** API'si oluşturur. Kullanıcı email adresini girdiğinde:

1. Shopify Admin API ile **tek kullanımlık, unique bir discount code** oluşturulur
2. Klaviyo API ile kullanıcı **email listesine subscribe** edilir
3. Oluşturulan kupon kodu **frontend'e JSON olarak döndürülür**

Bu API, Shopify temasındaki custom sign-up komponentinden çağrılacaktır.

---

## Teknoloji Stack

- **Framework:** Next.js 14+ (App Router)
- **Runtime:** Node.js (Vercel Serverless Functions)
- **Deploy:** Vercel
- **Dil:** TypeScript
- **Harici API'ler:** Shopify Admin REST API, Klaviyo API v3

---

## Proje Yapısı

```
signup-api/
├── app/
│   └── api/
│       └── signup/
│           └── route.ts          # Ana API endpoint
├── lib/
│   ├── shopify.ts                # Shopify API helper (token alma + discount oluşturma)
│   ├── klaviyo.ts                # Klaviyo API helper fonksiyonları
│   └── utils.ts                  # Yardımcı fonksiyonlar (kod üretici vb.)
├── middleware.ts                  # CORS middleware
├── .env.local                    # Ortam değişkenleri (git'e eklenmez)
├── .env.example                  # Örnek env dosyası
├── package.json
├── tsconfig.json
└── README.md
```

---

## Ortam Değişkenleri (.env.local)

```env
# Shopify (Yeni Dev Dashboard sistemi — Client Credentials)
SHOPIFY_STORE=store-adi
SHOPIFY_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
SHOPIFY_CLIENT_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

# Klaviyo
KLAVIYO_API_KEY=pk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
KLAVIYO_LIST_ID=XXXXXX

# Kupon Ayarları
DISCOUNT_PERCENTAGE=10
COUPON_PREFIX=HOSGELDIN

# Güvenlik
ALLOWED_ORIGINS=https://store-adi.myshopify.com,https://store-adi.com
```

### Ortam Değişkenlerini Alma

#### Shopify Client ID ve Client Secret (Yeni Dev Dashboard Sistemi):

> **ÖNEMLİ:** Shopify 1 Ocak 2026'dan itibaren eski "custom app" akışını kaldırdı.
> Artık sabit `shpat_` token verilmiyor. Bunun yerine **Client ID + Client Secret**
> ile programatik olarak token alınıyor. Token **24 saatte bir expire** olur ve
> kod otomatik olarak yenisini alır.

1. https://dev.shopify.com/dashboard adresine git
2. App'ini oluştur (veya mevcuda tıkla): "Signup Coupon Generator"
3. **Versions** → New version → Access scopes alanına şunları gir:
   - `read_price_rules,write_price_rules,read_discounts,write_discounts`
4. Version'ı oluştur ve app'i mağazana install et
5. Sol menüden **Settings** → **Credentials** bölümüne git
6. **Client ID**'yi kopyala
7. **Client Secret** yanındaki göz ikonuna tıkla → kopyala
8. **SHOPIFY_STORE** = mağaza adın (sadece isim kısmı, `.myshopify.com` olmadan)
   - Örnek: `ojistudio.myshopify.com` ise `ojistudio` yaz

#### Klaviyo API Key ve List ID:
1. Klaviyo → Settings → API Keys → Public API Key (pk_ ile başlayan)
2. List ID: Klaviyo → Audience → Lists & Segments → ilgili listenin üstüne tıkla → URL'deki ID

---

## API Endpoint Detayları

### POST /api/signup

#### Request
```json
{
  "email": "kullanici@example.com"
}
```

#### Başarılı Response (200)
```json
{
  "success": true,
  "code": "HOSGELDIN-X7K9M2",
  "discount": "%10"
}
```

#### Hata Response (400/500)
```json
{
  "success": false,
  "error": "Hata açıklaması"
}
```

---

## Dosya İçerikleri ve Implementasyon

### 1. `lib/utils.ts` — Yardımcı Fonksiyonlar

```typescript
/**
 * Rastgele, okunabilir bir kupon kodu üretir.
 * Karışıklık yaratan karakterler hariç tutulur (0/O, 1/I/L).
 * 
 * @param length - Kod uzunluğu (varsayılan: 8)
 * @returns Büyük harf + rakamlardan oluşan unique string
 */
export function generateUniqueCode(length: number = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * Email validasyonu yapar.
 * Basit regex ile format kontrolü.
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}
```

### 2. `lib/shopify.ts` — Shopify API İşlemleri

```typescript
/**
 * Shopify Admin API ile tek kullanımlık discount code oluşturur.
 * 
 * YENİ DEV DASHBOARD SİSTEMİ (Ocak 2026+):
 * Artık sabit shpat_ token yok. Client ID + Client Secret ile
 * programatik olarak token alınıyor (client_credentials grant).
 * Token 24 saat geçerli, otomatik olarak yenilenir.
 * 
 * AKIŞ:
 * 1. Client credentials ile access token al (veya cache'den kullan)
 * 2. Price Rule oluştur (indirim kuralı — yüzde, tutar, hedef vb.)
 * 3. O Price Rule'a bağlı bir Discount Code oluştur (kullanıcının gireceği kod)
 * 
 * ÖNEMLİ NOTLAR:
 * - Her signup için AYRI bir Price Rule oluşturulur (usage_limit: 1)
 * - value alanı NEGATİF olmalı (örn: "-10" = %10 indirim)
 * - Token 24 saatte expire olur, kod otomatik yenisini alır
 * 
 * @param code - Oluşturulacak kupon kodu string'i (örn: "HOSGELDIN-X7K9M2")
 * @returns Oluşturulan discount code bilgisi
 * @throws Shopify API hatası durumunda
 */

import { URLSearchParams } from 'node:url';

const SHOP = process.env.SHOPIFY_STORE;
const CLIENT_ID = process.env.SHOPIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.SHOPIFY_CLIENT_SECRET;
const API_VERSION = '2025-01';

// Token cache — 24 saatlik token'ı bellekte tutar
let cachedToken: string | null = null;
let tokenExpiresAt = 0;

/**
 * Shopify'dan access token alır (Client Credentials Grant).
 * Token cache'lenir ve expire olmadan 1 dakika önce yenilenir.
 */
async function getAccessToken(): Promise<string> {
  // Cache'deki token hâlâ geçerliyse onu kullan
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) {
    return cachedToken;
  }

  const response = await fetch(
    `https://${SHOP}.myshopify.com/admin/oauth/access_token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: CLIENT_ID!,
        client_secret: CLIENT_SECRET!,
      }),
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();
    console.error('Shopify token hatası:', response.status, errorBody);
    throw new Error(`Shopify token alınamadı: ${response.status}`);
  }

  const { access_token, expires_in } = await response.json();
  cachedToken = access_token;
  tokenExpiresAt = Date.now() + expires_in * 1000;

  return access_token;
}

interface ShopifyDiscountResult {
  code: string;
  priceRuleId: number;
  discountCodeId: number;
}

export async function createShopifyDiscount(code: string): Promise<ShopifyDiscountResult> {
  const discountValue = process.env.DISCOUNT_PERCENTAGE || '10';
  const token = await getAccessToken();

  // Adım 1: Price Rule oluştur
  const priceRuleRes = await fetch(
    `https://${SHOP}.myshopify.com/admin/api/${API_VERSION}/price_rules.json`,
    {
      method: 'POST',
      headers: {
        'X-Shopify-Access-Token': token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        price_rule: {
          title: code,
          target_type: 'line_item',
          target_selection: 'all',
          allocation_method: 'across',
          value_type: 'percentage',
          value: `-${discountValue}`,
          customer_selection: 'all',
          usage_limit: 1,
          once_per_customer: true,
          starts_at: new Date().toISOString(),
        },
      }),
    }
  );

  if (!priceRuleRes.ok) {
    const errorBody = await priceRuleRes.text();
    console.error('Shopify Price Rule hatası:', priceRuleRes.status, errorBody);
    throw new Error(`Price Rule oluşturulamadı: ${priceRuleRes.status}`);
  }

  const priceRuleData = await priceRuleRes.json();
  const priceRuleId = priceRuleData.price_rule.id;

  // Adım 2: Discount Code oluştur
  const discountRes = await fetch(
    `https://${SHOP}.myshopify.com/admin/api/${API_VERSION}/price_rules/${priceRuleId}/discount_codes.json`,
    {
      method: 'POST',
      headers: {
        'X-Shopify-Access-Token': token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        discount_code: { code },
      }),
    }
  );

  if (!discountRes.ok) {
    const errorBody = await discountRes.text();
    console.error('Shopify Discount Code hatası:', discountRes.status, errorBody);
    throw new Error(`Discount Code oluşturulamadı: ${discountRes.status}`);
  }

  const discountData = await discountRes.json();

  return {
    code: discountData.discount_code.code,
    priceRuleId,
    discountCodeId: discountData.discount_code.id,
  };
}
```

### 3. `lib/klaviyo.ts` — Klaviyo API İşlemleri

```typescript
/**
 * Klaviyo API v3 ile kullanıcıyı bir listeye subscribe eder.
 * 
 * ÖNEMLİ NOTLAR:
 * - Klaviyo API v3 (revision header gerekli)
 * - Public API Key (pk_ ile başlayan) kullanılır
 * - Subscribe endpoint double opt-in ayarlarına göre davranır
 *   (Klaviyo list ayarlarından kontrol edilir)
 * - Zaten subscribe olan kullanıcılar için hata fırlatmaz
 * 
 * @param email - Subscribe edilecek email adresi
 * @throws Klaviyo API hatası durumunda
 */

const KLAVIYO_KEY = process.env.KLAVIYO_API_KEY;
const KLAVIYO_LIST = process.env.KLAVIYO_LIST_ID;

export async function subscribeToKlaviyo(email: string): Promise<void> {
  const res = await fetch('https://a.klaviyo.com/client/subscriptions/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      revision: '2024-02-15',
    },
    body: JSON.stringify({
      data: {
        type: 'subscription',
        attributes: {
          custom_source: 'Website Signup Form',
          profile: {
            data: {
              type: 'profile',
              attributes: {
                email,
              },
            },
          },
        },
        relationships: {
          list: {
            data: {
              type: 'list',
              id: KLAVIYO_LIST,
            },
          },
        },
      },
    }),
  });

  // Klaviyo 202 döner başarılı subscribe'da
  if (!res.ok && res.status !== 202) {
    const errorBody = await res.text();
    console.error('Klaviyo hatası:', res.status, errorBody);
    throw new Error(`Klaviyo subscribe başarısız: ${res.status}`);
  }
}
```

### 4. `app/api/signup/route.ts` — Ana API Endpoint

```typescript
/**
 * POST /api/signup
 * 
 * Email signup endpoint'i. Şu işlemleri sırayla yapar:
 * 1. Email validasyonu
 * 2. Rate limiting kontrolü (opsiyonel)
 * 3. Shopify'da unique discount code oluşturma
 * 4. Klaviyo'ya subscribe etme
 * 5. Kupon kodunu response olarak dönme
 * 
 * Shopify kupon oluşturma ÖNCE yapılır çünkü kritik olan budur.
 * Klaviyo subscribe başarısız olsa bile kupon kodu dönülür
 * (kullanıcı deneyimi için). Klaviyo hatası loglanır.
 * 
 * GÜVENLIK:
 * - CORS middleware ile origin kontrolü yapılır
 * - Email format validasyonu yapılır
 * - Rate limiting eklenebilir (TODO)
 * - Admin token sadece server-side'da kalır
 */

import { NextRequest, NextResponse } from 'next/server';
import { generateUniqueCode, isValidEmail } from '@/lib/utils';
import { createShopifyDiscount } from '@/lib/shopify';
import { subscribeToKlaviyo } from '@/lib/klaviyo';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = body.email?.trim()?.toLowerCase();

    // 1. Email validasyonu
    if (!email || !isValidEmail(email)) {
      return NextResponse.json(
        { success: false, error: 'Geçerli bir email adresi girin.' },
        { status: 400 }
      );
    }

    const prefix = process.env.COUPON_PREFIX || 'HOSGELDIN';
    const uniqueCode = `${prefix}-${generateUniqueCode()}`;
    const discountPercent = process.env.DISCOUNT_PERCENTAGE || '10';

    // 2. Shopify'da discount code oluştur
    let discountResult;
    try {
      discountResult = await createShopifyDiscount(uniqueCode);
    } catch (shopifyError) {
      console.error('Shopify discount oluşturma hatası:', shopifyError);
      return NextResponse.json(
        { success: false, error: 'Kupon kodu oluşturulamadı. Lütfen tekrar deneyin.' },
        { status: 500 }
      );
    }

    // 3. Klaviyo'ya subscribe et
    // Shopify başarılıysa Klaviyo hatası kullanıcıyı engellemez
    try {
      await subscribeToKlaviyo(email);
    } catch (klaviyoError) {
      console.error('Klaviyo subscribe hatası (kupon yine de döndürülüyor):', klaviyoError);
      // Klaviyo hatası kupon dönmesini engellemez
    }

    // 4. Başarılı response
    return NextResponse.json({
      success: true,
      code: discountResult.code,
      discount: `%${discountPercent}`,
    });
  } catch (error) {
    console.error('Signup endpoint genel hata:', error);
    return NextResponse.json(
      { success: false, error: 'Bir hata oluştu. Lütfen tekrar deneyin.' },
      { status: 500 }
    );
  }
}
```

### 5. `middleware.ts` — CORS Middleware

```typescript
/**
 * CORS Middleware
 * 
 * Shopify temasından (farklı domain) API'ye istek atabilmek için gerekli.
 * 
 * - OPTIONS preflight isteklerini handle eder
 * - Access-Control-Allow-Origin header'ı ekler
 * - Sadece /api/ rotalarına uygulanır
 * 
 * PRODUCTION İÇİN:
 * - ALLOWED_ORIGINS env variable'ından izin verilen domainleri al
 * - Wildcard (*) yerine spesifik domain kullan
 * - Geliştirme ortamında * kullanılabilir
 */

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || ['*'];
  const origin = req.headers.get('origin') || '';

  const isAllowed = allowedOrigins.includes('*') || allowedOrigins.includes(origin);
  const corsOrigin = isAllowed ? origin || '*' : '';

  // OPTIONS preflight
  if (req.method === 'OPTIONS') {
    return new NextResponse(null, {
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': corsOrigin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
      },
    });
  }

  const res = NextResponse.next();
  if (corsOrigin) {
    res.headers.set('Access-Control-Allow-Origin', corsOrigin);
    res.headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  }
  return res;
}

export const config = {
  matcher: '/api/:path*',
};
```

### 6. `.env.example`

```env
# Shopify (Dev Dashboard — Client Credentials Grant)
# SHOPIFY_STORE = sadece mağaza adı (.myshopify.com olmadan)
SHOPIFY_STORE=your-store
SHOPIFY_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
SHOPIFY_CLIENT_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

# Klaviyo
KLAVIYO_API_KEY=pk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
KLAVIYO_LIST_ID=XXXXXX

# Kupon Ayarları
DISCOUNT_PERCENTAGE=10
COUPON_PREFIX=HOSGELDIN

# Güvenlik — virgülle ayrılmış izin verilen origin'ler
# Geliştirme için * kullanabilirsiniz
ALLOWED_ORIGINS=https://your-store.myshopify.com,https://your-store.com
```

---

## Kurulum Adımları

### Yerel Geliştirme

```bash
# 1. Proje oluştur
npx create-next-app@latest signup-api --app --typescript --tailwind --no-src-dir --no-import-alias

# 2. Dizine gir
cd signup-api

# 3. .env.local dosyasını oluştur ve değişkenleri doldur
cp .env.example .env.local
# SHOPIFY_STORE, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET, KLAVIYO_* değerlerini gir

# 4. Geliştirme sunucusunu başlat
npm run dev

# 5. Test et
curl -X POST http://localhost:3000/api/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com"}'
```

### Vercel'e Deploy

```bash
# 1. Vercel CLI ile deploy
npx vercel --prod

# 2. Vercel Dashboard'da ortam değişkenlerini ekle:
#    Settings → Environment Variables:
#    - SHOPIFY_STORE
#    - SHOPIFY_CLIENT_ID
#    - SHOPIFY_CLIENT_SECRET
#    - KLAVIYO_API_KEY
#    - KLAVIYO_LIST_ID
#    - DISCOUNT_PERCENTAGE
#    - COUPON_PREFIX
#    - ALLOWED_ORIGINS

# 3. Tekrar deploy et (env'ler için)
npx vercel --prod
```

### Deploy Sonrası Kontrol

1. `https://your-project.vercel.app/api/signup` adresine POST at
2. Shopify Admin → Discounts sayfasında yeni kodun göründüğünü doğrula
3. Klaviyo → Audience → Lists'te email'in eklendiğini doğrula
4. Shopify checkout'ta kupon kodunu test et

---

## Güvenlik Notları

- Shopify Client Secret **kesinlikle** frontend'de veya client-side kodda bulunmamalı
- Client ID ve Secret sadece Vercel environment variables'da saklanır
- Token 24 saatte expire olur, kod otomatik yenisini alır (cache mekanizması var)
- CORS ayarlarında production'da sadece kendi domain'lerinize izin verin
- Rate limiting eklemek istersen:
  - Vercel Edge Config veya Upstash Redis ile IP bazlı limit
  - Aynı email'e tekrar kod üretmeyi engellemek için Shopify'da email bazlı kontrol
- Honeypot field (gizli form alanı) ekleyerek bot koruması sağlanabilir

---

## Olası Sorunlar ve Çözümler

| Sorun | Neden | Çözüm |
|-------|-------|-------|
| `shop_not_permitted` hatası | App ve mağaza aynı organizasyonda değil | Dev Dashboard'dan doğru mağazaya install et |
| Token alınamıyor (401) | Client ID veya Secret yanlış | Dev Dashboard → Settings'den tekrar kopyala |
| 422 Unprocessable Entity | Aynı isimde price rule var | Kod prefix'ine timestamp veya daha uzun random ekle |
| CORS hatası | Origin izin listesinde yok | ALLOWED_ORIGINS'e Shopify domain'ini ekle |
| Klaviyo 400 hatası | List ID yanlış veya API key hatalı | Klaviyo dashboard'dan doğru değerleri al |
| Kod checkout'ta çalışmıyor | Price rule ayarı yanlış | starts_at tarihini kontrol et, value'nun negatif olduğundan emin ol |
| Vercel timeout | Shopify API yavaş yanıt verdi | Vercel Pro plan (60s timeout) veya retry mekanizması ekle |
| Token sürekli expire oluyor | Normal davranış (24 saat) | Kod otomatik yeniler, müdahale gereksiz |

---

## İleri Seviye: Tek Price Rule + Çoklu Kodlar (Opsiyonel Optimizasyon)

Her signup'ta yeni price rule oluşturmak yerine daha verimli bir yöntem:

1. Shopify Admin'de **tek bir price rule** oluştur:
   - Adı: "Welcome Discount"
   - `usage_limit`: null (sınırsız)
   - `once_per_customer`: true
2. API'de sadece bu price rule'a yeni discount code ekle
3. Bu sayede Shopify Discounts sayfası tek bir rule altında tüm kodları gösterir

Ancak bu yaklaşımda tek bir price rule üzerinden **toplam kullanım sayısını sınırlayamazsın** — sadece müşteri başına 1 kullanım olur. Çoğu signup senaryosu için bu yeterlidir.

Bunu uygulamak için:
- Price Rule ID'sini env'e ekle: `PRICE_RULE_ID=123456789`
- `shopify.ts`'de price rule oluşturma adımını atla, direkt discount code ekle

---

## Notlar

- Shopify yeni Dev Dashboard sistemi kullanılıyor (Client Credentials Grant)
- Token 24 saatte expire olur, kod otomatik olarak yenisini alır
- Shopify REST Admin API kullanılıyor (GraphQL yerine, basitlik için)
- Klaviyo API v3 (client endpoint) kullanılıyor
- Next.js App Router (route.ts) kullanılıyor
- TypeScript strict mode aktif olmalı