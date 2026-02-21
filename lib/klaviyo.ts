/**
 * Klaviyo API v3 ile kullanıcıyı bir listeye subscribe eder.
 *
 * ÖNEMLİ NOTLAR:
 * - Klaviyo API v3 (revision header gerekli)
 * - Public API Key (pk_ ile başlayan) kullanılır
 * - Subscribe endpoint double opt-in ayarlarına göre davranır
 * - Zaten subscribe olan kullanıcılar için hata fırlatmaz
 *
 * @param email - Subscribe edilecek email adresi
 * @throws Klaviyo API hatası durumunda
 */

const KLAVIYO_KEY = process.env.KLAVIYO_API_KEY;
const KLAVIYO_LIST = process.env.KLAVIYO_LIST_ID;

export async function subscribeToKlaviyo(email: string): Promise<void> {
  const res = await fetch("https://a.klaviyo.com/client/subscriptions/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      revision: "2024-02-15",
    },
    body: JSON.stringify({
      data: {
        type: "subscription",
        attributes: {
          custom_source: "Website Signup Form",
          profile: {
            data: {
              type: "profile",
              attributes: {
                email,
              },
            },
          },
        },
        relationships: {
          list: {
            data: {
              type: "list",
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
    console.error("Klaviyo hatası:", res.status, errorBody);
    throw new Error(`Klaviyo subscribe başarısız: ${res.status}`);
  }
}
