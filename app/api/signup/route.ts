/**
 * POST /api/signup
 *
 * Email signup endpoint'i. Şu işlemleri sırayla yapar:
 * 1. Email validasyonu
 * 2. Shopify'da unique discount code oluşturma
 * 3. Klaviyo'ya subscribe etme
 * 4. Kupon kodunu response olarak dönme
 *
 * Shopify kupon oluşturma ÖNCE yapılır. Klaviyo subscribe başarısız olsa bile
 * kupon kodu dönülür (kullanıcı deneyimi için).
 */

import { NextRequest, NextResponse } from "next/server";
import { generateUniqueCode, isValidEmail } from "@/lib/utils";
import { createShopifyDiscount } from "@/lib/shopify";
import { subscribeToKlaviyo } from "@/lib/klaviyo";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = body.email?.trim()?.toLowerCase();

    // 1. Email validasyonu
    if (!email || !isValidEmail(email)) {
      return NextResponse.json(
        { success: false, error: "Geçerli bir email adresi girin." },
        { status: 400 }
      );
    }

    const prefix = process.env.COUPON_PREFIX || "HOSGELDIN";
    const uniqueCode = `${prefix}-${generateUniqueCode()}`;
    const discountPercent = process.env.DISCOUNT_PERCENTAGE || "10";

    // 2. Shopify'da discount code oluştur
    let discountResult;
    try {
      discountResult = await createShopifyDiscount(uniqueCode);
    } catch (shopifyError) {
      console.error("Shopify discount oluşturma hatası:", shopifyError);
      return NextResponse.json(
        {
          success: false,
          error: "Kupon kodu oluşturulamadı. Lütfen tekrar deneyin.",
        },
        { status: 500 }
      );
    }

    // 3. Klaviyo'ya subscribe et
    try {
      await subscribeToKlaviyo(email);
    } catch (klaviyoError) {
      console.error(
        "Klaviyo subscribe hatası (kupon yine de döndürülüyor):",
        klaviyoError
      );
    }

    // 4. Başarılı response
    return NextResponse.json({
      success: true,
      code: discountResult.code,
      discount: `%${discountPercent}`,
    });
  } catch (error) {
    console.error("Signup endpoint genel hata:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Bir hata oluştu. Lütfen tekrar deneyin.",
      },
      { status: 500 }
    );
  }
}
