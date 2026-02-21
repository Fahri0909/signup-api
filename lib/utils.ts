/**
 * Rastgele, okunabilir bir kupon kodu üretir.
 * Karışıklık yaratan karakterler hariç tutulur (0/O, 1/I/L).
 *
 * @param length - Kod uzunluğu (varsayılan: 8)
 * @returns Büyük harf + rakamlardan oluşan unique string
 */
export function generateUniqueCode(length: number = 8): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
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
