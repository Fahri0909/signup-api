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

import { URLSearchParams } from "node:url";

const SHOP = process.env.SHOPIFY_STORE;
const CLIENT_ID = process.env.SHOPIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.SHOPIFY_CLIENT_SECRET;
const API_VERSION = "2025-01";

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
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: CLIENT_ID!,
        client_secret: CLIENT_SECRET!,
      }),
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();
    console.error("Shopify token hatası:", response.status, errorBody);
    throw new Error(`Shopify token alınamadı: ${response.status}`);
  }

  const { access_token, expires_in } = await response.json();
  cachedToken = access_token;
  tokenExpiresAt = Date.now() + expires_in * 1000;

  return access_token;
}

export interface ShopifyDiscountResult {
  code: string;
  priceRuleId: number;
  discountCodeId: number;
}

export async function createShopifyDiscount(
  code: string
): Promise<ShopifyDiscountResult> {
  const discountValue = process.env.DISCOUNT_PERCENTAGE || "10";
  const token = await getAccessToken();

  // Adım 1: Price Rule oluştur
  const priceRuleRes = await fetch(
    `https://${SHOP}.myshopify.com/admin/api/${API_VERSION}/price_rules.json`,
    {
      method: "POST",
      headers: {
        "X-Shopify-Access-Token": token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        price_rule: {
          title: code,
          target_type: "line_item",
          target_selection: "all",
          allocation_method: "across",
          value_type: "percentage",
          value: `-${discountValue}`,
          customer_selection: "all",
          usage_limit: 1,
          once_per_customer: true,
          starts_at: new Date().toISOString(),
        },
      }),
    }
  );

  if (!priceRuleRes.ok) {
    const errorBody = await priceRuleRes.text();
    console.error("Shopify Price Rule hatası:", priceRuleRes.status, errorBody);
    throw new Error(`Price Rule oluşturulamadı: ${priceRuleRes.status}`);
  }

  const priceRuleData = await priceRuleRes.json();
  const priceRuleId = priceRuleData.price_rule.id;

  // Adım 2: Discount Code oluştur
  const discountRes = await fetch(
    `https://${SHOP}.myshopify.com/admin/api/${API_VERSION}/price_rules/${priceRuleId}/discount_codes.json`,
    {
      method: "POST",
      headers: {
        "X-Shopify-Access-Token": token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        discount_code: { code },
      }),
    }
  );

  if (!discountRes.ok) {
    const errorBody = await discountRes.text();
    console.error(
      "Shopify Discount Code hatası:",
      discountRes.status,
      errorBody
    );
    throw new Error(`Discount Code oluşturulamadı: ${discountRes.status}`);
  }

  const discountData = await discountRes.json();

  return {
    code: discountData.discount_code.code,
    priceRuleId,
    discountCodeId: discountData.discount_code.id,
  };
}
